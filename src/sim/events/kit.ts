import type { GameState, Id, LifeEvent, Person, PlayerState } from '../core/types';
import { chance, rnd } from '../core/rng';
import { clamp } from '../core/util';
import { ageOf, familyOf, homeOf, kinship, otherIn, relationOf } from '../core/query';
import { warm } from '../systems/relationships';

/** Everything an event needs to know about the moment it happens in. */
export interface Ctx {
  g: GameState;
  pl: PlayerState;
  me: Person;
  age: number;
}

export interface Choice {
  id: string;
  label: string;
  /** What the player can reasonably know before deciding. */
  hint?: string;
  /** Reason the option cannot be taken. */
  blocked?: string | null;
  /** Settle the event and say what happened. */
  run: (c: Ctx, e: LifeEvent) => string;
}

export interface EventDef {
  id: string;
  title: (c: Ctx, e: LifeEvent) => string;
  text: (c: Ctx, e: LifeEvent) => string;
  /** The event lapses if this part of the player's life ends before they answer. */
  needs?: 'job' | 'school';
  /** Expected times a year in these circumstances. Zero when it cannot happen. */
  rate: (c: Ctx) => number;
  /** Gather the people and numbers involved. Returning null cancels the event. */
  make?: (c: Ctx) => LifeEvent['data'] | null;
  choices: (c: Ctx, e: LifeEvent) => Choice[];
  /** Weeks before the same thing can come up again. */
  rest?: number;
  mood?: 'trouble' | 'chance' | 'people';
}

export const num = (e: LifeEvent, k: string): number => Number(e.data[k] ?? 0);
export const who = (c: Ctx, e: LifeEvent, k = 'who'): Person => c.g.people[num(e, k)];

export const mind = (p: Person, d: number): void => void (p.health.mind = clamp(p.health.mind + d));
export const stress = (p: Person, d: number): void => void (p.health.stress = clamp(p.health.stress + d));
export const skill = (p: Person, k: keyof Person['skills'], d: number): void => void (p.skills[k] = clamp(p.skills[k] + d));

export function bond(c: Ctx, id: Id, by: number): void {
  const r = relationOf(c.g, c.me.id, id);
  if (!r) return;
  warm(r, by);
  r.last = c.g.week;
}

/** Chance of success from a base, a relevant ability (0-100, 50 is average) and how much it matters. */
export const odds = (base: number, ability: number, weight = 0.5): number => clamp(base + ((ability - 50) / 100) * weight, 0.04, 0.96);
export const roll = (c: Ctx, p: number): boolean => chance(c.g, p);
export const pct = (p: number): string => (p >= 0.8 ? 'Very likely to work' : p >= 0.6 ? 'Likely to work' : p >= 0.4 ? 'Could go either way' : p >= 0.2 ? 'A long shot' : 'Almost hopeless');

/** Someone close who fits, picked with a preference for warmth. */
export function someone(c: Ctx, test: (q: Person, warmth: number, bond: string) => boolean): Person | null {
  const list = c.me.rels.map((i) => c.g.relations[i]).filter((r) => {
    const q = c.g.people[otherIn(r, c.me.id)];
    return q.alive && !q.missing && test(q, r.warmth, r.bond);
  });
  if (!list.length) return null;
  const r = list[Math.floor(rnd(c.g) * list.length)];
  return c.g.people[otherIn(r, c.me.id)];
}
export const kin = (c: Ctx, q: Person): string => kinship(c.g, c.me, q) ?? 'friend';
export const adultsAtHome = (c: Ctx): Person[] => familyOf(c.g, homeOf(c.g, c.me)).filter((q) => q.id !== c.me.id && ageOf(c.g, q) >= 18 && !q.missing);
export const he = (p: Person): string => (p.sex === 'f' ? 'she' : 'he');
export const him = (p: Person): string => (p.sex === 'f' ? 'her' : 'him');
export const his = (p: Person): string => (p.sex === 'f' ? 'her' : 'his');
export const He = (p: Person): string => (p.sex === 'f' ? 'She' : 'He');
