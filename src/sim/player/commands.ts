import { ACTIVITIES, type FieldId, type GameState, type Id, type Look, type Plan, type SectorId, type Sex } from '../core/types';
import { clamp } from '../core/util';
import { feed } from '../core/log';
import { resolveEvent } from '../events/engine';
import type { StageId } from '../systems/education';
import { interact } from './actions/social';
import { applySchool, hireTutor, leaveSchool, seekScholarship } from './actions/learning';
import { applyJob, askPromotion, askRaise, changeHours, impress, resign } from './actions/working';
import * as trade from './actions/trading';
import * as estate from './actions/estate';
import * as bank from './actions/banking';
import { setStartAge } from './dice';
import { timeUse } from './plan';
import { done, no, type Act, type Result } from './actions/kit';

/**
 * Everything a player can do, as plain data. The interface, tests and a future multiplayer server
 * all change the world through this one list, so a game can be replayed from its commands.
 */
export type Command =
  | { type: 'plan'; plan: Plan }
  | { type: 'choose'; event: Id; choice: string }
  | { type: 'interact'; person: Id; kind: string }
  | { type: 'give'; person: Id; amount: number }
  | { type: 'school.apply'; school: Id; stage: StageId; field: FieldId; how: 'pay' | 'loan' }
  | { type: 'school.leave' }
  | { type: 'school.scholarship' }
  | { type: 'school.tutor' }
  | { type: 'job.apply'; vacancy: Id; part: boolean }
  | { type: 'job.resign' }
  | { type: 'job.raise' }
  | { type: 'job.promotion' }
  | { type: 'job.impress' }
  | { type: 'job.hours'; full: boolean }
  | { type: 'firm.start'; sector: SectorId; property: Id | null; name: string; extra: number }
  | { type: 'firm.set'; firm: Id; key: trade.FirmSetting; value: number }
  | { type: 'firm.stock'; firm: Id; units: number }
  | { type: 'firm.upgrade'; firm: Id }
  | { type: 'firm.dismiss'; firm: Id; person: Id }
  | { type: 'firm.capital'; firm: Id; amount: number }
  | { type: 'firm.loan'; firm: Id; amount: number }
  | { type: 'firm.close'; firm: Id }
  | { type: 'firm.buyStake'; firm: Id; share: number; offer: number }
  | { type: 'firm.sellStake'; firm: Id; person: Id; share: number }
  | { type: 'firm.merge'; into: Id; other: Id }
  | { type: 'property.buy'; property: Id; offer: number; mortgage: boolean }
  | { type: 'property.list'; property: Id; ask: number | null }
  | { type: 'property.rent'; property: Id; rent: number }
  | { type: 'property.repair'; property: Id }
  | { type: 'property.develop'; property: Id; project: number }
  | { type: 'home.move'; property: Id }
  | { type: 'home.lifestyle'; level: number }
  | { type: 'home.keep'; amount: number }
  | { type: 'bank.save'; amount: number }
  | { type: 'bank.borrow'; amount: number; years: number }
  | { type: 'bank.repay'; loan: Id; amount: number }
  | { type: 'bank.shares'; firm: Id; amount: number }
  | { type: 'health.insure'; on: boolean }
  | { type: 'health.doctor'; condition: string | null }
  | { type: 'identity'; first: string; sex: Sex; look: Look }
  | { type: 'start.age'; age: number };

export function dispatch(g: GameState, player: Id, c: Command): Result {
  const pl = g.players[player];
  if (!pl || pl.over) return no('This life has ended.');
  const a: Act = { g, pl, me: g.people[pl.person] };
  for (const v of Object.values(c)) if (typeof v === 'number' && !Number.isFinite(v)) return no('That is not a number.');
  if (a.me.missing && c.type !== 'choose' && c.type !== 'plan') return no('You cannot do anything until you are free.');
  const r = run(a, c);
  if (r.ok && !QUIET.has(c.type)) feed(g, pl.id, r.text);
  return r;
}
/** Settings and events speak for themselves elsewhere, so they are not written to the diary. */
const QUIET = new Set<Command['type']>(['plan', 'choose', 'identity', 'start.age', 'bank.save', 'firm.set', 'home.lifestyle', 'property.rent', 'firm.stock']);

