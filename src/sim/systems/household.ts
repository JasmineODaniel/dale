import type { GameState, Household, Id, Person } from '../core/types';
import { chance, pick } from '../core/rng';
import { clamp, removeFrom } from '../core/util';
import { ageOf, commutable, dependants, districtOfHousehold, familyOf, needs, otherIn, RETIRE_AGE, settlementOf } from '../core/query';
import { feed, tell } from '../core/log';
import { ensureRelation, makeHousehold } from '../world/people';
import { charge, earn, funds, INCOME_MEMORY, spend } from './finance';
import { leaveJob, netWage } from './employment';
import { fairRent, isHome, valueOf } from './valuation';

export interface Bills {
  living: number;
  utilities: number;
  housing: number;
  upkeep: number;
  total: number;
}

/** What it costs to run this household for a week. */
export function billsOf(g: GameState, h: Household): Bills {
  const cpi = g.economy.cpi;
  const p = h.property === null ? null : g.properties[h.property];
  const living = needs(g, h) * 108 * cpi * h.lifestyle ** 1.3;
  const utilities = p ? (14 + h.members.length * 4 + p.level * 3) * cpi : 0;
  const housing = p && h.tenure === 'rent' ? p.rent : 0;
  const upkeep = p && h.tenure === 'own' ? (valueOf(g, p) * 0.011) / 52 : 0;
  return { living, utilities, housing, upkeep, total: living + utilities + housing + upkeep };
}

/** Is this person one of the adults responsible for the home, rather than living under someone's roof? */
export const runsHome = (g: GameState, p: Person): boolean => {
  const h = g.households[p.household];
  return h.head === p.id || (p.spouse !== null && h.head === p.spouse);
};

/** The part of the bills that falls on a player who runs the home, by share of earnings. */
export function playerShare(g: GameState, h: Household, p: Person): number {
  let theirs = 0;
  let adults = 0;
  for (const q of familyOf(g, h)) {
    if (q.id === p.id || ageOf(g, q) < 18) continue;
    adults++;
    theirs += netWage(g, q) + (q.retired ? g.economy.pension * g.economy.wageIndex : 0);
  }
  if (!adults) return 1;
  const mine = netWage(g, p) + (p.retired ? g.economy.pension * g.economy.wageIndex : 0);
  if (theirs + mine < 50) return h.fund > 400 ? 0.3 : 1;
  return mine < 1 ? (funds(g, p) > 20000 ? 0.4 : 0) : mine / (mine + theirs);
}

export function householdWeek(g: GameState): void {
  const e = g.economy;
  for (const h of g.households) {
    if (h.ended) continue;
    h.income *= 1 - INCOME_MEMORY;
    benefits(g, h);
    const bills = billsOf(g, h);
    const player = familyOf(g, h).find((p) => p.player !== null && runsHome(g, p));
    const share = player ? playerShare(g, h, player) : 0;
    let paid = true;
    if (player && share > 0) {
      const mine = bills.total * share;
      if (funds(g, player) > -bills.total * 2) {
        charge(g, player, bills.living * share, 'Food and household');
        charge(g, player, bills.utilities * share, 'Utilities');
        if (bills.housing) charge(g, player, bills.housing * share, 'Rent');
        if (bills.upkeep) charge(g, player, bills.upkeep * share, 'Property tax and upkeep');
      } else {
        paid = false;
        charge(g, player, mine * 0.35, 'Food and household');
      }
    }
    if (share < 1) {
      const due = bills.total * (1 - share);
      if (h.fund >= due) h.fund -= due;
      else {
        // Food comes before rent when there is not enough for both.
        paid = false;
        h.fund -= Math.max(0, Math.min(h.fund, due));
      }
    }
    if (bills.housing && paid && h.property !== null) {
      const o = g.properties[h.property].owner;
      if (o >= 0 && g.people[o].alive) earn(g, g.people[o], bills.housing * 0.86, 'Rent received');
    }
    e.treasury += bills.living * 0.08;
    if (paid) h.arrears = Math.max(0, h.arrears - 0.5);
    else fallBehind(g, h);
    if (!h.ended && (g.week + h.id) % 4 === 0) adjustLifestyle(g, h, bills);
  }
  for (const pl of g.players) atHome(g, pl.person);
}

