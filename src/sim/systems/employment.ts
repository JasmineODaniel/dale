import type { Business, GameState, Id, Person, Vacancy } from '../core/types';
import { chance, gauss, pickWeighted, rnd } from '../core/rng';
import { clamp, nice, removeFrom } from '../core/util';
import { ageOf, commutable, isFree, relationOf, RETIRE_AGE, settlementOf } from '../core/query';
import { tell } from '../core/log';
import { ROLE, type RoleDef } from '../data/roles';
import { ensureRelation } from '../world/people';
import { earn, incomeTax } from './finance';
import { FULL_TIME, fitFor, marketWage, missingRole } from './staffing';

export const netWage = (g: GameState, p: Person): number => (p.job ? p.job.wage - incomeTax(g, p.job.wage) : 0);

/** Can this person take a job at all right now? */
export function employable(g: GameState, p: Person): boolean {
  const a = ageOf(g, p);
  return isFree(p) && a >= 16 && a < 75;
}

export function hire(g: GameState, p: Person, b: Business, role: RoleDef, wage: number, hours = FULL_TIME): void {
  if (p.job) leaveJob(g, p);
  p.job = { business: b.id, role: role.id, wage, hours, since: g.week, performance: 50, standing: clamp(46 + p.apt.charm * 0.12), lastRaise: g.week };
  p.jobless = 0;
  p.retired = false;
  b.staff.push(p.id);
  if (b.target < b.staff.length) b.target = b.staff.length;
  const v = g.vacancies.findIndex((x) => x.business === b.id && x.role === role.id);
  if (v >= 0) g.vacancies.splice(v, 1);
  tell(g, p, `You started work as ${article(role.title)} at ${b.name}.`, `started work as ${article(role.title)} at ${b.name}.`, 'good');
  for (const id of b.staff.slice(-5)) if (id !== p.id) ensureRelation(g, p.id, id, 'colleague');
}
export const article = (s: string): string => `${/^[aeiou]/i.test(s) ? 'an' : 'a'} ${s.toLowerCase()}`;

export function leaveJob(g: GameState, p: Person): void {
  if (!p.job) return;
  removeFrom(g.businesses[p.job.business].staff, p.id);
  p.job = null;
  p.jobless = 0;
}

export function layOff(g: GameState, p: Person, why: string): void {
  if (!p.job) return;
  const { wage, since } = p.job;
  const b = g.businesses[p.job.business];
  leaveJob(g, p);
  const years = (g.week - since) / 52;
  const pay = why.includes('under') ? 0 : wage * Math.min(12, 1 + years * 1.5);
  if (pay > 0) {
    if (b.state) g.economy.treasury -= pay;
    else b.cash -= pay;
    earn(g, p, pay, 'Redundancy pay', false);
  }
  p.health.stress = clamp(p.health.stress + 16);
  p.health.mind = clamp(p.health.mind - 6);
  tell(g, p, `You lost your job. ${why}.`, `lost ${p.sex === 'f' ? 'her' : 'his'} job. ${why}.`, 'bad');
}

/** Wages, performance, growth on the job, raises, and the sack. Runs weekly for everyone employed. */
export function workWeek(g: GameState): void {
  for (const p of g.people) {
    if (!p.alive) continue;
    if (!p.job) {
      if (ageOf(g, p) >= 18 && !p.edu.now && !p.retired) p.jobless++;
      continue;
    }
    const b = g.businesses[p.job.business];
    if (p.missing) continue;
    const r = ROLE[p.job.role];
    const tax = incomeTax(g, p.job.wage);
    g.economy.treasury += tax;
    earn(g, p, p.job.wage - tax, 'Wages');
    const j = p.job;
    const effort = p.player !== null ? g.players[p.player].plan.effort : 34 + p.traits.discipline * 0.5;
    const ill = p.health.conditions.reduce((s, c) => s + c.severity, 0);
    const aim = 17 + effort * 0.42 + clamp((p.skills[r.skill] - r.need) * 0.6, -20, 24) + (p.health.mind - 60) * 0.18 + (p.health.body - 70) * 0.1 - Math.max(0, p.health.stress - 60) * 0.25 - ill * 0.12;
    j.performance = clamp(j.performance + (aim - j.performance) * 0.06 + gauss(g, 0, 0.7));
    j.standing = clamp(j.standing + (28 + p.apt.charm * 0.22 + p.traits.kindness * 0.12 + j.performance * 0.22 - j.standing) * 0.02);
    p.skills[r.skill] = clamp(p.skills[r.skill] + 0.055 * (0.5 + effort / 100) * (1 - p.skills[r.skill] / 108));
    if (r.rung > 0) p.skills.leadership = clamp(p.skills.leadership + 0.03 * (1 - p.skills.leadership / 105));
    p.experience[r.track] = (p.experience[r.track] ?? 0) + j.hours / FULL_TIME / 52;
    p.health.stress = clamp(p.health.stress + (r.stress - 3.6) * 0.12 + (effort - 60) * 0.012);
    if (g.week - j.lastRaise >= 52) {
      const fair = marketWage(g, r) * b.pay * (j.hours / FULL_TIME) * (0.94 + j.performance / 900 + Math.min(0.2, ((g.week - j.since) / 52) * 0.015));
      if (fair > j.wage) j.wage = nice(fair);
      j.lastRaise = g.week;
    }
    if (j.performance < 24 && g.week - j.since > 12 && chance(g, 0.08)) {
      const name = b.name;
      leaveJob(g, p);
      p.health.mind = clamp(p.health.mind - 8);
      tell(g, p, `You were dismissed from ${name} for poor work.`, `was dismissed from ${name}.`, 'bad');
    }
    if (p.player === null && ageOf(g, p) >= RETIRE_AGE && chance(g, 0.02)) {
      leaveJob(g, p);
      p.retired = true;
      tell(g, p, '', 'has retired.', 'plain');
    }
  }
}

