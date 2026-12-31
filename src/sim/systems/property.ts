import { BANK, STATE, TRUST, type GameState, type Id, type Person, type Property } from '../core/types';
import { chance, pick, pickWeighted } from '../core/rng';
import { clamp, nice } from '../core/util';
import { ageOf, commutable, districtOf, fullName, homeOf, money, relationOf } from '../core/query';
import { feed, tell } from '../core/log';
import { earn, loanRate, openLoan, repay, spend, weeklyPayment } from './finance';
import { settleIn } from './household';
import { fairRent, isHome, valueOf, PROPERTY_NAMES } from './valuation';

export const addressOf = (g: GameState, p: Property): string => {
  const d = g.districts[p.district];
  return `${PROPERTY_NAMES[p.kind]}, ${(p.x + p.y * 3) % 97 + 1} ${STREETS[(p.block * 5 + d.id * 3) % STREETS.length]} ${p.kind === 'farm' ? 'Lane' : 'Street'}, ${d.name}`;
};
const STREETS = ['Alder', 'Beacon', 'Candle', 'Chapel', 'Clover', 'Cooper', 'Coral', 'Drover', 'Ferry', 'Finch', 'Garland', 'Hazel', 'Heron', 'Juniper', 'Kiln', 'Lantern', 'Larch', 'Meridian', 'Nightingale', 'Paper', 'Pilgrim', 'Quarry', 'Rowan', 'Sailcloth', 'Silver', 'Tanner', 'Thistle', 'Weaver', 'Willow'];

export const ownerName = (g: GameState, id: Id): string =>
  id === STATE ? 'The state' : id === TRUST ? `${g.config.country} Land Trust` : id === BANK ? 'National Bank (repossessed)' : fullName(g.people[id]);

/** Hand a property over. Clears the seller's mortgage from the proceeds. */
export function convey(g: GameState, p: Property, buyer: Id, price: number): void {
  const seller = p.owner;
  let left = price;
  for (const l of g.loans) if (!l.closed && l.property === p.id) {
    const pay = Math.min(left, l.balance);
    left -= pay;
    repay(g, l, pay);
    if (!l.closed) l.property = null;
  }
  if (seller >= 0 && g.people[seller].alive) {
    earn(g, g.people[seller], left * 0.985, 'Property sale', false);
    if (g.people[seller].player !== null) feed(g, g.people[seller].player!, `You sold ${addressOf(g, p)} for ${money(g, price)}.`, 'good');
    const h = homeOf(g, g.people[seller]);
    if (h.property === p.id && h.tenure === 'own') {
      h.tenure = 'rent';
      p.rent = fairRent(g, p);
    }
  }
  p.owner = buyer;
  p.ask = null;
  if (buyer >= 0) {
    const h = homeOf(g, g.people[buyer]);
    if (h.property === p.id) h.tenure = 'own';
  }
}

export const DEPOSIT = 0.15;

/** Chance that a seller takes an offer. Sellers in debt are softer, and charm helps a little. */
export function offerOdds(g: GameState, buyer: Person, p: Property, offer: number): number {
  const ask = p.ask ?? valueOf(g, p) * (p.owner >= 0 ? 1.22 : 1.04);
  let floor = p.owner === BANK ? 0.88 : p.owner === TRUST ? 0.95 : 0.93;
  if (p.owner >= 0) {
    const s = g.people[p.owner];
    if (homeOf(g, s).arrears > 0) floor -= 0.12;
    floor -= clamp((relationOf(g, buyer.id, s.id)?.warmth ?? 0) / 900, -0.08, 0.08);
  }
  floor -= buyer.apt.charm / 2500 + buyer.skills.business / 3000;
  return clamp((offer / ask - floor) / 0.07 + 0.35, 0, 1);
}