function benefits(g: GameState, h: Household): void {
  const e = g.economy;
  const w = e.wageIndex;
  for (const p of familyOf(g, h)) {
    const age = ageOf(g, p);
    if (age >= RETIRE_AGE && !p.job) {
      earn(g, p, e.pension * w, 'State pension');
      e.treasury -= e.pension * w;
    } else if (age >= 18 && !p.job && !p.edu.now && !p.retired && p.jobless > 1 && funds(g, p) < 12000 * w) {
      earn(g, p, e.welfare * w, 'Unemployment benefit');
      e.treasury -= e.welfare * w;
    }
  }
  const kids = dependants(g, h);
  if (kids && h.income < 700 * w) {
    const pay = kids * 34 * w;
    h.income += pay * INCOME_MEMORY;
    const player = familyOf(g, h).find((p) => p.player !== null && h.head === p.id);
    if (player) earn(g, player, pay, 'Child benefit', false);
    else h.fund += pay;
    e.treasury -= pay;
  }
}

/** A player living under someone else's roof gives board money, or receives pocket money. */
function atHome(g: GameState, id: Id): void {
  const p = g.people[id];
  if (!p.alive || p.player === null || runsHome(g, p)) return;
  const h = g.households[p.household];
  const pl = g.players[p.player];
  const age = ageOf(g, p);
  if (age >= 18) {
    if (pl.keep > 0 && spend(g, p, pl.keep, 'Board at home')) h.fund += pl.keep;
    const bills = billsOf(g, h);
    // Adults at home who give nothing wear out their welcome.
    if (pl.keep < (bills.total / h.members.length) * 0.4 && (p.job || !p.edu.now)) {
      const r = g.people[h.head].rels.map((x) => g.relations[x]).find((x) => otherIn(x, h.head) === id);
      if (r) r.warmth = clamp(r.warmth - 0.18, -100, 100);
    }
  } else if (age >= 7 && h.arrears === 0 && h.fund > 100) {
    const pocket = Math.round(clamp((h.income / needs(g, h)) * 0.028, 2, 90) * (0.5 + age / 24));
    h.fund -= pocket;
    earn(g, p, pocket, 'Pocket money', false);
  }
}

/** Families settle at a standard of living that their income and savings can carry. */
function adjustLifestyle(g: GameState, h: Household, b: Bills): void {
  if (familyOf(g, h).some((p) => p.player !== null && runsHome(g, p))) return;
  const w = g.economy.wageIndex;
  const thin = h.fund < 600 * w;
  const carry = h.income * (thin ? 0.86 : 0.95) + Math.max(0, h.fund - 3000 * w) * 0.0016;
  const debts = h.tenure === 'own' ? h.income * 0.14 : 0;
  const left = Math.max(20, carry - debts - b.utilities - b.housing - b.upkeep);
  const aim = clamp((left / (needs(g, h) * 108 * g.economy.cpi)) ** (1 / 1.3), 0.62, 11);
  h.lifestyle += (aim - h.lifestyle) * 0.25;
}

function fallBehind(g: GameState, h: Household): void {
  h.arrears++;
  for (const p of familyOf(g, h)) {
    p.health.stress = clamp(p.health.stress + 1.6);
    if (ageOf(g, p) >= 18) p.credit = clamp(p.credit - 0.5);
    if (p.player !== null && (h.arrears === 2 || h.arrears === 7)) feed(g, p.player, h.arrears === 2 ? 'The household is behind on its bills.' : h.tenure === 'rent' ? 'The landlord has sent a final notice about the rent.' : 'Unpaid bills are piling up at home.', 'bad');
  }
  if (h.tenure === 'rent' && h.arrears > 11) evict(g, h);
  else if (h.tenure === 'own' && h.arrears > 24) forcedSale(g, h);
}

function evict(g: GameState, h: Household): void {
  for (const p of familyOf(g, h)) {
    p.health.mind = clamp(p.health.mind - 7);
    tell(g, p, 'You were evicted for unpaid rent.', h.head === p.id ? 'was evicted for unpaid rent.' : null, 'bad');
  }
  vacate(g, h);
  h.arrears = 4;
  h.lifestyle = Math.min(h.lifestyle, 0.75);
  const next = findRental(g, h, 0.5);
  if (next !== null) settleIn(g, h, next, 'rent');
}

