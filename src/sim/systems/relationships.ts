import type { GameState, Id, Person, Relation } from '../core/types';
import { chance, gauss, noise, pick, pickWeighted } from '../core/rng';
import { clamp } from '../core/util';
import { ageOf, closeKin, commutable, districtOf, homeOf, isFree, kinship, otherIn, relationOf, settlementOf } from '../core/query';
import { tell } from '../core/log';
import { chemistry, ensureRelation, marry } from '../world/people';
import { closeIfEmpty, findRental, newHome, settleIn, transfer } from './household';

/** Whom somebody could fall for. Fixed for life, and independent of anything else about them. */
export function attracted(a: Person, b: Person): boolean {
  if (a.player !== null) return true;
  const n = noise(a.id, 77, a.traits.openness);
  if (n < 0.05) return a.sex === b.sex;
  if (n < 0.11) return true;
  return a.sex !== b.sex;
}

export function courtable(g: GameState, a: Person, b: Person): boolean {
  const x = ageOf(g, a);
  const y = ageOf(g, b);
  if (!isFree(a) || !isFree(b) || closeKin(g, a, b)) return false;
  // Adults only court adults; teenagers only see people of their own age.
  if (x < 18 || y < 18) return x >= 14 && y >= 14 && Math.abs(x - y) <= 1 && x < 18 === y < 18;
  return Math.abs(x - y) <= 8 + Math.max(0, Math.min(x, y) - 25) * 0.35;
}

export const partnerOf = (g: GameState, p: Person): Person | null => {
  if (p.spouse !== null) return g.people[p.spouse];
  const r = p.rels.map((i) => g.relations[i]).find((x) => x.dating);
  return r ? g.people[otherIn(r, p.id)] : null;
};

export function warm(r: Relation, by: number): void {
  // Closeness is slow to build at the top and quick to lose.
  const room = by > 0 ? 1 - Math.max(0, r.warmth) / 130 : 1;
  r.warmth = clamp(r.warmth + by * room, -100, 100);
  r.trust = clamp(r.trust + by * 0.35);
}

/** Relationships fade without contact. Family fades more slowly than anyone else. */
export function fadeRelations(g: GameState): void {
  for (const r of g.relations) {
    if ((r.id + g.week) % 4 !== 0) continue;
    const a = g.people[r.a];
    const b = g.people[r.b];
    if (!a.alive || !b.alive) continue;
    const together = a.household === b.household;
    const apart = g.week - r.last;
    if (together) {
      const fit = chemistry(a, b);
      const strain = (a.health.stress + b.health.stress - 70) * 0.012 + homeOf(g, a).arrears * 0.05;
      const npc = a.player === null && b.player === null;
      // Living together pulls a relationship towards what the two temperaments can sustain.
      if (npc) r.warmth = clamp(r.warmth + (fit * 130 - 25 + (r.bond === 'kin' ? 8 : 0) - r.warmth) * 0.022 - strain * 0.5 + gauss(g, 0, 2.4), -100, 100);
      else r.warmth = clamp(r.warmth - Math.max(0.12, strain * 0.6), -100, 100);
      r.last = Math.max(r.last, g.week - 8);
    } else if (apart > 6 && r.warmth > 8) r.warmth -= (r.bond === 'kin' ? 0.22 : r.warmth > 55 ? 0.4 : 0.75) * (r.dating ? 2 : 1);
    if (r.dating && r.warmth < 4) endDating(g, a, b);
    if (!r.estranged && r.warmth < -48 && r.bond === 'kin') {
      r.estranged = true;
      tell(g, a, `You and ${b.first} are no longer speaking.`, `and ${b.first} are no longer speaking.`, 'bad');
    } else if (r.estranged && r.warmth > -8) {
      r.estranged = false;
      tell(g, a, `You and ${b.first} are speaking again.`, `and ${b.first} have made up.`, 'good');
    }
  }
}

