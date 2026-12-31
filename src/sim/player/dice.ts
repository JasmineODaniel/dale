import type { ClassId, DiceRoll, GameState, Person, PlayerState } from '../core/types';
import { rint, rnd } from '../core/rng';
import { clamp } from '../core/util';
import { ageOf, classOf, districtOf, homeOf, settlementOf } from '../core/query';
import { feed } from '../core/log';
import { BACKGROUNDS, CLASS_NAMES, type Structure } from '../data/backgrounds';
import { enrol, homeSupport, chooseSchool } from '../systems/education';
import { defaultPlan } from './plan';

/** Eight dice decide a birth. Nothing here can be bought or chosen. */
export function rollDice(g: GameState): DiceRoll {
  const d = (): number => rint(g, 1, 6);
  return { age: [d(), d()], wealth: [d(), d()], structure: d(), support: d(), fortune: d(), place: d() };
}

export interface Fate {
  age: number;
  cls: ClassId;
  structures: Structure[];
  structureText: string;
  support: number;
  fortune: number;
  place: 'city' | 'town' | 'village';
}

const STRUCTURES: { list: Structure[]; text: string }[] = [
  { list: ['single'], text: 'One parent at home' },
  { list: ['relatives'], text: 'Living with relatives' },
  { list: ['two'], text: 'Two parents at home' },
  { list: ['large'], text: 'A large family' },
  { list: ['multigen'], text: 'Grandparents in the house' },
  { list: ['blended'], text: 'A blended family' },
];
export const SUPPORT_TEXT = ['', 'Little help to be had', 'Distant', 'Some support', 'Supportive', 'Close', 'Devoted'];
export const FORTUNE_TEXT = ['', 'Deep in debt', 'Behind', 'Getting by', 'A little put by', 'Comfortable for their class', 'Well ahead'];

/** Two dice make a bell curve: the middle is common and both ends are rare. */
export function classFromDice(total: number): ClassId {
  if (total <= 3) return 'struggling';
  if (total <= 5) return 'low';
  if (total <= 7) return 'average';
  if (total <= 9) return 'middle';
  return total === 10 ? 'upper' : 'wealthy';
}

export function readDice(r: DiceRoll): Fate {
  const s = STRUCTURES[r.structure - 1];
  return {
    // Seven is the commonest total, so most lives start at thirteen.
    age: r.age[0] + r.age[1] + 6,
    cls: classFromDice(r.wealth[0] + r.wealth[1]), structures: s.list, structureText: s.text, support: r.support, fortune: r.fortune,
    place: r.place <= 3 ? 'city' : r.place <= 5 ? 'town' : 'village',
  };
}

export const structureOf = (g: GameState, p: Person): Structure => BACKGROUNDS.find((b) => b.id === homeOf(g, p).background)?.structure ?? 'two';

const ORDER: ClassId[] = ['struggling', 'low', 'average', 'middle', 'upper', 'wealthy'];

/**
 * Find the child already living in the country whose circumstances are closest to what the dice
 * say. The family is not altered to fit: the player takes it as it is.
 */
export function findFamily(g: GameState, roll: DiceRoll): Person {
  const f = readDice(roll);
  let best: Person | null = null;
  let low = Infinity;
  for (const p of g.people) {
    if (!p.alive || p.player !== null || p.missing || p.job || p.children.length) continue;
    const age = ageOf(g, p);
    if (age < 8 || age > 18) continue;
    const h = homeOf(g, p);
    if (h.head === p.id || h.property === null || h.members.some((i) => g.people[i].player !== null)) continue;
    const gap = Math.abs(ORDER.indexOf(classOf(g, h)) - ORDER.indexOf(f.cls));
    const luck = clamp((Math.log10(Math.max(1, h.fund)) - 2) * 1.5, 0, 6);
    const score = gap * 7 + (f.structures.includes(structureOf(g, p)) ? 0 : 5) + Math.abs(age - f.age) * 1.3 + (settlementOf(g, p).kind === f.place ? 0 : 2.5)
      + Math.abs((homeSupport(g, p) - 30) / 10 - f.support) * 0.6 + Math.abs(luck - f.fortune) * 0.3 + rnd(g) * 0.5;
    if (score < low) [best, low] = [p, score];
  }
  if (!best) throw new Error('No family with a child could be found in this world.');
  return best;
}

/** Hand a resident over to a player. They keep their history, family, school and body. */
export function takeOver(g: GameState, name: string, p: Person, dice: DiceRoll | null, seat?: PlayerState): PlayerState {
  const id = seat?.id ?? g.players.length;
  const h = homeOf(g, p);
  p.player = id;
  const age = ageOf(g, p);
  if (h.head === p.id || p.spouse === h.head) {
    // Taking over an adult: their purse is their share of the household's money.
    const adults = h.members.filter((i) => ageOf(g, g.people[i]) >= 18).length;
    p.cash = h.fund / Math.max(1, adults);
    h.fund -= p.cash;
  } else if (p.cash <= 0) p.cash = Math.round(Math.min(age * 6, Math.max(2, h.fund * 0.004)));
  const pl: PlayerState = {
    id, name, person: p.id, lives: [...(seat?.lives ?? []), p.id], plan: defaultPlan(g, p), hoursLeft: 0, events: [], feed: seat?.feed ?? [], keep: 0, dice,
    flows: [], worth: [], cooldown: {}, over: false,
  };
  if (seat) g.players[id] = pl;
  else g.players.push(pl);
  if (age < 18) p.record = 0;
  feed(g, id, `You are ${p.first} ${p.last}, ${age}, of ${districtOf(g, p).name}, ${settlementOf(g, p).name}.`, 'big');
  return pl;
}

export interface StartFacts {
  background: string;
  story: string;
  cls: string;
  support: number;
}
export function startFacts(g: GameState, p: Person): StartFacts {
  const h = homeOf(g, p);
  const b = BACKGROUNDS.find((x) => x.id === h.background)!;
  return { background: b.name, story: b.story, cls: CLASS_NAMES[classOf(g, h)], support: Math.round(homeSupport(g, p)) };
}

export const START_AGES: [number, number] = [10, 17];
/** The one thing a player may change after the roll: how old they are when they take over. */
export function setStartAge(g: GameState, p: Person, age: number): boolean {
  const [lo, hi] = START_AGES;
  if (age < lo || age > hi) return false;
  for (const q of p.parents) if (ageOf(g, g.people[q]) - age < 16) return false;
  p.born += (ageOf(g, p) - age) * 52;
  p.edu.now = null;
  const s = age <= 11 ? 'primary' : 'secondary';
  p.edu.level = age <= 11 ? 0 : 1;
  if (age > 11 && !p.edu.lastScore) p.edu.lastScore = Math.round(clamp(42 + p.apt.mind * 0.4, 30, 95));
  const school = chooseSchool(g, p, s);
  if (school) enrol(g, p, school, s, 'general', age <= 11 ? age - 4 : age - 11);
  return true;
}
