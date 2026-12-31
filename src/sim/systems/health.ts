import type { Condition, GameState, Household, Person } from '../core/types';
import { chance, gauss, pick, rnd } from '../core/rng';
import { clamp } from '../core/util';
import { ageOf, districtOf, homeOf, relationOf } from '../core/query';
import { tell } from '../core/log';
import { seasonOf, WEEKS_PER_YEAR } from '../core/time';
import { CONDITION, CONDITIONS, type ConditionDef, type Treatment } from '../data/conditions';
import { ROLE } from '../data/roles';
import { charge, funds } from './finance';
import { die } from './lifecycle';

/** Yearly chance of dying of nothing in particular. Doubles about every eight years. */
export const mortality = (age: number, body: number): number => 0.0001 * Math.exp(0.093 * Math.max(0, age - 20)) * (1.75 - body / 100);

export const insurancePremium = (g: GameState, p: Person): number => {
  const age = ageOf(g, p);
  const chronic = p.health.conditions.filter((c) => CONDITION[c.def].kind === 'chronic').length;
  return Math.round((9 + Math.max(0, age - 25) * 0.55 + chronic * 9) * g.economy.cpi);
};
export const INSURED_SHARE = 0.8;

/** What a patient pays for a treatment, in the state system or privately. */
export function treatmentCost(g: GameState, p: Person, t: Treatment, isPrivate: boolean): number {
  const full = t.cost * g.economy.cpi * (isPrivate ? 1.3 : 0.4) * (ageOf(g, p) < 16 && !isPrivate ? 0.4 : 1);
  return Math.round(p.health.insured ? full * (1 - INSURED_SHARE) : full);
}

function onsetRisk(g: GameState, p: Person, d: ConditionDef, age: number): number {
  const h = p.health;
  let r = d.risk * (1 + (Math.max(0, age - 35) / 25) ** 1.6 * d.ageing) * (1.35 - h.body / 200);
  if (d.driver === 'unfit') r *= 1.9 - h.fitness / 55;
  if (d.driver === 'stress') r *= 0.25 + (h.stress / 48) ** 2;
  if (d.driver === 'winter') r *= seasonOf(g.week) === 'winter' ? 2.4 : seasonOf(g.week) === 'summer' ? 0.3 : 0.9;
  if (d.driver === 'hazard') r *= 0.7 + (p.job ? ROLE[p.job.role].hazard * 3 : age < 18 ? 0.6 : 0.2);
  if (d.driver === 'poverty') r *= 2 - districtOf(g, p).development / 60;
  if (d.kind === 'mental') r *= age < 11 ? 0 : 1.9 - h.mind / 60;
  if (age < 18 && (d.kind === 'chronic' || d.id === 'cancer' || d.id === 'stroke' || d.id === 'back') && d.id !== 'asthma') r *= 0.06;
  return Math.max(0, r);
}

export function catchCondition(g: GameState, p: Person, id: string, severity?: number): Condition {
  const d = CONDITION[id];
  const c: Condition = { def: id, since: g.week, severity: clamp(severity ?? gauss(g, d.onset, 6), 5, 95), diagnosed: false, treatment: null, weeksLeft: 0, refused: false };
  p.health.conditions.push(c);
  return c;
}

/** Move one person's health on by some weeks. Players run weekly; everyone else monthly. */
export function healthStep(g: GameState, p: Person, weeks: number): void {
  const age = ageOf(g, p);
  const h = p.health;
  const yr = weeks / WEEKS_PER_YEAR;
  if (age >= 1) {
    for (const d of CONDITIONS) {
      if (h.conditions.length > 3 || h.conditions.some((c) => c.def === d.id)) continue;
      if (rnd(g) < onsetRisk(g, p, d, age) * yr) {
        catchCondition(g, p, d.id);
        if (p.player !== null) tell(g, p, `You have ${d.symptom}.`, null, 'bad');
      }
    }
  }
  let bodyDrain = 0;
  let mindDrain = 0;
  for (const c of [...h.conditions]) {
    const d = CONDITION[c.def];
    const t = d.treatments.find((x) => x.id === c.treatment);
    bodyDrain += (d.bodyDrain * c.severity) / 60;
    mindDrain += (d.mindDrain * c.severity) / 60;
    if (t?.kind === 'managed') {
      // Long-term care holds a chronic condition down for as long as it is paid for.
      const cost = treatmentCost(g, p, t, false) * weeks;
      if (funds(g, p) >= cost || ageOf(g, p) < 18) {
        charge(g, p.player !== null && age < 18 ? guardian(g, p) : p, cost, 'Medication');
        c.severity = clamp(c.severity + (rnd(g) < t.success ? -0.5 : 0.35) * weeks, 8, 100);
      } else {
        c.treatment = null;
        tell(g, p, `You could not afford your medication for ${d.name.toLowerCase()}.`, null, 'bad');
      }
    } else if (t) {
      c.weeksLeft -= weeks;
      c.severity = clamp(c.severity - (c.severity / Math.max(2, t.weeks)) * 0.45 * weeks);
      if (c.weeksLeft <= 0) finishTreatment(g, p, c, d, t);
    } else if (c.since < g.week || weeks === 1) c.severity += d.growth * weeks * (1.25 - h.body / 400);
    if (c.severity <= 1.5) recover(g, p, c);
    else if (c.severity >= 100 && p.alive) crisis(g, p, c, d);
    if (!p.alive) return;
  }
  const bodyBase = 97 - Math.max(0, age - 32) * 0.62 + (h.fitness - 50) * 0.16;
  const k = 1 - 0.93 ** weeks;
  h.body = clamp(h.body + (bodyBase - h.body) * k * 0.8 - bodyDrain * weeks * 0.42);
  h.mind = clamp(h.mind + (mindBase(g, p, age) - h.mind) * k - mindDrain * weeks * 0.4);
  h.stress = clamp(h.stress + (22 + (homeOf(g, p).arrears > 0 ? 24 : 0) - h.stress) * (1 - 0.95 ** weeks));
  if (p.player === null) h.fitness = clamp(h.fitness + (28 + p.traits.discipline * 0.32 + p.apt.body * 0.2 - Math.max(0, age - 45) * 0.5 - h.fitness) * 0.03 * weeks);
  if (chance(g, mortality(age, h.body) * yr) || h.body <= 0.5) die(g, p, age > 74 ? 'old age' : pick(g, ['a sudden heart attack', 'an accident', 'a short illness']));
}

