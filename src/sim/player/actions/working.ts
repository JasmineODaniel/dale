import type { Id } from '../../core/types';
import { chance } from '../../core/rng';
import { clamp, nice } from '../../core/util';
import { ageOf, commutable, money, settlementOf } from '../../core/query';
import { ROLE, nextRung } from '../../data/roles';
import { leaveJob } from '../../systems/employment';
import { FULL_TIME, fitFor, idealTeam, marketWage, PART_TIME, rolesIn } from '../../systems/staffing';
import { trigger } from '../../events/engine';
import { done, no, NO_TIME, useHours, type Act, type Result } from './kit';

/** Oldest age at which anybody will take on a new employee. */
export const LAST_HIRE = 72;

export function applyJob(a: Act, vacancy: Id, part: boolean): Result {
  const { g, me } = a;
  const v = g.vacancies.find((x) => x.id === vacancy);
  if (!v) return no('That post has been filled.');
  const r = ROLE[v.role];
  const age = ageOf(g, me);
  if (age < 16) return no('You have to be 16 to be employed. Odd jobs are open to you from 13.');
  if (age > LAST_HIRE) return no('Employers here do not take people on after seventy-two. You can still freelance, or run something.');
  if (me.edu.now && !part) return no('You are studying. You can apply for part-time hours.');
  if (part && r.rung > 0) return no('This post is full time only.');
  if (!commutable(g, settlementOf(g, me).id, g.businesses[v.business].settlement)) return no('Too far to travel every day. You would have to move first.');
  if (a.pl.events.some((e) => (e.def === 'interview' || e.def === 'joboffer') && e.data.vacancy === v.id)) return no('They are already waiting to hear from you.');
  if ((a.pl.cooldown[`apply:${v.id}`] ?? -99) > g.week - 20) return no('You have already applied here.');
  if (!useHours(a, 3)) return no(NO_TIME);
  a.pl.cooldown[`apply:${v.id}`] = g.week;
  const fit = fitFor(g, me, r);
  if (!chance(g, clamp((fit - 0.3) * 1.7, 0.03, 0.97))) return done(`${g.businesses[v.business].name} did not invite you to interview. ${fit < 0.5 ? `They want ${need(a, r.id)}.` : 'There were a lot of applicants.'}`);
  trigger(g, a.pl, 'interview', { vacancy: v.id, firm: v.business, role: v.role, round: 0, score: 0, part: part ? 1 : 0 });
  return done(`${g.businesses[v.business].name} would like to meet you.`);
}

/** The first thing standing between somebody and a role, in words. */
export function need(a: Act, role: string): string {
  const r = ROLE[role];
  const { me } = a;
  if (me.edu.level < r.edu) return ['', 'a primary certificate', 'a secondary certificate', 'a trade diploma', 'a degree'][r.edu];
  if (r.field && r.edu >= 3 && !r.field.includes(me.edu.field)) return `a qualification in ${r.field.join(' or ')}`;
  if ((me.experience[r.track] ?? 0) < r.years) return `${r.years} years in this line of work`;
  if (me.skills[r.skill] < r.need) return `stronger ${r.skill} skills`;
  return 'nothing you do not have';
}

export function resign(a: Act): Result {
  if (!a.me.job) return no('You do not have a job.');
  const b = a.g.businesses[a.me.job.business];
  leaveJob(a.g, a.me);
  a.me.health.stress = clamp(a.me.health.stress - 8);
  return done(`You resigned from ${b.name}.`);
}

export function askRaise(a: Act): Result {
  const { g, me } = a;
  const j = me.job;
  if (!j) return no('You do not have a job.');
  if (g.week - j.lastRaise < 26) return no(`It is too soon. Your pay last changed ${g.week - j.lastRaise} weeks ago.`);
  if (!useHours(a, 1)) return no(NO_TIME);
  const fair = marketWage(g, ROLE[j.role]) * g.businesses[j.business].pay * (j.hours / FULL_TIME);
  const p = clamp(0.15 + (j.performance - 50) / 70 + (j.standing - 50) / 160 + (me.apt.charm - 50) / 250 - (j.wage / fair - 1) * 1.6, 0.03, 0.92);
  j.lastRaise = g.week;
  if (chance(g, p)) {
    const up = 0.04 + chance01(j.performance) * 0.08;
    j.wage = nice(j.wage * (1 + up));
    return done(`They agreed. You now earn ${money(g, j.wage)} a week.`);
  }
  j.standing = clamp(j.standing - 5);
  return done('They said it was a difficult year, and that they valued you very much.');
}
const chance01 = (v: number): number => clamp((v - 40) / 50, 0, 1);

export function askPromotion(a: Act): Result {
  const { g, me } = a;
  const j = me.job;
  if (!j) return no('You do not have a job.');
  const b = g.businesses[j.business];
  const up = nextRung(ROLE[j.role], rolesIn(g, b));
  if (!up) return no('There is nowhere higher to go in this workplace.');
  if (j.hours < FULL_TIME) return no('They only promote people who work full time.');
  if ((a.pl.cooldown.promotion ?? -99) > g.week - 26) return no('You asked recently. Give it half a year.');
  const fit = fitFor(g, me, up);
  if (!useHours(a, 1)) return no(NO_TIME);
  a.pl.cooldown.promotion = g.week;
  // A firm needs a reason to have another senior person: an empty post, or enough staff to lead.
  const wanted = idealTeam(g, b, Math.max(b.target, b.staff.length)).filter((r) => r.id === up.id).length;
  const have = b.staff.filter((i) => g.people[i].job?.role === up.id).length;
  const room = wanted > have ? 0.25 : up.rung < 2 ? 0 : -0.35;
  const p = clamp((fit - 0.72) * 1.8 + (j.performance - 55) / 90 + (j.standing - 50) / 140 + room, 0, 0.95);
  if (chance(g, p)) {
    const wage = nice(Math.max(j.wage * 1.06, marketWage(g, up) * b.pay));
    const { standing, performance } = j;
    j.role = up.id;
    j.wage = wage;
    j.since = j.lastRaise = g.week;
    j.standing = standing;
    j.performance = Math.min(performance, 60);
    me.health.mind = clamp(me.health.mind + 8);
    return done(`You have been promoted to ${up.title.toLowerCase()} at ${money(g, wage)} a week.`);
  }
  return done(fit < 0.72 ? `Not yet. They want ${need(a, up.id)}.` : room < 0 ? 'There is no opening above you at the moment.' : `They want to see more from you first. ${j.performance < 60 ? 'Your work has been uneven.' : 'Ask again in a few months.'}`);
}

export function impress(a: Act): Result {
  const j = a.me.job;
  if (!j) return no('You do not have a job.');
  if (!useHours(a, 3)) return no(NO_TIME);
  j.standing = clamp(j.standing + 2.4 * (0.5 + a.me.apt.charm / 100));
  return done('You had lunch with people from another department. They know your name now.');
}

export function changeHours(a: Act, full: boolean): Result {
  const { g, me } = a;
  const j = me.job;
  if (!j) return no('You do not have a job.');
  if (full && me.edu.now) return no('You cannot work full time while you are studying.');
  const hours = full ? FULL_TIME : PART_TIME;
  if (j.hours === hours) return no('Those are your hours already.');
  if (!full && ROLE[j.role].rung > 0) return no('Your post cannot be done part time.');
  j.wage = nice(marketWage(g, ROLE[j.role]) * g.businesses[j.business].pay * (full ? 1 : 0.36));
  j.hours = hours;
  return done(`You now work ${hours} hours a week for ${money(g, j.wage)}.`);
}