/** People see friends and relations on their own account, for good and ill. */
export function mingle(g: GameState, p: Person): void {
  const age = ageOf(g, p);
  if (age < 6) return;
  const live = p.rels.map((i) => g.relations[i]).filter((r) => g.people[otherIn(r, p.id)].alive);
  const n = 1 + Math.round(p.traits.sociability / 45);
  for (let i = 0; i < n; i++) {
    const r = pickWeighted(g, live, (x) => 8 + Math.max(0, x.warmth) + (x.bond === 'kin' ? 12 : 0));
    if (!r) break;
    const o = g.people[otherIn(r, p.id)];
    if (o.player !== null) continue;
    const c = chemistry(p, o);
    const row = chance(g, 0.07 + Math.max(0, -c) * 0.1 + p.health.stress / 900);
    warm(r, row ? gauss(g, -9, 4) : 1.6 + c * 2.6 + gauss(g, 0, 1));
    r.last = g.week;
  }
  if (live.length < 6 + p.traits.sociability / 12 && chance(g, 0.14)) {
    const stranger = someoneNearby(g, p);
    if (stranger) ensureRelation(g, p.id, stranger.id, 'neighbour');
  }
}

export function someoneNearby(g: GameState, p: Person, test: (q: Person) => boolean = () => true): Person | null {
  const d = districtOf(g, p);
  const homes = d.properties.flatMap((i) => g.properties[i].tenants);
  if (!homes.length) return null;
  const age = ageOf(g, p);
  for (let i = 0; i < 10; i++) {
    const q = g.people[pick(g, g.households[pick(g, homes)].members) ?? 0];
    if (!q || q.household === p.household || !isFree(q) || relationOf(g, p.id, q.id)) continue;
    const gap = Math.abs(ageOf(g, q) - age);
    if (age < 18 ? gap > 2 : ageOf(g, q) < 18 || gap > 16) continue;
    if (test(q)) return q;
  }
  return null;
}

/* ---------- Couples ---------- */

export function startDating(g: GameState, a: Person, b: Person): Relation {
  const r = ensureRelation(g, a.id, b.id, 'friend');
  r.dating = true;
  r.romance = Math.max(r.romance, 35);
  tell(g, a, `You and ${b.first} are together.`, b.player === null ? `is seeing ${b.first} ${b.last}.` : null, 'good');
  if (b.player !== null) tell(g, b, `You and ${a.first} are together.`, null, 'good');
  return r;
}

export function endDating(g: GameState, a: Person, b: Person): void {
  const r = relationOf(g, a.id, b.id);
  if (!r) return;
  r.dating = false;
  r.romance *= 0.3;
  r.warmth = clamp(r.warmth - 14, -100, 100);
  for (const [x, y] of [[a, b], [b, a]]) {
    x.health.mind = clamp(x.health.mind - 6);
    if (x.player !== null) tell(g, x, `You and ${y.first} have split up.`, null, 'bad');
  }
}

/** A wedding, and the question of where to live. */
export function wed(g: GameState, a: Person, b: Person): void {
  marry(g, a, b);
  tell(g, a, `You married ${b.first} ${b.last}.`, `married ${b.first} ${b.last}.`, 'big');
  if (b.player !== null) tell(g, b, `You married ${a.first} ${a.last}.`, null, 'big');
  a.health.mind = clamp(a.health.mind + 8);
  b.health.mind = clamp(b.health.mind + 8);
  joinHomes(g, a, b);
}

export function joinHomes(g: GameState, a: Person, b: Person): void {
  const ha = homeOf(g, a);
  const hb = homeOf(g, b);
  if (ha.id === hb.id) return;
  const rank = (p: Person): number => {
    const h = homeOf(g, p);
    return (h.head === p.id ? 10 : 0) + (h.tenure === 'own' ? 6 : 0) + (p.player !== null ? 3 : 0) - h.members.length;
  };
  const [stay, go] = rank(a) >= rank(b) ? [a, b] : [b, a];
  let home = homeOf(g, stay);
  if (home.head !== stay.id) {
    home = newHome(g, stay, true);
    const flat = findRental(g, home, 0.4);
    if (flat !== null) settleIn(g, home, flat, 'rent');
  }
  const kids = go.children.map((i) => g.people[i]).filter((c) => c.alive && ageOf(g, c) < 18 && c.household === go.household);
  const old = homeOf(g, go);
  if (go.player === null && old.head === go.id) {
    // Someone who ran their own home brings their money. A child of the house brings a little.
    const others = old.members.filter((m) => m !== go.id && !kids.some((k) => k.id === m)).length;
    const cut = others ? old.fund * 0.5 : old.fund;
    old.fund -= cut;
    home.fund += Math.max(0, cut);
  }
  transfer(g, go, home);
  for (const k of kids) {
    transfer(g, k, home);
    ensureRelation(g, k.id, stay.id, 'kin', 12);
  }
}