export const guardian = (g: GameState, p: Person): Person => {
  const h = homeOf(g, p);
  return g.people[h.head];
};

/** Where a person's mood settles: people, money, purpose and rest. */
export function mindBase(g: GameState, p: Person, age: number): number {
  const close: number[] = [];
  let grief = 0;
  for (const id of p.rels) {
    const r = g.relations[id];
    const o = g.people[r.a === p.id ? r.b : r.a];
    if (o.alive) close.push(r.warmth + (o.id === p.spouse ? 10 : 0));
    else if (r.warmth > 45 && o.died !== null && g.week - o.died < 60) grief += (r.warmth - 40) * 0.28 * (1 - (g.week - o.died) / 60);
    if (o.missing && r.warmth > 40) grief += 18;
  }
  close.sort((a, b) => b - a);
  const love = close.slice(0, 4).reduce((s, x) => s + x, 0) / 4;
  const house = homeOf(g, p);
  const comfort = clamp((house.lifestyle - 1) * 12, -8, 9) - Math.min(16, house.arrears * 2.5) + (house.tenure === 'shelter' ? -14 : 0);
  const purpose = age < 18 ? 3 : p.job ? (p.job.performance - 45) * 0.1 + 2 : p.edu.now || p.retired ? 2 : g.businesses.some((b) => b.closed === null && b.manager === p.id) ? 4 : -9;
  return clamp(47 + love * 0.24 + comfort + purpose + (p.health.fitness - 50) * 0.1 - Math.max(0, p.health.stress - 25) * 0.42 - grief - (districtOf(g, p).safety < 35 ? 3 : 0), 4, 98);
}

function recover(g: GameState, p: Person, c: Condition): void {
  p.health.conditions = p.health.conditions.filter((x) => x !== c);
  if (p.player !== null || CONDITION[c.def].growth > 0) tell(g, p, `You have recovered from ${CONDITION[c.def].name.toLowerCase()}.`, p.player === null && CONDITION[c.def].onset > 40 ? `has recovered from ${CONDITION[c.def].name.toLowerCase()}.` : null, 'good');
}

/** The odds a treatment will work on this person today. Shown before the player decides. */
export function treatmentOdds(g: GameState, p: Person, c: Condition, t: Treatment, isPrivate: boolean): number {
  const age = ageOf(g, p);
  return clamp(t.success - (c.severity - 35) * 0.004 - Math.max(0, age - 55) * 0.004 + (p.health.body - 70) * 0.002 + (isPrivate ? 0.04 : 0), 0.05, 0.98);
}

export function beginTreatment(g: GameState, p: Person, c: Condition, t: Treatment, payer: Person, isPrivate: boolean): void {
  const cost = treatmentCost(g, p, t, isPrivate);
  const short = !isPrivate && funds(g, payer) < cost;
  // The state system turns nobody away. People who cannot pay give what they have and wait longer.
  charge(g, payer, short ? Math.max(0, funds(g, payer)) * 0.5 : cost, 'Medical bills');
  c.diagnosed = true;
  c.refused = false;
  c.treatment = t.id;
  c.weeksLeft = t.weeks + (isPrivate || t.weeks < 4 ? 0 : 2) + (short ? 3 : 0);
  if (t.kind === 'surgery' && chance(g, t.complication * (1.6 - p.health.body / 100))) {
    p.health.body = clamp(p.health.body - 16);
    c.weeksLeft += 5;
    tell(g, p, 'There were complications in surgery. Recovery will take longer.', 'had complications in surgery.', 'bad');
    if (p.health.body < 8 || chance(g, 0.05 + (100 - p.health.body) / 900)) die(g, p, 'complications in surgery');
  }
}

