import type { Business, Id, SectorId } from '../../core/types';
import { chance } from '../../core/rng';
import { clamp, nice } from '../../core/util';
import { ageOf, commutable, fullName, money, relationOf, settlementOf, stakeOf } from '../../core/query';
import { SECTORS } from '../../data/sectors';
import { absorb, closeFirm, foundFirm, payOut, premisesFor, startupCost, unitCost, upgradeCost } from '../../systems/business';
import { charge, creditLimit, earn, firmValue, funds, openLoan, spend } from '../../systems/finance';
import { layOff } from '../../systems/employment';
import { missingRole, marketWage } from '../../systems/staffing';
import { ensureRelation } from '../../world/people';
import { done, no, NO_TIME, useHours, type Act, type Result } from './kit';

export const MIN_AGE = 16;

export function startFirm(a: Act, sector: SectorId, property: Id | null, name: string, extra: number): Result {
  const { g, me } = a;
  const s = SECTORS[sector];
  if (sector === 'public') return no('Only the state runs public services.');
  if (ageOf(g, me) < MIN_AGE) return no(`You have to be ${MIN_AGE} to register a business.`);
  if (property === null && !s.home) return no(`${s.name} needs proper premises.`);
  if (property !== null && !premisesFor(g, sector, g.districts[g.properties[property].district].settlement).includes(property)) return no('Those premises are not available for this.');
  if (property !== null && !commutable(g, settlementOf(g, me).id, g.districts[g.properties[property].district].settlement)) return no('Too far away to run from here.');
  const cost = startupCost(g, sector, property === null);
  if (extra < 0 || funds(g, me) < cost + extra) return no(`You need ${money(g, cost + Math.max(0, extra))} to open.`);
  if (!useHours(a, 8)) return no(NO_TIME);
  charge(g, me, cost + extra, 'Starting a business');
  // Half of the set-up cost is spent on fittings and permits. The rest becomes working capital.
  const b = foundFirm(g, me, sector, { name, property, capital: cost * 0.5 + extra });
  b.target = 0;
  if (a.pl.plan.hours.business < 10) a.pl.plan.hours.business = 20;
  return done(`${b.name} is open. You have set aside ${a.pl.plan.hours.business} hours a week to run it.`);
}

const mine = (a: Act, id: Id): Business | null => {
  const b = a.g.businesses[id];
  return b && b.closed === null && b.manager === a.me.id ? b : null;
};
const NOT_YOURS = 'You do not run that business.';

export type FirmSetting = 'price' | 'target' | 'marketing' | 'pay' | 'autoStock';
export function setFirm(a: Act, id: Id, key: FirmSetting, value: number): Result {
  const b = mine(a, id);
  if (!b) return no(NOT_YOURS);
  switch (key) {
    case 'price': b.price = clamp(value, 0.6, 1.7); return done(`Prices are now ${Math.round(b.price * 100)}% of the going rate.`);
    case 'target': {
      b.target = Math.round(clamp(value, 0, 60));
      const role = b.staff.length < b.target ? missingRole(a.g, b) : null;
      return done(role ? `You are advertising for a ${role.title.toLowerCase()} at ${money(a.g, marketWage(a.g, role) * b.pay)} a week.` : `Your team is set at ${b.target}.`);
    }
    case 'marketing': b.marketing = clamp(value, 0, 5000); return done(`You are spending ${money(a.g, b.marketing)} a week on advertising.`);
    case 'pay': {
      const old = b.pay;
      b.pay = clamp(value, 0.8, 1.6);
      for (const i of b.staff) {
        const j = a.g.people[i].job!;
        j.wage = nice(Math.max(a.g.economy.minWage * a.g.economy.wageIndex * (j.hours / 40), (j.wage * b.pay) / old));
        j.standing = clamp(j.standing + (b.pay - old) * 60);
        j.performance = clamp(j.performance + (b.pay - old) * 40);
      }
      return done(`You now pay ${Math.round(b.pay * 100)}% of the going rate.`);
    }
    case 'autoStock': b.autoStock = value > 0; return done(b.autoStock ? 'Stock will be reordered for you.' : 'You will order stock yourself.');
  }
}

