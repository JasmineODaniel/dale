import { CLASSES, type Business, type ClassId, type District, type GameState, type Household, type Id, type Person, type Relation, type Settlement } from './types';
import { ageAt } from './time';

/** Read-only questions about the world, shared by the systems and the interface. */

export const ageOf = (g: GameState, p: Person): number => ageAt(p.born, p.died ?? g.week);
export const fullName = (p: Person): string => `${p.first} ${p.last}`;
export const homeOf = (g: GameState, p: Person): Household => g.households[p.household];
export const isFree = (p: Person): boolean => p.alive && !p.missing;

export function districtOf(g: GameState, p: Person): District {
  return districtOfHousehold(g, homeOf(g, p));
}
export function districtOfHousehold(g: GameState, h: Household): District {
  if (h.property === null) return g.districts.find((d) => d.tier === 'low')!;
  return g.districts[g.properties[h.property].district];
}
export const settlementOf = (g: GameState, p: Person): Settlement => g.settlements[districtOf(g, p).settlement];

export type Stage = 'infant' | 'child' | 'teenager' | 'young adult' | 'adult' | 'elder';
export function stageOf(age: number): Stage {
  if (age < 5) return 'infant';
  if (age < 13) return 'child';
  if (age < 18) return 'teenager';
  if (age < 30) return 'young adult';
  return age < 65 ? 'adult' : 'elder';
}
export const RETIRE_AGE = 66;

export function relationOf(g: GameState, a: Id, b: Id): Relation | undefined {
  const pa = g.people[a];
  const pb = g.people[b];
  const list = pa.rels.length <= pb.rels.length ? pa.rels : pb.rels;
  for (const id of list) {
    const r = g.relations[id];
    if ((r.a === a && r.b === b) || (r.a === b && r.b === a)) return r;
  }
  return undefined;
}
export const otherIn = (r: Relation, me: Id): Id => (r.a === me ? r.b : r.a);

export function siblingsOf(g: GameState, p: Person): Id[] {
  const out = new Set<Id>();
  for (const q of p.parents) for (const c of g.people[q].children) if (c !== p.id) out.add(c);
  return [...out];
}

/** What b is to a, or null when they are not family. */
export function kinship(g: GameState, a: Person, b: Person): string | null {
  const f = b.sex === 'f';
  if (a.spouse === b.id) return f ? 'wife' : 'husband';
  if (a.exes.includes(b.id)) return f ? 'ex-wife' : 'ex-husband';
  if (a.parents.includes(b.id)) return f ? 'mother' : 'father';
  if (a.children.includes(b.id)) return f ? 'daughter' : 'son';
  if (a.parents.some((x) => b.parents.includes(x))) return (a.parents.length > 1 && b.parents.length > 1 && !a.parents.every((x) => b.parents.includes(x)) ? 'half-' : '') + (f ? 'sister' : 'brother');
  if (a.parents.some((x) => g.people[x].parents.includes(b.id))) return f ? 'grandmother' : 'grandfather';
  if (b.parents.some((x) => g.people[x].parents.includes(a.id))) return f ? 'granddaughter' : 'grandson';
  if (a.parents.some((x) => g.people[x].spouse === b.id)) return f ? 'stepmother' : 'stepfather';
  if (b.parents.some((x) => a.spouse === x)) return f ? 'stepdaughter' : 'stepson';
  const sib = (x: Person, y: Person): boolean => x.id !== y.id && x.parents.some((q) => y.parents.includes(q));
  if (a.parents.some((x) => sib(g.people[x], b))) return f ? 'aunt' : 'uncle';
  if (b.parents.some((x) => sib(g.people[x], a))) return f ? 'niece' : 'nephew';
  if (a.parents.some((x) => b.parents.some((y) => sib(g.people[x], g.people[y])))) return 'cousin';
  if (a.parents.some((x) => b.parents.some((y) => g.people[x].spouse === y))) return f ? 'stepsister' : 'stepbrother';
  if (a.spouse !== null) {
    const s = g.people[a.spouse];
    if (s.parents.includes(b.id)) return f ? 'mother-in-law' : 'father-in-law';
    if (sib(s, b)) return f ? 'sister-in-law' : 'brother-in-law';
  }
  if (b.spouse !== null && a.children.includes(b.spouse)) return f ? 'daughter-in-law' : 'son-in-law';
  return null;
}
/** Too closely related to court. */
export const closeKin = (g: GameState, a: Person, b: Person): boolean => {
  const k = kinship(g, a, b);
  return k !== null && !k.startsWith('ex-') && k !== 'wife' && k !== 'husband';
};

export function relationLabel(g: GameState, me: Person, other: Person, r?: Relation): string {
  const kin = kinship(g, me, other);
  if (kin) return kin;
  if (!r) return 'stranger';
  if (r.dating) return 'partner';
  if (r.warmth <= -45) return 'enemy';
  if (r.warmth < -12) return `difficult ${r.bond === 'friend' ? 'acquaintance' : r.bond}`;
  if (r.warmth > 62) return 'close friend';
  if (r.warmth > 30) return 'friend';
  return r.bond === 'friend' ? 'acquaintance' : r.bond === 'partner' ? 'business partner' : r.bond;
}

export const familyOf = (g: GameState, h: Household): Person[] => h.members.map((i) => g.people[i]);
export const activeFirm = (b: Business): boolean => b.closed === null;
export const stakeOf = (b: Business, id: Id): number => b.owners.find((o) => o.owner === id)?.share ?? 0;
export const firmsOf = (g: GameState, id: Id): Business[] => g.businesses.filter((b) => b.closed === null && !b.listed && stakeOf(b, id) > 0);
export const debtsOf = (g: GameState, id: Id): number => g.loans.reduce((s, l) => (!l.closed && l.borrower === id && l.business === null ? s + l.balance : s), 0);

export function dependants(g: GameState, h: Household): number {
  return familyOf(g, h).filter((p) => ageOf(g, p) < 18).length;
}
/** Household size in adult equivalents: children cost less, and sharing saves money. */
export function needs(g: GameState, h: Household): number {
  let n = 0;
  for (const p of familyOf(g, h)) n += ageOf(g, p) < 14 ? 0.35 : n === 0 ? 1 : 0.6;
  return Math.max(1, n);
}

/** Where a household stands now, from income and wealth together. */
export function classOf(g: GameState, h: Household): ClassId {
  const wealth = h.fund + familyOf(g, h).reduce((s, p) => s + Math.max(0, p.cash + p.savings), 0);
  const perHead = (h.income + wealth * 0.0011) / needs(g, h) / g.economy.wageIndex;
  const cut = [215, 335, 520, 830, 1500];
  let i = 0;
  while (i < cut.length && perHead >= cut[i]) i++;
  return CLASSES[i];
}

export function distance(a: Settlement, b: Settlement): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
/** Can somebody living in one settlement work or study in the other without moving? */
export const commutable = (g: GameState, a: Id, b: Id): boolean => a === b || distance(g.settlements[a], g.settlements[b]) < 27;
export const money = (g: GameState, v: number): string => {
  const r = Math.round(v);
  return `${r < 0 ? '−' : ''}${g.config.currency.symbol}${Math.abs(r).toLocaleString('en-GB')}`;
};