function finishTreatment(g: GameState, p: Person, c: Condition, d: ConditionDef, t: Treatment): void {
  c.treatment = null;
  if (rnd(g) < treatmentOdds(g, p, { ...c, severity: Math.max(30, c.severity) }, t, false)) {
    c.severity = 0;
    if (d.id === 'stroke' || d.id === 'head') p.health.body = clamp(p.health.body - 6);
  } else {
    c.severity = clamp(Math.max(c.severity, d.onset) + 6, 0, 88);
    tell(g, p, `${t.name} did not clear your ${d.name.toLowerCase()}. You need to decide what to do next.`, `is still ill. The treatment for ${d.name.toLowerCase()} did not work.`, 'bad');
  }
}

/** Left too long, a condition becomes an emergency. Hospital, a large bill, and no promises. */
function crisis(g: GameState, p: Person, c: Condition, d: ConditionDef): void {
  const age = ageOf(g, p);
  if (d.kind === 'mental') {
    c.severity = 62;
    p.health.mind = clamp(p.health.mind - 12);
    p.health.stress = clamp(p.health.stress + 10);
    if (p.job && chance(g, 0.4)) p.job.performance = clamp(p.job.performance - 18);
    tell(g, p, 'You reached the point where you could not get up. A doctor signed you off for two weeks.', 'has been signed off, unwell.', 'bad');
    return;
  }
  const survive = clamp(0.86 - Math.max(0, age - 45) * 0.008 - (d.id === 'cancer' ? 0.5 : d.id === 'stroke' || d.id === 'heart' ? 0.24 : 0) + (p.health.body - 50) * 0.003, 0.05, 0.95);
  const payer = age < 18 ? guardian(g, p) : p;
  charge(g, payer, (p.health.insured ? 0.2 : 1) * 2600 * g.economy.cpi, 'Emergency care');
  if (!chance(g, survive)) {
    die(g, p, d.name.toLowerCase());
    return;
  }
  c.severity = 58;
  c.diagnosed = true;
  // Once somebody is on the ward, the hospital starts the treatment they had been putting off.
  const t = d.treatments.find((x) => x.hospital) ?? d.treatments[0];
  c.treatment = t.id;
  c.weeksLeft = t.weeks + 1;
  p.health.body = clamp(p.health.body - 14);
  tell(g, p, `You collapsed and were taken to hospital with ${d.name.toLowerCase()}. It was close.`, `was rushed to hospital with ${d.name.toLowerCase()}.`, 'bad');
}

/** People who are not players weigh the cost against how bad it is and how they feel about doctors. */
export function decideTreatment(g: GameState, p: Person, h: Household): void {
  for (const c of p.health.conditions) {
    if (c.treatment) continue;
    const d = CONDITION[c.def];
    if (d.growth < 0 && c.severity < 45) continue;
    if (d.growth < 10 && !chance(g, 0.25 + c.severity / 130 + p.traits.discipline / 500)) continue;
    c.diagnosed = true;
    const isPrivate = h.fund > 60000;
    const options = d.treatments.filter((t) => t.cost === 0 || treatmentCost(g, p, t, isPrivate) < h.fund * 0.7 + (d.growth > 10 ? 2500 : 400) * g.economy.cpi);
    const best = options.sort((a, b) => b.success - a.success)[0];
    if (best) beginTreatment(g, p, c, best, p, isPrivate);
    if (!p.alive) return;
  }
}

/** A plain summary of what is weighing on somebody's mood. */
export function moodNotes(g: GameState, p: Person): { text: string; good: boolean }[] {
  const out: { text: string; good: boolean }[] = [];
  const h = homeOf(g, p);
  if (h.arrears > 0) out.push({ text: 'Bills are overdue at home', good: false });
  if (p.health.stress > 60) out.push({ text: 'Running on stress', good: false });
  if (p.health.fitness > 65) out.push({ text: 'Physically fit', good: true });
  if (p.health.fitness < 30) out.push({ text: 'Out of shape', good: false });
  const warm = p.rels.filter((i) => g.relations[i].warmth > 45 && g.people[g.relations[i].a === p.id ? g.relations[i].b : g.relations[i].a].alive).length;
  if (warm >= 4) out.push({ text: 'Surrounded by people who care', good: true });
  if (warm <= 1) out.push({ text: 'Lonely', good: false });
  if (p.spouse !== null && (relationOf(g, p.id, p.spouse)?.warmth ?? 0) < 15) out.push({ text: 'Trouble in the marriage', good: false });
  if (ageOf(g, p) >= 18 && !p.job && !p.edu.now && !p.retired && !g.businesses.some((b) => b.closed === null && b.manager === p.id)) out.push({ text: 'No work', good: false });
  if (p.job && p.job.performance > 70) out.push({ text: 'Doing well at work', good: true });
  if (p.health.conditions.length) out.push({ text: 'Unwell', good: false });
  return out;
}
