import { STATE, TRUST, type GameState, type Id, type Person } from '../core/types';
import { chance } from '../core/rng';
import { clamp, removeFrom } from '../core/util';
import { ageOf, firmsOf, fullName, homeOf, kinship, otherIn, relationOf, siblingsOf } from '../core/query';
import { feed, news, tell } from '../core/log';
import { WEEKS_PER_YEAR } from '../core/time';
import { chooseGoal, ensureRelation, makePerson } from '../world/people';
import { closeFirm } from './business';
import { leaveJob } from './employment';
import { closeIfEmpty, rehomeChildren } from './household';

/** Who inherits: a spouse, then children, then parents, then brothers and sisters. */
export function heirsOf(g: GameState, p: Person): Person[] {
  const live = (ids: Id[]): Person[] => ids.map((i) => g.people[i]).filter((q) => q.alive && q.id !== p.id);
  if (p.spouse !== null && g.people[p.spouse].alive) return [g.people[p.spouse]];
  for (const set of [live(p.children), live(p.parents), live(siblingsOf(g, p))]) if (set.length) return set;
  return [];
}

export function die(g: GameState, p: Person, cause: string): void {
  if (!p.alive) return;
  p.alive = false;
  p.died = g.week;
  p.cause = cause;
  p.pregnant = null;
  leaveJob(g, p);
  p.edu.now = null;
  const home = homeOf(g, p);
  const heirs = heirsOf(g, p);
  settleEstate(g, p, heirs);
  for (const id of p.rels) {
    const r = g.relations[id];
    r.dating = false;
    const q = g.people[otherIn(r, p.id)];
    if (!q.alive || r.warmth < 25) continue;
    q.health.mind = clamp(q.health.mind - r.warmth * 0.16);
    q.health.stress = clamp(q.health.stress + r.warmth * 0.12);
    const kin = kinship(g, q, p);
    if (q.player !== null) tell(g, q, `${fullName(p)}${kin ? `, your ${kin},` : ''} has died at ${ageOf(g, p)} of ${cause}.`, null, 'big');
    else if (r.warmth > 45 || kin) tell(g, q, '', `lost ${kin ? `${q.sex === 'f' ? 'her' : 'his'} ${kin}` : 'a friend'}, ${fullName(p)}.`, 'bad');
  }
  if (p.spouse !== null) {
    const s = g.people[p.spouse];
    if (s.alive) s.spouse = null;
  }
  removeFrom(home.members, p.id);
  closeIfEmpty(g, home, heirs[0] && heirs[0].player === null ? homeOf(g, heirs[0]) : null);
  rehomeChildren(g, home);
  if (p.player !== null) {
    g.players[p.player].over = true;
    g.players[p.player].events = [];
    feed(g, p.player, `You died at ${ageOf(g, p)}, of ${cause}.`, 'big');
  }
}

const ESTATE_FREE = 250000;
const ESTATE_TAX = 0.4;