/** Works, wear, vacancies and sales between people who are not players. Runs monthly by district. */
export function propertyMonth(g: GameState): void {
  for (const p of g.properties) {
    if (p.kind === 'land' || p.kind === 'civic') continue;
    p.condition = clamp(p.condition - 0.16);
    const owner = p.owner >= 0 ? g.people[p.owner] : null;
    if (owner?.player == null) {
      if (p.condition < 58 && chance(g, 0.12)) {
        const cost = valueOf(g, p) * 0.03;
        if (!owner || spend(g, owner, cost, 'Repairs')) p.condition = clamp(p.condition + 28);
      }
      if (p.tenants.length && chance(g, 0.08)) p.rent = Math.round(p.rent + (fairRent(g, p) - p.rent) * 0.7);
      else if (!p.tenants.length) p.rent = fairRent(g, p);
    } else if (p.tenants.length && p.ask === null) unhappyTenants(g, p, owner);
    if (p.ask !== null) tradeListing(g, p, owner);
    else if (owner && owner.player === null && homeOf(g, owner).property !== p.id && chance(g, homeOf(g, owner).fund < 0 || homeOf(g, owner).arrears ? 0.1 : 0.0025)) p.ask = nice(valueOf(g, p) * (0.98 + owner.traits.ambition / 1200));
    else if (!owner && p.owner !== STATE && chance(g, p.owner === BANK ? 0.2 : 0.004)) p.ask = nice(valueOf(g, p) * (p.owner === BANK ? 0.9 : 1.04));
  }
  buyers(g);
  developers(g);
}

/** Commercial builders put up homes when empty ones are scarce, which is what keeps rents in check. */
function developers(g: GameState): void {
  let units = 0;
  let empty = 0;
  for (const p of g.properties) {
    if (isHome(p)) {
      units += p.units;
      empty += p.units - p.tenants.length;
    }
    if (p.works) empty += p.works.units;
  }
  const vacancy = empty / Math.max(1, units);
  if (vacancy > 0.07 || !chance(g, 0.65)) return;
  const plots = g.properties.filter((p) => p.kind === 'land' && p.owner === TRUST && !p.works);
  if (plots.length) {
    const p = pick(g, plots);
    const t = g.districts[p.district].tier;
    const to = t === 'wealthy' ? 'villa' : t === 'middle' ? (chance(g, 0.5) ? 'house' : 'apartments') : t === 'rural' ? 'cottage' : 'apartments';
    p.works = { weeks: 26, to, units: to === 'apartments' ? 6 : 1, level: 2 };
    return;
  }
  const blocks = g.properties.filter((p) => (p.kind === 'apartments' || p.kind === 'terrace') && !p.works && p.units < 12 && (p.owner === TRUST || p.owner === STATE));
  if (!blocks.length) return;
  const b = pick(g, blocks);
  if (b.kind === 'apartments') b.units += 2;
  else if (b.tenants.length === 0) b.works = { weeks: 30, to: 'apartments', units: 6, level: 2 };
}

export function worksWeek(g: GameState): void {
  for (const p of g.properties) {
    if (!p.works || --p.works.weeks > 0) continue;
    p.kind = p.works.to;
    p.units = p.works.units;
    p.level = p.works.level;
    p.condition = 100;
    p.works = null;
    p.rent = fairRent(g, p);
    const d = g.districts[p.district];
    d.development = clamp(d.development + 1.2);
    if (p.owner >= 0) tell(g, g.people[p.owner], `Building work is finished at ${addressOf(g, p)}.`, null, 'good');
  }
}

/** Tenants of a player leave when the place is overpriced or falling apart. */
function unhappyTenants(g: GameState, p: Property, owner: Person): void {
  const over = p.rent / fairRent(g, p);
  for (const id of [...p.tenants]) {
    const h = g.households[id];
    if (h.head === owner.id || h.members.includes(owner.id)) continue;
    const push = Math.max(0, over - 1.08) * 0.8 + Math.max(0, 45 - p.condition) * 0.008 + (p.rent > h.income * 0.5 ? 0.15 : 0);
    if (!chance(g, push)) continue;
    p.tenants = p.tenants.filter((t) => t !== id);
    h.property = null;
    h.tenure = 'shelter';
    feed(g, owner.player!, `The ${h.name}s have moved out of ${addressOf(g, p)}. ${over > 1.08 ? 'They said the rent was too high.' : 'They said it needed too many repairs.'}`, 'bad');
  }
}