export function buyStock(a: Act, id: Id, units: number): Result {
  const b = mine(a, id);
  if (!b) return no(NOT_YOURS);
  if (!SECTORS[b.sector].stocked) return no('This business does not hold stock.');
  const cost = units * unitCost(a.g, b);
  if (units <= 0 || b.cash < cost) return no(`The business has ${money(a.g, b.cash)}, and that would cost ${money(a.g, cost)}.`);
  b.cash -= cost;
  b.stock += units;
  return done(`${Math.round(units)} ${SECTORS[b.sector].unit} worth of stock is on its way.`);
}

export function upgrade(a: Act, id: Id): Result {
  const b = mine(a, id);
  if (!b) return no(NOT_YOURS);
  const cost = upgradeCost(a.g, b);
  if (b.equipment >= 12) return no('There is nothing better to buy.');
  if (b.cash < cost) return no(`The business needs ${money(a.g, cost)} for that.`);
  b.cash -= cost;
  b.equipment++;
  return done('New equipment is in. You can produce more, and better.');
}

export function dismiss(a: Act, id: Id, person: Id): Result {
  const b = mine(a, id);
  if (!b || !b.staff.includes(person)) return no(NOT_YOURS);
  const p = a.g.people[person];
  layOff(a.g, p, `${b.name} let ${p.sex === 'f' ? 'her' : 'him'} go`);
  b.target = Math.max(0, b.target - 1);
  const r = ensureRelation(a.g, a.me.id, person, 'colleague');
  r.warmth = clamp(r.warmth - 30, -100, 100);
  for (const i of b.staff) a.g.people[i].job!.standing = clamp(a.g.people[i].job!.standing - 4);
  return done(`You let ${p.first} go, with redundancy pay.`);
}

export function moveCapital(a: Act, id: Id, amount: number): Result {
  const b = mine(a, id);
  if (!b) return no(NOT_YOURS);
  if (amount > 0) {
    if (!spend(a.g, a.me, amount, 'Money put into a business')) return no('You do not have that much.');
    b.cash += amount;
    return done(`You put ${money(a.g, amount)} into ${b.name}.`);
  }
  if (b.cash < -amount) return no(`${b.name} only has ${money(a.g, b.cash)}.`);
  payOut(a.g, b, -amount);
  return done(`${b.name} paid out ${money(a.g, -amount)} to its owners, less tax.`);
}

export function firmLoan(a: Act, id: Id, amount: number): Result {
  const b = mine(a, id);
  if (!b) return no(NOT_YOURS);
  const cap = creditLimit(a.g, a.me, 'business');
  if (amount <= 0 || amount > cap) return no(`The bank will lend you up to ${money(a.g, cap)}.`);
  const l = openLoan(a.g, a.me, 'business', amount, 156, { business: b.id });
  b.cash += amount;
  return done(`${b.name} has borrowed ${money(a.g, amount)} at ${(l.rate * 100).toFixed(1)}%, repaid at ${money(a.g, l.weekly)} a week for three years.`);
}

export function shutFirm(a: Act, id: Id): Result {
  const b = mine(a, id);
  if (!b) return no(NOT_YOURS);
  if (stakeOf(b, a.me.id) < 0.5) return no('You need at least half of the business to close it.');
  closeFirm(a.g, b, b.cash < 0);
  return done(`${b.name} has closed.`);
}