function forcedSale(g: GameState, h: Household): void {
  const p = h.property === null ? null : g.properties[h.property];
  if (!p || p.owner < 0) return;
  const owner = g.people[p.owner];
  let price = valueOf(g, p) * 0.9;
  for (const l of g.loans) if (!l.closed && l.property === p.id) {
    price -= l.balance;
    l.closed = true;
  }
  p.owner = -2;
  earn(g, owner, Math.max(0, price), 'House sale', false);
  h.tenure = 'rent';
  h.arrears = 0;
  p.rent = fairRent(g, p);
  tell(g, owner, 'You had to sell your home to clear what you owed. You are renting it now.', `had to sell ${owner.sex === 'f' ? 'her' : 'his'} home.`, 'bad');
}

/* ---------- Moving ---------- */

export function vacate(g: GameState, h: Household): void {
  if (h.property !== null) removeFrom(g.properties[h.property].tenants, h.id);
  h.property = null;
  h.tenure = 'shelter';
}

export function settleIn(g: GameState, h: Household, property: Id, tenure: 'own' | 'rent'): void {
  vacate(g, h);
  const p = g.properties[property];
  h.property = property;
  h.tenure = tenure;
  p.tenants.push(h.id);
  if (tenure === 'rent' && p.rent <= 0) p.rent = fairRent(g, p);
  for (const q of familyOf(g, h)) dropFarJob(g, q);
}

/** Nobody can keep a job they can no longer travel to. */
function dropFarJob(g: GameState, p: Person): void {
  if (!p.job || commutable(g, settlementOf(g, p).id, g.businesses[p.job.business].settlement)) return;
  const firm = g.businesses[p.job.business].name;
  leaveJob(g, p);
  tell(g, p, `You had to give up your job at ${firm}. It was too far from your new home.`, 'has given up a job that was too far from home.', 'bad');
}

export const freeUnits = (g: GameState, id: Id): number => {
  const p = g.properties[id];
  return isHome(p) && !p.works ? p.units - p.tenants.length : 0;
};

/** The best home to let that a household can afford near where its people work or study. */
export function findRental(g: GameState, h: Household, burden = 0.36, near?: Id): Id | null {
  const head = g.people[h.head];
  const town = near ?? (head.job ? g.businesses[head.job.business].settlement : districtOfHousehold(g, h).settlement);
  const pool: Id[] = [];
  for (const p of g.properties) {
    if (!isHome(p) || p.works || p.tenants.length >= p.units) continue;
    if (p.owner >= 0 && p.kind !== 'apartments' && p.ask !== null) continue;
    if (!commutable(g, g.districts[p.district].settlement, town)) continue;
    pool.push(p.id);
  }
  let best: Id | null = null;
  let top = -Infinity;
  const budget = Math.max(h.income, 150) * burden;
  for (let i = 0; i < 26 && pool.length; i++) {
    const p = g.properties[pick(g, pool)];
    const rent = p.rent > 0 ? p.rent : fairRent(g, p);
    if (rent > budget) continue;
    const d = g.districts[p.district];
    const size = p.kind === 'apartments' && h.members.length > 3 ? -20 : 0;
    const value = d.development * 0.6 + d.safety * 0.4 + p.condition * 0.2 + p.level * 5 + size - (rent / Math.max(1, fairRent(g, p)) - 1) * 90 - (rent / budget) * 14 + (d.settlement === town ? 14 : 0);
    if (value > top) [best, top] = [p.id, value];
  }
  return best;
}

/** Take people out of one household and into another. Empty households come to an end. */
export function transfer(g: GameState, p: Person, to: Household): void {
  const from = g.households[p.household];
  if (from.id === to.id) return;
  removeFrom(from.members, p.id);
  p.household = to.id;
  to.members.push(p.id);
  closeIfEmpty(g, from, to);
  if (to.property !== null) dropFarJob(g, p);
}

