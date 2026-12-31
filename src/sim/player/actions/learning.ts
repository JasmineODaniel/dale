import type { FieldId, Id } from '../../core/types';
import { chance } from '../../core/rng';
import { clamp, nice } from '../../core/util';
import { ageOf, familyOf, homeOf, money } from '../../core/query';
import { TERM, weekOfYear } from '../../core/time';
import { barrier, enrol, expel, FIELD_NAMES, scholarshipOdds, type StageId } from '../../systems/education';
import { charge, funds, openLoan } from '../../systems/finance';
import { runsHome } from '../../systems/household';
import { bond, stress } from '../../events/kit';
import { ctx } from '../../events/engine';
import { done, no, NO_TIME, useHours, type Act, type Result } from './kit';

export function applySchool(a: Act, school: Id, stage: StageId, field: FieldId, how: 'pay' | 'loan'): Result {
  const { g, me } = a;
  const s = g.institutions[school];
  if (s.kind !== stage) return no('They do not teach that.');
  const wall = barrier(g, me, s, stage, field);
  if (wall) return no(wall);
  const cur = me.edu.now;
  const age = ageOf(g, me);
  const minor = age < 18;
  const h = homeOf(g, me);
  if (cur && cur.stage === stage && (stage === 'primary' || stage === 'secondary')) {
    if (cur.school === school) return no('You already go there.');
    if (minor && !s.state && s.fee * g.economy.cpi > h.income * 0.3 && cur.scholarship < 0.5) return no(`Your family cannot find ${money(g, s.fee * g.economy.cpi)} a week on what comes in.`);
    if (minor && !s.state && !chance(g, clamp(0.35 + me.edu.lastScore / 200, 0, 1))) return no('Your family talked it over, and said not this year.');
    cur.school = school;
    cur.scholarship = 0;
    cur.knowledge *= 0.95;
    return done(`You have moved to ${s.name}.`);
  }
  if (cur) return no('You are already enrolled. Leave your course first.');
  const w = weekOfYear(g.week);
  if (w > TERM.start + 8 && w < TERM.breakStart) return no('The year is too far along. Places open again in the long break.');
  if ((stage === 'university' || stage === 'vocational') && how === 'loan') {
    if (age < 18 && stage === 'university') return no('Student loans start at 18.');
    if (!g.loans.some((l) => !l.closed && l.borrower === me.id && l.kind === 'student')) openLoan(g, me, 'student', 1, 520);
  }
  enrol(g, me, s, stage, field);
  return done(`You have a place at ${s.name}${field === 'general' ? '' : ` to study ${FIELD_NAMES[field].toLowerCase()}`}.`);
}

export function leaveSchool(a: Act): Result {
  const { g, me } = a;
  if (!me.edu.now) return no('You are not enrolled anywhere.');
  if (ageOf(g, me) < 16) return no('School is compulsory until 16. You can lower your attendance, but the council will notice.');
  expel(g, me, 'You left your course.', 'has dropped out.');
  if (!runsHome(g, me)) for (const q of familyOf(g, homeOf(g, me))) if (q.id !== me.id && ageOf(g, q) >= 18) bond(ctx(g, a.pl), q.id, -10);
  stress(me, -8);
  return done('You left. You can enrol again later, but you will start the stage from the beginning.');
}

export function seekScholarship(a: Act): Result {
  const { g, me } = a;
  const e = me.edu.now;
  if (!e) return no('You need to be enrolled first.');
  if (g.institutions[e.school].fee < 5) return no('There are no fees here worth covering.');
  if (e.scholarship > 0) return no('You already hold a scholarship.');
  if ((a.pl.cooldown.scholarship ?? -99) > g.week - 40) return no('You can apply once a year.');
  if (!useHours(a, 4)) return no(NO_TIME);
  a.pl.cooldown.scholarship = g.week;
  const p = scholarshipOdds(g, me);
  if (!chance(g, p)) return done('The committee thanked you for your application.');
  e.scholarship = p > 0.7 ? 1 : p > 0.45 ? 0.75 : 0.5;
  me.health.mind = clamp(me.health.mind + 8);
  return done(`You have been awarded a scholarship covering ${e.scholarship * 100}% of your fees.`);
}

export const tutorCost = (a: Act): number => nice(75 * a.g.economy.cpi);
export function hireTutor(a: Act): Result {
  const { g, me } = a;
  const e = me.edu.now;
  if (!e) return no('There is nothing to be tutored in.');
  if (funds(g, me) < tutorCost(a)) return no('You cannot afford it.');
  if (!useHours(a, 3)) return no(NO_TIME);
  charge(g, me, tutorCost(a), 'Tutoring');
  e.knowledge = clamp(e.knowledge + 2.4 * (1 - e.knowledge / 130));
  return done('Two hours, and one thing finally makes sense.');
}
