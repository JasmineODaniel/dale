import { ACTIVITIES, type Activity, type GameState, type Person, type Plan, type PlayerState } from '../core/types';
import { chance, gauss, rint } from '../core/rng';
import { clamp } from '../core/util';
import { ageOf, familyOf, homeOf, otherIn } from '../core/query';
import { feed, tell } from '../core/log';
import { inTerm } from '../core/time';
import { ROLE } from '../data/roles';
import { SKILLS } from '../core/types';
import { charge, earn, funds, worthOf } from '../systems/finance';
import { catchCondition, healthStep, insurancePremium } from '../systems/health';
import { runsHome } from '../systems/household';
import { someoneNearby, warm } from '../systems/relationships';
import { ensureRelation } from '../world/people';

export const WEEK_HOURS = 168;
/** Washing, eating, travelling and everything else nobody plans for. */
const UPKEEP = 24;

export const ACTIVITY_INFO: Record<Activity, { name: string; effect: string; from: number }> = {
  study: { name: 'Study', effect: 'Better marks. Out of school, sharper skills.', from: 5 },
  exercise: { name: 'Exercise', effect: 'Fitness, less stress, fewer illnesses.', from: 5 },
  family: { name: 'Family time', effect: 'Keeps the people at home close.', from: 0 },
  friends: { name: 'Friends', effect: 'Deeper friendships and new contacts.', from: 5 },
  leisure: { name: 'Rest and leisure', effect: 'Brings stress down. Costs a little.', from: 0 },
  sidework: { name: 'Odd jobs and freelancing', effect: 'Cash now, paid by your best skill.', from: 13 },
  business: { name: 'Running your business', effect: 'You count as labour in your own firm.', from: 16 },
  chores: { name: 'Housework and care', effect: 'Eases the load at home and keeps it in repair.', from: 5 },
};

export function defaultPlan(g: GameState, p: Person): Plan {
  const kid = ageOf(g, p) < 18;
  return {
    sleep: 56, attendance: 95, effort: 60,
    hours: { study: kid ? 6 : 2, exercise: 3, family: 8, friends: 6, leisure: 10, sidework: 0, business: 0, chores: 3 },
  };
}

export interface TimeUse {
  sleep: number;
  upkeep: number;
  school: number;
  work: number;
  planned: number;
  free: number;
}
export function timeUse(g: GameState, pl: PlayerState, plan: Plan = pl.plan): TimeUse {
  const p = g.people[pl.person];
  const e = p.edu.now;
  const full = !e ? 0 : e.stage === 'university' ? 24 : e.stage === 'vocational' ? 28 : 32;
  const school = e && (inTerm(g.week) || inTerm(g.week + 1)) ? Math.round((full * plan.attendance) / 100) : 0;
  const work = p.job ? p.job.hours + (p.job.hours > 20 ? 5 : 2) : 0;
  const planned = ACTIVITIES.reduce((s, a) => s + plan.hours[a], 0);
  return { sleep: plan.sleep, upkeep: UPKEEP, school, work, planned, free: WEEK_HOURS - plan.sleep - UPKEEP - school - work - planned };
}

/** When life gets busier than the plan allows, the least protected hours go first. */
export function fitPlan(g: GameState, pl: PlayerState): void {
  const order: Activity[] = ['leisure', 'sidework', 'friends', 'chores', 'exercise', 'family', 'study', 'business'];
  let guard = 200;
  while (timeUse(g, pl).free < 0 && guard-- > 0) {
    const a = order.find((x) => pl.plan.hours[x] > (x === 'business' ? 20 : 2)) ?? order.find((x) => pl.plan.hours[x] > 0);
    if (a) pl.plan.hours[a]--;
    else if (pl.plan.sleep > 35) pl.plan.sleep--;
    else break;
  }
}

export function freelanceRate(g: GameState, p: Person): number {
  const age = ageOf(g, p);
  const best = Math.max(...SKILLS.map((s) => p.skills[s]));
  const base = age < 16 ? 4.5 : 6.5 + best * 0.24 + Math.min(12, (p.experience.freelance ?? 0) * 1.6);
  return base * g.economy.wageIndex * (0.85 + g.economy.cycle * 0.15);
}