export function closeIfEmpty(g: GameState, h: Household, heir: Household | null): void {
  const adults = familyOf(g, h).filter((p) => ageOf(g, p) >= 16);
  if (h.members.length === 0) {
    if (heir) {
      heir.fund += h.fund;
      heir.income += h.income * 0.5;
    }
    h.fund = 0;
    vacate(g, h);
    h.ended = true;
  } else if (!h.members.includes(h.head)) {
    h.head = (adults.sort((a, b) => ageOf(g, b) - ageOf(g, a))[0] ?? familyOf(g, h)[0]).id;
    h.name = g.people[h.head].last;
  }
}

/** Set up a new household for one person, plus any children under 18 who live with and depend on them. */
export function newHome(g: GameState, p: Person, takeChildren: boolean): Household {
  const old = g.households[p.household];
  const h = makeHousehold(g, 'solo', old.origin, p.last);
  h.head = p.id;
  h.lifestyle = old.lifestyle;
  const kids = takeChildren ? p.children.map((i) => g.people[i]).filter((c) => c.alive && c.household === old.id && ageOf(g, c) < 18) : [];
  if (p.player === null && old.fund > 0) {
    const cut = Math.min(old.fund * 0.3, 6000 * g.economy.wageIndex);
    old.fund -= cut;
    h.fund += cut;
  }
  h.income = netWage(g, p);
  transfer(g, p, h);
  for (const c of kids) transfer(g, c, h);
  return h;
}

/** Children never live alone. Family first, then a foster family. */
export function rehomeChildren(g: GameState, h: Household): void {
  if (h.ended || familyOf(g, h).some((p) => ageOf(g, p) >= 18)) return;
  for (const c of familyOf(g, h)) {
    const kin = new Set<Id>();
    for (const q of c.parents) {
      const par = g.people[q];
      kin.add(q);
      for (const x of par.parents) {
        kin.add(x);
        for (const y of g.people[x].children) kin.add(y);
      }
    }
    for (const q of c.parents) for (const s of g.people[q].children) kin.add(s);
    const able = [...kin].map((i) => g.people[i]).filter((q) => q.alive && q.id !== c.id && ageOf(g, q) >= 20 && ageOf(g, q) < 80 && q.household !== h.id && q.player === null);
    const taker = able.sort((a, b) => b.traits.kindness - a.traits.kindness)[0];
    const fosters = g.households.filter((x) => !x.ended && x.id !== h.id && x.arrears === 0 && x.members.length < 5 && x.property !== null && ageOf(g, g.people[x.head]) >= 28 && ageOf(g, g.people[x.head]) < 62 && g.people[x.head].traits.kindness > 60 && g.people[x.head].player === null);
    const near = fosters.filter((x) => districtOfHousehold(g, x).settlement === settlementOf(g, c).id);
    const home = taker ? g.households[taker.household] : pick(g, near.length ? near : fosters.length ? fosters : g.households.filter((x) => !x.ended && x.id !== h.id && ageOf(g, g.people[x.head]) > 25));
    transfer(g, c, home);
    for (const m of home.members) if (m !== c.id) ensureRelation(g, c.id, m, taker ? 'kin' : 'friend', 24);
    const host = g.people[home.head];
    tell(g, c, taker ? `You have gone to live with ${host.first} ${host.last}, your family.` : `You have been placed with a foster family, the ${home.name}s.`, `has gone to live with ${host.first} ${host.last}.`, 'big');
  }
}

/** Households in the wrong home look for a better one: the homeless, the squeezed, and the restless. */
export function movers(g: GameState): void {
  for (const h of g.households) {
    if (h.ended || !h.members.length) continue;
    const player = familyOf(g, h).some((p) => p.player !== null && runsHome(g, p));
    if (player) continue;
    if (h.tenure === 'own') continue;
    const rent = h.property !== null ? g.properties[h.property].rent : 0;
    const squeezed = rent > h.income * 0.45;
    const homeless = h.property === null;
    if (!homeless && !(squeezed ? chance(g, 0.3) : chance(g, 0.008))) continue;
    const next = findRental(g, h, homeless ? 0.5 : 0.34);
    if (next === null || next === h.property) continue;
    settleIn(g, h, next, 'rent');
    const d = g.districts[g.properties[next].district];
    tell(g, g.people[h.head], '', `has moved to ${d.name}.`);
    for (const p of familyOf(g, h)) if (p.player !== null) feed(g, p.player, `Your family has moved to ${d.name}.`, 'big');
  }
}