/** Buy into, or buy out, a private firm. The owner decides whether the price is right. */
export function buyStake(a: Act, id: Id, share: number, offer: number): Result {
  const { g, me } = a;
  const b = g.businesses[id];
  if (!b || b.closed !== null || b.state || b.listed) return no('That business is not for sale privately.');
  const seller = b.owners.filter((o) => o.owner !== me.id && (o.owner < 0 || g.people[o.owner].player === null)).sort((x, y) => y.share - x.share)[0];
  if (!seller || seller.share < share - 0.001) return no('Nobody owns that much of it.');
  if (ageOf(g, me) < 18) return no('You have to be 18 to buy shares in a business.');
  if (funds(g, me) < offer) return no('You do not have that much.');
  if (!useHours(a, 4)) return no(NO_TIME);
  const worth = firmValue(g, id) * share;
  const p = seller.owner >= 0 ? g.people[seller.owner] : null;
  const like = p ? (relationOf(g, me.id, p.id)?.warmth ?? 0) / 400 : 0;
  const attached = p ? (p.goal === 'business' ? 0.35 : 0.12) + (share > 0.5 ? 0.12 : 0) : 0.05;
  const press = b.cash < 0 || b.red > 0 ? 0.35 : 0;
  const ratio = offer / Math.max(1, worth) - 1;
  if (!chance(g, clamp(0.35 + (ratio - attached + press + like) * 2.4 + (me.skills.business - 40) / 300, 0, 0.97))) {
    if (p) ensureRelation(g, me.id, p.id, 'neighbour');
    return done(`${p ? fullName(p) : 'The trust'} turned you down. ${ratio < attached ? 'The offer was too low.' : 'It was close.'}`);
  }
  charge(g, me, offer, 'Investment in a business');
  if (p) earn(g, p, offer * 0.88, 'Sale of a business stake', false);
  seller.share -= share;
  b.owners = b.owners.filter((o) => o.share > 0.001);
  const own = b.owners.find((o) => o.owner === me.id);
  if (own) own.share += share;
  else b.owners.push({ owner: me.id, share });
  if (stakeOf(b, me.id) > 0.5) b.manager = me.id;
  if (p) ensureRelation(g, me.id, p.id, 'partner', 25);
  return done(`You now own ${Math.round(stakeOf(b, me.id) * 100)}% of ${b.name}${b.manager === me.id ? ', and you run it' : ''}.`);
}

/** Bring somebody in as a partner in your own firm, for cash. */
export function sellStake(a: Act, id: Id, person: Id, share: number): Result {
  const { g, me } = a;
  const b = mine(a, id);
  if (!b) return no(NOT_YOURS);
  if (stakeOf(b, me.id) - share < 0.05) return no('You would have almost nothing left.');
  const q = g.people[person];
  const h = g.households[q.household];
  const price = nice(firmValue(g, b.id) * share);
  if (!q.alive || q.player !== null) return no('They cannot be asked.');
  if (!useHours(a, 3)) return no(NO_TIME);
  const r = ensureRelation(g, me.id, person, 'friend');
  const avg = b.history.length ? b.history.reduce((s, x) => s + x, 0) / b.history.length : 0;
  if (h.fund < price * 1.5) return done(`${q.first} would like to, but does not have ${money(g, price)}.`);
  if (!chance(g, clamp(0.15 + r.warmth / 150 + (q.traits.nerve - 50) / 150 + (avg > 0 ? 0.25 : -0.25), 0, 0.95))) return done(`${q.first} thought about it for a day, and said no.`);
  h.fund -= price;
  earn(g, me, price * 0.88, 'Sale of a business stake', false);
  b.owners.find((o) => o.owner === me.id)!.share -= share;
  const o = b.owners.find((x) => x.owner === person);
  if (o) o.share += share;
  else b.owners.push({ owner: person, share });
  r.bond = 'partner';
  return done(`${q.first} bought ${Math.round(share * 100)}% of ${b.name} for ${money(g, price)}.`);
}

/** Merge a firm you control into another one in the same line of business. */
export function mergeFirms(a: Act, into: Id, other: Id): Result {
  const x = mine(a, into);
  const y = mine(a, other);
  if (!x || !y || x === y) return no('You have to control both businesses.');
  if (x.sector !== y.sector) return no('They are in different lines of business.');
  if (stakeOf(y, a.me.id) < 0.999) return no(`You need to own all of ${y.name} first.`);
  absorb(a.g, x, y);
  return done(`${y.name} is now part of ${x.name}.`);
}