function tradeListing(g: GameState, p: Property, owner: Person | null): void {
  const ratio = p.ask! / valueOf(g, p);
  if (owner?.player == null && chance(g, 0.12)) p.ask = nice(p.ask! * 0.97);
  if (!chance(g, clamp(0.3 - (ratio - 1) * 2.2 + g.economy.cycle * 0.12, 0, 0.7))) return;
  const buyer = pickWeighted(g, g.households, (h) => {
    if (h.ended || h.fund < p.ask! * 0.35) return 0;
    const head = g.people[h.head];
    if (!head.alive || head.player !== null || head.id === p.owner) return 0;
    return head.goal === 'wealth' || head.goal === 'home' ? 3 : 1;
  });
  if (!buyer) return;
  const head = g.people[buyer.head];
  const cash = Math.min(buyer.fund * 0.7, p.ask!);
  if (cash < p.ask!) openLoan(g, head, 'mortgage', p.ask! - cash, 1040, { property: undefined });
  buyer.fund -= cash;
  convey(g, p, head.id, p.ask!);
  if (cash < valueOf(g, p)) {
    const l = g.loans[g.loans.length - 1];
    if (l.borrower === head.id && !l.closed && l.kind === 'mortgage') l.property = p.id;
  }
}

/** Renting families who have saved a deposit look for a home of their own. */
function buyers(g: GameState): void {
  for (const h of g.households) {
    if (h.ended || h.tenure !== 'rent' || !chance(g, 0.05)) continue;
    const head = g.people[h.head];
    if (!head.alive || head.player !== null || h.members.some((i) => g.people[i].player !== null && g.people[i].spouse === h.head) || ageOf(g, head) > 60) continue;
    const reach = Math.min(h.fund / (DEPOSIT + 0.04), h.income * 52 * 4);
    if (reach < 40000 * g.economy.propertyIndex) continue;
    const here = h.property !== null ? g.properties[h.property] : null;
    const sitting = here && here.kind !== 'apartments' && here.owner !== STATE && (here.owner < 0 || g.people[here.owner].player === null) && valueOf(g, here) < reach ? here : null;
    const town = districtOf(g, head).settlement;
    const options = g.properties.filter((p) => isHome(p) && p.kind !== 'apartments' && !p.works && (p.ask !== null || p.owner === TRUST) && p.tenants.length === 0 && valueOf(g, p) * 1.04 < reach && commutable(g, g.districts[p.district].settlement, town));
    const p = sitting ?? (options.length ? options.reduce((a, b) => (valueOf(g, b) > valueOf(g, a) ? b : a), pick(g, options)) : null);
    if (!p) continue;
    const price = nice(p.ask ?? valueOf(g, p) * 1.04);
    const deposit = Math.max(price * DEPOSIT, Math.min(h.fund * 0.6, price));
    if (h.fund < deposit) continue;
    h.fund -= deposit;
    convey(g, p, head.id, price);
    if (price > deposit) openLoan(g, head, 'mortgage', price - deposit, 1300, { property: p.id });
    settleIn(g, h, p.id, 'own');
    tell(g, head, '', `bought a home in ${g.districts[p.district].name}.`, 'good');
    for (const i of h.members) if (g.people[i].player !== null) feed(g, g.people[i].player!, `Your family bought a home in ${g.districts[p.district].name}.`, 'big');
  }
}

/** Terms for a mortgage of a given size. */
export function mortgageTerms(g: GameState, p: Person, amount: number): { rate: number; weekly: number } {
  const rate = loanRate(g, p, 'mortgage');
  return { rate, weekly: weeklyPayment(amount, rate, 1300) };
}
