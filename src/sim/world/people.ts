import { APTITUDES, SKILLS, TRAITS, type EduLevel, type FieldId, type GameState, type GoalKind, type Household, type Id, type Look, type Person, type Relation, type Sex, type ClassId } from '../core/types';
import { chance, gauss, pick, pickWeighted, rint, rnd } from '../core/rng';
import { clamp } from '../core/util';
import { FIRST_F, FIRST_M, LAST } from '../data/names';
import { WEEKS_PER_YEAR } from '../core/time';
import { relationOf } from '../core/query';

export interface NewPerson {
  age: number;
  sex?: Sex;
  last?: string;
  parents?: Person[];
  household: Id;
}

export function makePerson(g: GameState, o: NewPerson): Person {
  const sex = o.sex ?? (chance(g, 0.5) ? 'f' : 'm');
  const parents = o.parents ?? [];
  const inherit = (f: (p: Person) => number, sd: number): number =>
    parents.length ? parents.reduce((s, p) => s + f(p), 0) / parents.length * 0.55 + 50 * 0.45 : gauss(g, 50, sd * 0.3);
  const traits = {} as Person['traits'];
  for (const t of TRAITS) traits[t] = Math.round(clamp(gauss(g, inherit((p) => p.traits[t], 18), 18), 3, 97));
  const apt = {} as Person['apt'];
  for (const a of APTITUDES) apt[a] = Math.round(clamp(gauss(g, inherit((p) => p.apt[a], 16), 15), 8, 97));
  const skills = {} as Person['skills'];
  for (const s of SKILLS) skills[s] = 0;
  const p: Person = {
    id: g.people.length, first: pick(g, sex === 'f' ? FIRST_F : FIRST_M), last: o.last ?? parents[0]?.last ?? pick(g, LAST), sex,
    born: g.week - o.age * WEEKS_PER_YEAR - (o.age === 0 ? 0 : rint(g, 0, WEEKS_PER_YEAR - 1)),
    alive: true, died: null, cause: null, look: makeLook(g, sex, parents), traits, apt, skills, goal: 'peace',
    parents: parents.map((x) => x.id), children: [], spouse: null, exes: [], household: o.household, rels: [],
    health: { body: 85, mind: 72, fitness: clamp(gauss(g, 55, 14), 10, 95), stress: 25, conditions: [], insured: false },
    edu: { level: 0, field: 'general', lastScore: 0, leavingScore: 0, now: null, droppedOut: false, repeats: 0, records: [] },
    job: null, experience: {}, jobless: 0, retired: false, cash: 0, savings: 0, holdings: {}, credit: 50, record: 0,
    pregnant: null, missing: false, player: null, diary: [],
  };
  p.goal = chooseGoal(g, p);
  growSkills(g, p, o.age);
  p.health.body = clamp(gauss(g, o.age < 40 ? 88 : 88 - (o.age - 40) * 0.75, 6), 25, 100);
  g.people.push(p);
  for (const q of parents) q.children.push(p.id);
  return p;
}

function makeLook(g: GameState, sex: Sex, parents: Person[]): Look {
  const from = (k: 'skin' | 'hair', n: number): number => {
    if (!parents.length) return rint(g, 0, n);
    const lo = Math.min(...parents.map((p) => p.look[k]));
    const hi = Math.max(...parents.map((p) => p.look[k]));
    return rint(g, lo, hi);
  };
  return { skin: from('skin', 6), hair: from('hair', 5), style: sex === 'm' && chance(g, 0.85) ? rint(g, 0, 2) : rint(g, 0, 5), outfit: rint(g, 0, 11), height: clamp(gauss(g, sex === 'f' ? 0.96 : 1.04, 0.05), 0.85, 1.18), build: clamp(gauss(g, 1, 0.1), 0.8, 1.25), glasses: chance(g, 0.2) };
}

/** What someone wants most, given who they are. Reconsidered as life changes. */
export function chooseGoal(g: GameState, p: Person): GoalKind {
  const t = p.traits;
  const options: [GoalKind, number][] = [
    ['wealth', t.ambition - t.kindness * 0.3], ['family', t.kindness], ['career', t.ambition * 0.9], ['learning', t.openness * 0.7],
    ['home', t.discipline * 0.7], ['business', (t.nerve + t.ambition) * 0.4], ['peace', 100 - t.ambition], ['community', (t.sociability + t.kindness) * 0.4],
  ];
  return pickWeighted(g, options, (o) => Math.max(1, o[1]) ** 2)![0];
}