/** Employers advertise gaps, let people go when overstaffed, and fill posts from who applies. */
export function labourMarket(g: GameState): void {
  for (const b of g.businesses) {
    if (b.closed !== null) continue;
    if ((g.week + b.id) % 3 === 0 && b.staff.length > b.target && !(b.manager !== null && g.people[b.manager].player !== null)) {
      const weakest = b.staff.map((i) => g.people[i]).sort((x, y) => score(x) - score(y))[0];
      if (weakest?.job && g.week - weakest.job.since > 8) layOff(g, weakest, `${b.name} is cutting costs`);
    }
    const open = g.vacancies.reduce((n, v) => n + (v.business === b.id ? 1 : 0), 0);
    if (b.staff.length + open < b.target && open < 3) {
      const r = missingRole(g, b);
      if (r) g.vacancies.push({ id: g.nextId++, business: b.id, role: r.id, wage: nice(marketWage(g, r) * b.pay), posted: g.week });
    }
  }
  g.vacancies = g.vacancies.filter((v) => {
    const b = g.businesses[v.business];
    return b.closed === null && b.staff.length < b.target && g.week - v.posted < 40;
  });
  const due = g.vacancies.filter((v) => g.week - v.posted >= 3 && chance(g, 0.4));
  if (!due.length) return;
  const seekers = jobSeekers(g);
  for (const v of due) fill(g, v, seekers);
}

interface Seeker {
  p: Person;
  town: Id;
}
/** Everyone who might apply for something this week, worked out once and shared by all vacancies. */
function jobSeekers(g: GameState): Seeker[] {
  const bosses = new Set<Id | null>();
  for (const b of g.businesses) if (b.closed === null) bosses.add(b.manager);
  const out: Seeker[] = [];
  for (const p of g.people) {
    if (!p.alive || p.player !== null || p.retired || p.edu.now || bosses.has(p.id) || !employable(g, p)) continue;
    // Few people in steady work are looking at any one time.
    if (p.job && rnd(g) > 0.1 + p.traits.ambition / 400) continue;
    out.push({ p, town: settlementOf(g, p).id });
  }
  return out;
}
const score = (p: Person): number => (p.job ? p.job.performance + p.job.standing * 0.7 + (p.job.since < 0 ? 5 : 0) : 0);

/** How a hiring manager would rate somebody for a post, contacts included. */
export function appeal(g: GameState, p: Person, v: Vacancy): number {
  const r = ROLE[v.role];
  const b = g.businesses[v.business];
  let contact = 0;
  for (const id of b.staff) {
    const rel = relationOf(g, p.id, id);
    if (rel && rel.warmth > 25) contact = Math.max(contact, rel.warmth / 400);
  }
  if (b.manager !== null) {
    const rel = relationOf(g, p.id, b.manager);
    if (rel && rel.warmth > 20) contact = Math.max(contact, rel.warmth / 260);
  }
  const inside = p.job?.business === b.id ? 0.12 + (p.job.performance - 50) / 250 : 0;
  return fitFor(g, p, r) + contact + inside - Math.min(0.15, p.jobless / 700);
}

function fill(g: GameState, v: Vacancy, seekers: Seeker[]): void {
  const b = g.businesses[v.business];
  const r = ROLE[v.role];
  let best: Person | null = null;
  let top = r.rung === 0 && r.edu < 3 ? 0.5 : 0.62;
  const near = g.settlements.map((t) => commutable(g, t.id, b.settlement));
  for (const { p, town } of seekers) {
    if (!near[town] || !p.alive) continue;
    // People in work move only for a real improvement.
    if (p.job && v.wage < p.job.wage * 1.12) continue;
    if (fitFor(g, p, r) + 0.4 < top) continue;
    const s = appeal(g, p, v) + gauss(g, 0, 0.06);
    if (s > top) [best, top] = [p, s];
  }
  if (best) hire(g, best, b, r, v.wage);
  else if (g.week - v.posted > 12) {
    // Nobody suitable: offer more, or in the end train somebody up.
    v.wage = nice(v.wage * 1.03);
    if (g.week - v.posted > 24) {
      const any = pickWeighted(g, seekers, (x) => (!x.p.job && near[x.town] ? fitFor(g, x.p, r) ** 2 : 0))?.p;
      if (any && fitFor(g, any, r) > 0.35) hire(g, any, b, r, nice(v.wage * 0.9));
    }
  }
}