export function divorce(g: GameState, a: Person, b: Person): void {
  const r = relationOf(g, a.id, b.id);
  a.spouse = null;
  b.spouse = null;
  a.exes.push(b.id);
  b.exes.push(a.id);
  if (r) {
    r.romance = 5;
    r.warmth = clamp(r.warmth - 12, -100, 100);
  }
  for (const x of [a, b]) {
    x.health.mind = clamp(x.health.mind - 14);
    x.health.stress = clamp(x.health.stress + 18);
  }
  // Joint money is split. The person who runs the home keeps it, and the other one leaves.
  const h = homeOf(g, a);
  const pa = a.player !== null ? a.cash + a.savings : h.fund;
  const pb = b.player !== null ? b.cash + b.savings : h.fund;
  if (a.player !== null || b.player !== null) {
    const diff = (pa - pb) * 0.35;
    if (diff > 0) shift(g, a, b, diff);
    else shift(g, b, a, -diff);
  }
  if (homeOf(g, a).id === homeOf(g, b).id) {
    const leaver = h.head === a.id ? b : a;
    const stays = h.head === a.id ? a : b;
    const withKids = leaver.traits.kindness + leaver.apt.charm > stays.traits.kindness + stays.apt.charm;
    const n = newHome(g, leaver, withKids);
    const flat = findRental(g, n, 0.45);
    if (flat !== null) settleIn(g, n, flat, 'rent');
    closeIfEmpty(g, h, null);
  }
  tell(g, a, `You and ${b.first} are divorced.`, `and ${b.first} have divorced.`, 'bad');
  if (b.player !== null) tell(g, b, `You and ${a.first} are divorced.`, null, 'bad');
  for (const c of a.children) if (b.children.includes(c)) g.people[c].health.mind = clamp(g.people[c].health.mind - 8);
}

function shift(g: GameState, from: Person, to: Person, amount: number): void {
  if (from.player !== null) {
    from.cash -= amount;
    if (from.cash < 0) {
      const m = Math.min(from.savings, -from.cash);
      from.savings -= m;
      from.cash += m;
    }
  } else homeOf(g, from).fund -= amount;
  if (to.player !== null) to.cash += amount;
  else homeOf(g, to).fund += amount;
}

/** Courtship, marriage, children and separation for people nobody is playing. Runs monthly. */
export function loveLife(g: GameState, p: Person): void {
  const age = ageOf(g, p);
  if (age < 17 || p.player !== null) return;
  if (p.spouse !== null) {
    const s = g.people[p.spouse];
    if (s.player !== null || p.id > s.id) return;
    const r = relationOf(g, p.id, s.id);
    if (r && r.warmth < -4 && chance(g, 0.05)) return divorce(g, p, s);
    tryForChild(g, p, s, r?.warmth ?? 0);
    return;
  }
  const cur = partnerOf(g, p);
  if (cur) {
    if (cur.player !== null) return;
    const r = relationOf(g, p.id, cur.id)!;
    r.romance = clamp(r.romance + 1.6 + chemistry(p, cur) * 3 + gauss(g, 0, 1.5));
    warm(r, 1.2 + chemistry(p, cur) * 2 + gauss(g, 0, 2));
    r.last = g.week;
    if (r.romance < 12 || chance(g, 0.012)) endDating(g, p, cur);
    else if (age >= 21 && ageOf(g, cur) >= 21 && r.romance > 66 && r.warmth > 44 && chance(g, 0.07)) wed(g, p, cur);
    return;
  }
  if (age > 72 || !chance(g, age < 40 ? 0.075 : 0.022)) return;
  const known = p.rels.map((i) => g.people[otherIn(g.relations[i], p.id)]).filter((q) => q.player === null && courtable(g, p, q) && attracted(p, q) && attracted(q, p) && !partnerOf(g, q));
  const q = known.length ? pickWeighted(g, known, (x) => 1 + Math.max(0, relationOf(g, p.id, x.id)!.warmth) * (1 + chemistry(p, x))) : someoneNearby(g, p, (x) => x.player === null && courtable(g, p, x) && attracted(p, x) && attracted(x, p) && !partnerOf(g, x));
  if (q && commutable(g, settlementOf(g, p).id, settlementOf(g, q).id)) {
    const r = startDating(g, p, q);
    r.warmth = Math.max(r.warmth, 30);
  }
}