/** Skills a person of this age would have picked up without any special effort. */
export function growSkills(g: GameState, p: Person, age: number): void {
  const reach = clamp((age - 4) / 22, 0, 1) * 34;
  const base = { numeracy: p.apt.mind, language: p.apt.mind, technical: (p.apt.mind + p.apt.craft) / 2, craft: p.apt.craft, care: (p.traits.kindness + p.apt.charm) / 2, business: (p.apt.mind + p.apt.charm) / 2, creative: (p.traits.openness + p.apt.craft) / 2, leadership: (p.apt.charm + p.traits.ambition) / 2 };
  for (const s of SKILLS) p.skills[s] = clamp(Math.max(p.skills[s], (reach * base[s]) / 60 + gauss(g, 0, 3)), 0, 100);
}

/** Give someone the schooling and skills that go with a level of education. */
export function educate(g: GameState, p: Person, level: EduLevel, field: FieldId, score = gauss(g, 62, 10)): void {
  if (p.edu.level >= level && p.edu.field === field) return;
  p.edu.level = Math.max(p.edu.level, level) as EduLevel;
  p.edu.field = field;
  p.edu.leavingScore = p.edu.lastScore = Math.round(clamp(score, 40, 98));
  const lift = [0, 6, 16, 24, 32][level];
  p.skills.language = clamp(p.skills.language + lift * 0.6);
  p.skills.numeracy = clamp(p.skills.numeracy + lift * 0.6);
  for (const s of FIELD_SKILLS[field]) p.skills[s] = clamp(p.skills[s] + lift);
}

export const FIELD_SKILLS: Record<FieldId, (typeof SKILLS)[number][]> = {
  general: ['language', 'numeracy'], medicine: ['care', 'technical'], law: ['language', 'leadership'], engineering: ['technical', 'numeracy'],
  computing: ['technical', 'numeracy'], business: ['business', 'numeracy'], teaching: ['language', 'care'], arts: ['creative', 'language'],
  science: ['numeracy', 'technical'], trades: ['craft', 'technical'], care: ['care', 'language'], hospitality: ['craft', 'business'],
};

export function makeHousehold(g: GameState, background: string, origin: ClassId, name: string): Household {
  const h: Household = { id: g.households.length, name, members: [], head: -1, property: null, unit: 0, tenure: 'shelter', fund: 0, arrears: 0, background, origin, lifestyle: 1, ended: false, income: 0 };
  g.households.push(h);
  return h;
}

export function marry(g: GameState, a: Person, b: Person): void {
  a.spouse = b.id;
  b.spouse = a.id;
  const r = ensureRelation(g, a.id, b.id, 'friend');
  r.dating = false;
  r.romance = Math.max(r.romance, 55);
  r.warmth = Math.max(r.warmth, 50);
}

/** How well two temperaments sit together, roughly -1 to 1. */
export function chemistry(a: Person, b: Person): number {
  const near = (t: keyof Person['traits']): number => 1 - Math.abs(a.traits[t] - b.traits[t]) / 50;
  const warmth = (a.traits.kindness + b.traits.kindness - 100) / 100;
  return clamp(near('openness') * 0.3 + near('ambition') * 0.25 + near('honesty') * 0.2 + warmth * 0.5, -1, 1);
}

export function ensureRelation(g: GameState, a: Id, b: Id, bond: Relation['bond'], warmth?: number): Relation {
  const found = relationOf(g, a, b);
  if (found) return found;
  const start = warmth ?? 6 + chemistry(g.people[a], g.people[b]) * 14 + rnd(g) * 8;
  const r: Relation = { id: g.relations.length, a, b, warmth: clamp(start, -100, 100), trust: clamp(35 + start * 0.4), romance: 0, dating: false, bond, last: g.week, estranged: false };
  g.relations.push(r);
  g.people[a].rels.push(r.id);
  g.people[b].rels.push(r.id);
  return r;
}