function run(a: Act, c: Command): Result {
  switch (c.type) {
    case 'plan': return setPlan(a, c.plan);
    case 'choose': {
      const text = resolveEvent(a.g, a.pl, c.event, c.choice);
      return text === null ? no('That choice is no longer open.') : done(text);
    }
    case 'interact': return interact(a, c.person, c.kind);
    case 'give': return bank.giveMoney(a, c.person, c.amount);
    case 'school.apply': return applySchool(a, c.school, c.stage, c.field, c.how);
    case 'school.leave': return leaveSchool(a);
    case 'school.scholarship': return seekScholarship(a);
    case 'school.tutor': return hireTutor(a);
    case 'job.apply': return applyJob(a, c.vacancy, c.part);
    case 'job.resign': return resign(a);
    case 'job.raise': return askRaise(a);
    case 'job.promotion': return askPromotion(a);
    case 'job.impress': return impress(a);
    case 'job.hours': return changeHours(a, c.full);
    case 'firm.start': return trade.startFirm(a, c.sector, c.property, c.name, c.extra);
    case 'firm.set': return trade.setFirm(a, c.firm, c.key, c.value);
    case 'firm.stock': return trade.buyStock(a, c.firm, c.units);
    case 'firm.upgrade': return trade.upgrade(a, c.firm);
    case 'firm.dismiss': return trade.dismiss(a, c.firm, c.person);
    case 'firm.capital': return trade.moveCapital(a, c.firm, c.amount);
    case 'firm.loan': return trade.firmLoan(a, c.firm, c.amount);
    case 'firm.close': return trade.shutFirm(a, c.firm);
    case 'firm.buyStake': return trade.buyStake(a, c.firm, c.share, c.offer);
    case 'firm.sellStake': return trade.sellStake(a, c.firm, c.person, c.share);
    case 'firm.merge': return trade.mergeFirms(a, c.into, c.other);
    case 'property.buy': return estate.buyProperty(a, c.property, c.offer, c.mortgage);
    case 'property.list': return estate.listProperty(a, c.property, c.ask);
    case 'property.rent': return estate.setRent(a, c.property, c.rent);
    case 'property.repair': return estate.renovate(a, c.property);
    case 'property.develop': return estate.develop(a, c.property, c.project);
    case 'home.move': return estate.moveHome(a, c.property);
    case 'home.lifestyle': return estate.setLifestyle(a, c.level);
    case 'home.keep': return estate.setKeep(a, c.amount);
    case 'bank.save': return bank.save(a, c.amount);
    case 'bank.borrow': return bank.borrow(a, c.amount, c.years);
    case 'bank.repay': return bank.payDown(a, c.loan, c.amount);
    case 'bank.shares': return bank.tradeShares(a, c.firm, c.amount);
    case 'health.insure': return bank.insure(a, c.on);
    case 'health.doctor': return bank.seeDoctor(a, c.condition);
    case 'identity': {
      const name = c.first.trim().slice(0, 24);
      if (!name) return no('Everybody needs a name.');
      a.me.first = name;
      a.me.sex = c.sex;
      a.me.look = { ...c.look };
      return done(`You are ${name} ${a.me.last}.`);
    }
    case 'start.age': return setStartAge(a.g, a.me, c.age) ? done(`You are ${c.age}.`) : no('That age does not fit this family.');
  }
}

function setPlan(a: Act, plan: Plan): Result {
  const next: Plan = { sleep: clamp(Math.round(plan.sleep), 28, 84), attendance: clamp(Math.round(plan.attendance)), effort: clamp(Math.round(plan.effort), 5, 100), hours: { ...plan.hours } };
  for (const k of ACTIVITIES) next.hours[k] = clamp(Math.round(next.hours[k] || 0), 0, 80);
  const before = timeUse(a.g, a.pl).free;
  const after = timeUse(a.g, a.pl, next).free;
  if (after < 0) return no(`That is ${-after} hours more than there are in a week.`);
  a.pl.plan = next;
  // Hours already spent this week stay spent.
  a.pl.hoursLeft = clamp(a.pl.hoursLeft + after - before, 0, after);
  return done('Your week has been replanned.');
}