function tryForChild(g: GameState, a: Person, b: Person, warmth: number): void {
  if (a.sex === b.sex || a.pregnant || b.pregnant) return;
  const mother = a.sex === 'f' ? a : b;
  const age = ageOf(g, mother);
  if (age < 20 || age > 44) return;
  const h = homeOf(g, a);
  const kids = new Set([...a.children, ...b.children]).size;
  const wish = [0.03, 0.024, 0.009, 0.003, 0.001][Math.min(4, kids)] * (1 + (a.traits.kindness + b.traits.kindness - 100) / 200) * (a.goal === 'family' || b.goal === 'family' ? 1.5 : 1);
  if (chance(g, wish * fertility(age) * (warmth > 20 ? 1 : 0.4) * (h.arrears > 2 ? 0.5 : 1))) mother.pregnant = { due: g.week + 39, other: (mother === a ? b : a).id };
}
export const fertility = (age: number): number => (age < 30 ? 1 : age < 35 ? 0.85 : age < 40 ? 0.5 : age < 45 ? 0.15 : 0);

/** Better-off relatives sometimes step in when a branch of the family is in trouble. */
export function familyHelp(g: GameState, p: Person): void {
  const h = homeOf(g, p);
  if (h.head !== p.id || h.fund < 6000 * g.economy.wageIndex || !chance(g, 0.3)) return;
  for (const id of p.rels) {
    const r = g.relations[id];
    if (r.bond !== 'kin' || r.warmth < 22) continue;
    const q = g.people[otherIn(r, p.id)];
    if (!q.alive || q.player !== null || q.household === h.id) continue;
    const theirs = homeOf(g, q);
    if (theirs.arrears < 3) continue;
    const gift = Math.min(h.fund * 0.12, 2500 * g.economy.wageIndex) * (0.4 + p.traits.kindness / 100);
    h.fund -= gift;
    theirs.fund += gift;
    warm(r, 6);
    r.last = g.week;
    tell(g, p, '', `helped ${kinship(g, p, q) ?? 'relative'} ${q.first} with overdue bills.`);
    return;
  }
}

/** Young adults leave home when they can pay for it, or can no longer stand it. */
export function leaveNest(g: GameState, p: Person): void {
  const age = ageOf(g, p);
  const h = homeOf(g, p);
  if (age < 19 || p.player !== null || h.head === p.id || p.spouse === h.head || age > 60) return;
  if (p.spouse !== null && g.people[p.spouse].player !== null) return;
  if (!p.job || !chance(g, 0.02 + (age - 19) * 0.004)) return;
  const n = newHome(g, p, true);
  const flat = findRental(g, n, 0.42);
  if (flat !== null) settleIn(g, n, flat, 'rent');
  tell(g, p, '', `has moved into ${p.sex === 'f' ? 'her' : 'his'} own place.`);
  if (p.spouse !== null && g.people[p.spouse].household === h.id) transfer(g, g.people[p.spouse], n);
}

export const alive = (g: GameState, ids: Id[]): Person[] => ids.map((i) => g.people[i]).filter((p) => p.alive);