/** One week of the life a player has planned. */
export function liveWeek(g: GameState, pl: PlayerState): void {
  const p = g.people[pl.person];
  if (!p.alive || pl.over) return;
  if (p.missing) {
    p.health.stress = clamp(p.health.stress + 3);
    healthStep(g, p, 1);
    return;
  }
  fitPlan(g, pl);
  const h = pl.plan.hours;
  const hp = p.health;
  const age = ageOf(g, p);
  const use = timeUse(g, pl);

  const load = use.school + use.work + h.study + h.sidework + h.business + h.chores * 0.5;
  hp.stress = clamp(hp.stress + Math.max(0, load - 44) * 0.13 + Math.max(0, 54 - pl.plan.sleep) * 0.42 - Math.sqrt(h.leisure) * 0.75 - Math.sqrt(h.exercise) * 0.45);
  hp.mind = clamp(hp.mind + Math.sqrt(h.leisure) * 0.16 - (h.leisure + h.friends < 4 ? 0.8 : 0) - (h.leisure > 40 ? 0.5 : 0));
  hp.body = clamp(hp.body - Math.max(0, 50 - pl.plan.sleep) * 0.16);
  const reach = clamp(26 + Math.sqrt(h.exercise) * 20 + p.apt.body * 0.12 - Math.max(0, age - 40) * 0.5, 5, 98);
  hp.fitness = clamp(hp.fitness + (reach - hp.fitness) * 0.035);
  if (h.exercise > 12 && chance(g, 0.002)) {
    catchCondition(g, p, 'fracture');
    feed(g, pl.id, 'You landed badly in training.', 'bad');
  }
  if (h.leisure && age >= 13) charge(g, p, Math.min(h.leisure * (age < 18 ? 0.35 : 1.6) * g.economy.cpi, Math.max(0, p.cash)), 'Going out');

  if (h.study && !p.edu.now) {
    const target = p.job ? ROLE[p.job.role].skill : age < 40 ? 'business' : 'creative';
    p.skills[target] = clamp(p.skills[target] + h.study * 0.016 * (0.5 + p.apt.mind / 100) * (1 - p.skills[target] / 108));
  }
  if (h.sidework && age >= 13) {
    const pay = h.sidework * freelanceRate(g, p);
    const tax = age < 18 ? 0 : pay * 0.12;
    earn(g, p, pay - tax, age < 16 ? 'Odd jobs' : 'Freelance work');
    p.experience.freelance = (p.experience.freelance ?? 0) + h.sidework / 40 / 52;
    const best = [...SKILLS].sort((a, b) => p.skills[b] - p.skills[a])[0];
    p.skills[best] = clamp(p.skills[best] + h.sidework * 0.004);
    p.jobless = 0;
  }
  companyKept(g, pl, p);
  if (h.chores) {
    const home = homeOf(g, p);
    if (!runsHome(g, p)) home.fund += h.chores * 2.5 * g.economy.cpi;
    else if (home.property !== null && home.tenure === 'own') g.properties[home.property].condition = clamp(g.properties[home.property].condition + h.chores * 0.02);
  }
  healthStep(g, p, 1);
  if (!p.alive) return;
  if (hp.insured && !payPremium(g, p)) {
    hp.insured = false;
    feed(g, pl.id, 'Your health insurance lapsed because the premium was not paid.', 'bad');
  }
  if (g.week % 4 === 0) {
    pl.worth.push({ week: g.week, value: Math.round(worthOf(g, p).total) });
    if (pl.worth.length > 1200) pl.worth.shift();
  }
}

function payPremium(g: GameState, p: Person): boolean {
  const cost = insurancePremium(g, p);
  if (funds(g, p) < cost) return false;
  charge(g, p, cost, 'Health insurance');
  return true;
}

/** Hours with family and friends, shared among whoever is there to spend them with. */
function companyKept(g: GameState, pl: PlayerState, p: Person): void {
  const h = pl.plan.hours;
  const home = familyOf(g, homeOf(g, p)).filter((q) => q.id !== p.id && q.alive);
  if (home.length) {
    const each = (h.family + h.chores * 0.45) / Math.sqrt(home.length);
    for (const q of home) {
      const r = ensureRelation(g, p.id, q.id, 'kin');
      warm(r, Math.sqrt(each) * 0.24 - 0.28 - Math.max(0, p.health.stress - 60) * 0.012 + gauss(g, 0, 0.35));
      r.last = g.week;
      if (r.romance > 0 && q.id === p.spouse) r.romance = clamp(r.romance + (each > 4 ? 0.1 : -0.3));
    }
  }
  // An hour or two of the family's time goes to those who live elsewhere.
  if (h.family >= 4) {
    const away = p.rels.map((i) => g.relations[i]).filter((r) => r.bond === 'kin' && !r.estranged && g.people[otherIn(r, p.id)].alive && g.people[otherIn(r, p.id)].household !== p.household);
    if (away.length) {
      const r = away[rint(g, 0, away.length - 1)];
      warm(r, 0.9);
      r.last = g.week;
    }
  }
  if (h.friends > 0) {
    const pals = p.rels.map((i) => g.relations[i]).filter((r) => (r.bond !== 'kin' || r.dating) && r.warmth > 0 && g.people[otherIn(r, p.id)].alive).sort((a, b) => Number(b.dating) - Number(a.dating) || b.warmth - a.warmth).slice(0, 2 + Math.floor(h.friends / 4));
    for (const r of pals) {
      warm(r, (h.friends / (pals.length + 1)) * 0.42 * (0.6 + p.apt.charm / 125));
      if (r.dating) r.romance = clamp(r.romance + 0.4);
      r.last = g.week;
    }
    if (chance(g, 0.02 + h.friends * 0.007 + p.traits.sociability / 2500)) {
      const q = someoneNearby(g, p);
      if (q) {
        ensureRelation(g, p.id, q.id, 'friend', 14);
        tell(g, p, `You got to know ${q.first} ${q.last}${q.job ? `, who works as ${ROLE[q.job.role].title.toLowerCase()}` : ''}.`, null);
      }
    }
  }
}