function settleEstate(g: GameState, p: Person, heirs: Person[]): void {
  let purse = p.player !== null ? p.cash + p.savings : homeOf(g, p).members.length === 1 ? homeOf(g, p).fund : 0;
  if (p.player === null && purse) homeOf(g, p).fund = 0;
  for (const l of g.loans) {
    if (l.closed || l.borrower !== p.id || l.business !== null) continue;
    if (l.kind === 'student') l.closed = true;
    else if (l.property !== null && heirs.length) l.borrower = heirs[0].id;
    else {
      purse -= l.balance;
      l.closed = true;
    }
  }
  const n = heirs.length;
  // Large estates are taxed before anyone inherits. Husbands and wives are exempt.
  if (n && heirs[0].id !== p.spouse) {
    const tax = Math.max(0, purse - ESTATE_FREE * g.economy.cpi) * ESTATE_TAX;
    purse -= tax;
    g.economy.treasury += tax;
  }
  const each = Math.max(0, purse) / Math.max(1, n);
  let legacy = each;
  heirs.forEach((h, i) => {
    if (h.player !== null) h.cash += each;
    else homeOf(g, h).fund += each;
    for (const [b, s] of Object.entries(p.holdings)) h.holdings[Number(b)] = (h.holdings[Number(b)] ?? 0) + s / n;
    if (i === 0) legacy += Object.keys(p.holdings).length ? 1 : 0;
  });
  if (!n) g.economy.treasury += Math.max(0, purse);
  p.cash = p.savings = 0;
  p.holdings = {};
  let k = 0;
  const got = new Map<Id, number>();
  for (const q of g.properties) if (q.owner === p.id) {
    if (!n) q.owner = STATE;
    else {
      const h = heirs[k++ % n];
      q.owner = h.id;
      got.set(h.id, (got.get(h.id) ?? 0) + 1);
    }
  }
  for (const b of firmsOf(g, p.id)) {
    const mine = b.owners.find((o) => o.owner === p.id)!;
    if (!n) {
      if (b.owners.length === 1) closeFirm(g, b, false);
      else mine.owner = TRUST;
      continue;
    }
    b.owners = b.owners.filter((o) => o !== mine);
    for (const h of heirs) {
      const old = b.owners.find((o) => o.owner === h.id);
      if (old) old.share += mine.share / n;
      else b.owners.push({ owner: h.id, share: mine.share / n });
    }
    if (b.manager === p.id) b.manager = (heirs.find((h) => ageOf(g, h) >= 18) ?? heirs[0]).id;
    for (const h of heirs) if (h.player !== null) feed(g, h.player, `You inherited ${n > 1 ? 'a share of ' : ''}${b.name} from ${p.first}.`, 'big');
  }
  for (const h of heirs) if (h.player !== null) {
    const homes = got.get(h.id) ?? 0;
    if (legacy > 50 || homes) feed(g, h.player, `${p.first} left you ${g.config.currency.symbol}${Math.round(each).toLocaleString('en-GB')}${homes ? ` and ${homes === 1 ? 'a property' : `${homes} properties`}` : ''}.`, 'big');
  }
}

export function births(g: GameState): void {
  for (const m of [...g.people]) {
    if (!m.alive || !m.pregnant || g.week < m.pregnant.due) continue;
    const father = m.pregnant.other !== null ? g.people[m.pregnant.other] : null;
    m.pregnant = null;
    const parents = father ? [m, father] : [m];
    bear(g, m, parents);
    if (chance(g, 0.0008 + Math.max(0, ageOf(g, m) - 35) * 0.0002)) die(g, m, 'complications in childbirth');
  }
}

/** Bring a child into the family. Used for births and adoptions alike. */
export function bear(g: GameState, m: Person, parents: Person[]): Person {
  const last = parents.find((x) => x.sex === 'm')?.last ?? m.last;
  const c = makePerson(g, { age: 0, household: m.household, parents, last });
  homeOf(g, m).members.push(c.id);
  for (const q of parents) {
    ensureRelation(g, q.id, c.id, 'kin', 62);
    q.health.mind = clamp(q.health.mind + 6);
    q.health.stress = clamp(q.health.stress + 12);
    const what = c.sex === 'f' ? 'daughter' : 'son';
    tell(g, q, `Your ${what} ${c.first} was born.`, (q === m || parents.length === 1) && !parents.some((x) => x !== q && x.player !== null) ? `has had a ${what}, ${c.first}.` : null, 'big');
    for (const s of q.children) if (s !== c.id && g.people[s].alive) ensureRelation(g, s, c.id, 'kin', 40);
    for (const gp of q.parents) if (g.people[gp].alive) ensureRelation(g, gp, c.id, 'kin', 45);
  }
  return c;
}

/** Things that change with age. Runs weekly; most weeks it touches one person in fifty-two. */
export function birthdays(g: GameState): void {
  for (const p of g.people) {
    if (!p.alive || (g.week - p.born) % WEEKS_PER_YEAR !== 0) continue;
    const age = ageOf(g, p);
    if (age < 18) {
      const grow = 1.9;
      for (const k of Object.keys(p.skills) as (keyof Person['skills'])[]) p.skills[k] = clamp(p.skills[k] + grow * (0.4 + p.apt.mind / 90));
    } else if (age > 58) {
      p.skills.technical = clamp(p.skills.technical - 0.4);
      p.health.fitness = clamp(p.health.fitness - 0.8);
    }
    if (age % 10 === 0 && age >= 20 && p.player === null) p.goal = chooseGoal(g, p);
    if (p.player !== null) tell(g, p, `You turned ${age}.`, null, age % 10 === 0 || age === 18 ? 'big' : 'plain');
    if (age === 100) news(g, `${fullName(p)} has turned one hundred.`, 'good');
    const s = p.spouse !== null ? relationOf(g, p.id, p.spouse) : null;
    if (s) s.warmth = clamp(s.warmth + 0.5, -100, 100);
  }
}
