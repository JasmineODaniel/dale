import type { Enrollment, FieldId, GameState, Institution, Person } from '../core/types';
import { chance, gauss, pick, pickWeighted } from '../core/rng';
import { clamp } from '../core/util';
import { ageOf, commutable, districtOf, familyOf, homeOf, isFree, needs, relationOf, settlementOf } from '../core/query';
import { feed, tell } from '../core/log';
import { inTerm, TERM, weekOfYear } from '../core/time';
import { FIELD_SKILLS } from '../world/people';
import { charge, funds, openLoan, spend } from './finance';

export type StageId = Enrollment['stage'];
export const STAGE_YEARS: Record<StageId, number> = { primary: 7, secondary: 6, vocational: 2, university: 4 };
export const PASS_MARK = 45;
export const FIELD_NAMES: Record<FieldId, string> = {
  general: 'General studies', medicine: 'Medicine', law: 'Law', engineering: 'Engineering', computing: 'Computing', business: 'Business', teaching: 'Teaching',
  arts: 'Arts', science: 'Science', trades: 'Skilled trades', care: 'Nursing and care', hospitality: 'Hospitality',
};
export const FIELDS: Record<StageId, FieldId[]> = {
  primary: ['general'], secondary: ['general'], vocational: ['trades', 'care', 'hospitality', 'computing'],
  university: ['medicine', 'law', 'engineering', 'computing', 'business', 'teaching', 'arts', 'science'],
};
/** Marks some degrees ask for on top of the university's own bar. */
export const FIELD_BAR: Partial<Record<FieldId, number>> = { medicine: 12, law: 7, engineering: 5, computing: 4 };

/** The stage a person is ready for next, if any. */
export function nextStage(g: GameState, p: Person): StageId | null {
  const a = ageOf(g, p);
  if (p.edu.now) return null;
  if (p.edu.level === 0) return a >= 5 ? 'primary' : null;
  if (p.edu.level === 1) return 'secondary';
  return 'university';
}

export function schoolsFor(g: GameState, p: Person, stage: StageId): Institution[] {
  const town = settlementOf(g, p).id;
  const all = g.institutions.filter((i) => i.kind === stage);
  // Universities and institutes take boarders from the whole country. Schools are for people nearby.
  if (stage === 'university' || stage === 'vocational') return all;
  const near = all.filter((i) => commutable(g, town, i.settlement));
  return near.length ? near : all;
}

/** Why this person cannot enrol there, or null if they can. */
export function barrier(g: GameState, p: Person, school: Institution, stage: StageId, field: FieldId): string | null {
  const a = ageOf(g, p);
  if (stage === 'primary' && a < 5) return 'Too young to start school.';
  if (stage === 'secondary' && p.edu.level < 1) return 'Needs a primary certificate.';
  if (stage === 'vocational' && (a < 16 || p.edu.level < 1)) return 'Open from age 16 with a primary certificate.';
  if (stage === 'university' && p.edu.level < 2) return 'Needs a secondary certificate.';
  const bar = school.entry + (stage === 'university' ? FIELD_BAR[field] ?? 0 : 0);
  if (bar > 0 && !(stage === 'secondary' && p.edu.now?.stage === 'secondary' && p.edu.lastScore >= bar)) {
    const have = stage === 'university' ? p.edu.leavingScore : p.edu.lastScore;
    if (have < bar) return `Asks for ${bar} marks. ${p.player !== null ? 'You have' : 'Has'} ${Math.round(have)}.`;
  }
  return null;
}

export function enrol(g: GameState, p: Person, school: Institution, stage: StageId, field: FieldId, year = 1, scholarship = 0): void {
  p.edu.now = { school: school.id, stage, year, field, knowledge: weekOfYear(g.week) > TERM.start ? Math.min(30, weekOfYear(g.week)) * 0.8 : 0, scholarship, weeksIn: 0, weeksAttended: 0, behaviour: 70 };
  p.edu.droppedOut = false;
}

export function yearLabel(e: Enrollment): string {
  const n = { primary: 'Primary', secondary: 'Secondary', vocational: 'Diploma', university: 'Degree' }[e.stage];
  return `${n} year ${e.year}`;
}

/** Families choose what they can afford; the better school when money allows. */
export function chooseSchool(g: GameState, p: Person, stage: StageId): Institution | null {
  const h = homeOf(g, p);
  const spare = h.income / needs(g, h);
  const home = districtOf(g, p);
  const list = schoolsFor(g, p, stage).filter((s) => s.state || (s.fee < spare * 0.42 && h.fund > s.fee * 20 && barrier(g, p, s, stage, 'general') === null));
  return pickWeighted(g, list, (s) => (s.quality / 50) ** 3 * (g.properties[s.property].district === home.id ? 4 : s.settlement === home.settlement ? 1.5 : 0.3)) ?? null;
}

/** Place every school-age child at the start of the game. */
export function enrolAtStart(g: GameState): void {
  for (const p of g.people) {
    if (!p.alive || p.job) continue;
    const a = ageOf(g, p);
    if (a < 5 || a > 22) continue;
    if (a <= 11) {
      const s = chooseSchool(g, p, 'primary');
      if (s) enrol(g, p, s, 'primary', 'general', a - 4);
    } else if (a <= 17) {
      p.edu.level = 1;
      p.edu.lastScore = Math.round(clamp(gauss(g, 40 + p.apt.mind * 0.4, 8), 30, 98));
      const s = chooseSchool(g, p, 'secondary');
      if (s) enrol(g, p, s, 'secondary', 'general', a - 11);
    } else if (p.edu.level >= 2 && p.edu.leavingScore >= 60) {
      const uni = schoolsFor(g, p, 'university').filter((s) => p.edu.leavingScore >= s.entry)[0];
      const c = homeOf(g, p).origin;
      if (uni && (c === 'middle' || c === 'upper' || c === 'wealthy' || chance(g, 0.3))) {
        p.edu.level = 2;
        enrol(g, p, uni, 'university', pick(g, FIELDS.university), Math.max(1, a - 17));
      }
    }
    const e = p.edu.now;
    if (e) {
      e.knowledge = clamp(weekOfYear(g.week) * 1.3);
      if (e.year > STAGE_YEARS[e.stage]) e.year = STAGE_YEARS[e.stage];
      p.jobless = 0;
    }
  }
}

/** How much home helps: adults who care, adults who know the material, and quiet to work in. */
export function homeSupport(g: GameState, p: Person): number {
  const h = homeOf(g, p);
  let warmth = 0;
  let learned = 0;
  let adults = 0;
  for (const q of familyOf(g, h)) {
    if (q.id === p.id || ageOf(g, q) < 18) continue;
    adults++;
    warmth += relationOf(g, p.id, q.id)?.warmth ?? 0;
    learned = Math.max(learned, q.edu.level);
  }
  if (!adults) return 40;
  const crowd = Math.max(0, h.members.length - 4) * 3;
  return clamp(30 + (warmth / adults) * 0.4 + learned * 6 - crowd - Math.min(20, h.arrears * 2));
}

export interface StudyFactors {
  ability: number;
  effort: number;
  school: number;
  home: number;
  health: number;
  attendance: number;
}
/** The separate influences on learning, each 1 for an ordinary student. Shown on the education page. */
export function studyFactors(g: GameState, p: Person): StudyFactors {
  const e = p.edu.now!;
  const s = g.institutions[e.school];
  const player = p.player !== null ? g.players[p.player] : null;
  const hours = player ? player.plan.hours.study : 2 + p.traits.discipline / 11;
  const attendance = player ? player.plan.attendance / 100 : clamp(0.8 + p.traits.discipline / 400 + (p.health.body - 70) / 300, 0.4, 1);
  const care = player ? 0.7 + player.plan.effort / 200 : 0.75 + p.traits.discipline / 200;
  const demand = { primary: 0.86, secondary: 1, vocational: 1, university: 1.16 }[e.stage];
  const skill = FIELD_SKILLS[e.field].reduce((t, k) => t + p.skills[k], 0) / FIELD_SKILLS[e.field].length;
  return {
    ability: (0.62 + p.apt.mind / 145 + (e.stage === 'university' || e.stage === 'vocational' ? (skill - 38) / 260 : 0)) / demand,
    effort: (0.42 + 0.19 * Math.sqrt(hours)) * care,
    school: 0.72 + (s.quality * (s.state ? g.economy.schoolFunding : 1)) / 200,
    home: 0.84 + homeSupport(g, p) / 330,
    health: clamp(0.55 + p.health.mind / 260 + p.health.body / 400 - Math.max(0, p.health.stress - 55) / 220, 0.3, 1.1),
    attendance: 0.25 + attendance * 0.75,
  };
}

/** A normal student gains about 1.45 points a week and reaches the low sixties by the exams. */
export const weeklyGain = (f: StudyFactors): number => 1.43 * f.ability * f.effort * f.school * f.home * f.health * f.attendance;

export function schoolWeek(g: GameState): void {
  const w = weekOfYear(g.week);
  const term = inTerm(g.week);
  for (const p of g.people) {
    const e = p.edu.now;
    if (!p.alive || !e) continue;
    if (term && !p.missing) {
      const f = studyFactors(g, p);
      e.knowledge = clamp(e.knowledge + weeklyGain(f) * (1 - Math.max(0, e.knowledge - 70) / 60));
      e.weeksIn++;
      e.weeksAttended += (f.attendance - 0.25) / 0.75;
      for (const k of FIELD_SKILLS[e.field]) p.skills[k] = clamp(p.skills[k] + 0.085 * f.ability * f.effort * (1 - p.skills[k] / 105) * (e.stage === 'university' ? 1.7 : e.stage === 'vocational' ? 2 : 1));
      payFees(g, p, e);
    }
    if (p.edu.now && w === TERM.exams) p.health.stress = clamp(p.health.stress + 6);
    if (p.edu.now && w === TERM.results) sitExams(g, p, p.edu.now);
  }
  if (w === TERM.breakStart + 4) placeLeavers(g);
}

function payFees(g: GameState, p: Person, e: Enrollment): void {
  const s = g.institutions[e.school];
  const due = s.fee * g.economy.cpi * (1 - e.scholarship);
  if (due < 0.5) return;
  const minor = ageOf(g, p) < 18;
  const h = homeOf(g, p);
  if (e.stage === 'university' || e.stage === 'vocational') {
    const loan = g.loans.find((l) => !l.closed && l.borrower === p.id && l.kind === 'student');
    if (p.player !== null) {
      if (loan) loan.balance += due;
      else if (!spend(g, p, due, 'Tuition')) expel(g, p, 'You could not pay the tuition and lost your place.', 'had to leave university over money.');
    } else if (h.fund > due * 12) h.fund -= due;
    else (loan ?? openLoan(g, p, 'student', 1, 520)).balance += due;
    return;
  }
  // School fees fall on the household. A player who heads the household pays them directly.
  const payer = [h.head, g.people[h.head].spouse].map((i) => (i === null ? null : g.people[i])).find((x) => x && x.player !== null);
  if (payer && (minor || p.id !== payer.id) && h.fund < due) {
    charge(g, payer, due, 'School fees');
    if (!s.state && funds(g, payer) < -due * 8) moveToState(g, p, e);
  } else if (h.fund >= due || s.state) h.fund -= due;
  else moveToState(g, p, e);
}

function moveToState(g: GameState, p: Person, e: Enrollment): void {
  const s = schoolsFor(g, p, e.stage).filter((x) => x.state)[0];
  if (!s) return;
  e.school = s.id;
  e.scholarship = 0;
  p.health.mind = clamp(p.health.mind - 4);
  tell(g, p, `The fees stopped being paid. You have been moved to ${s.name}.`, `was moved to ${s.name} because the fees were not being paid.`, 'bad');
}

export function expel(g: GameState, p: Person, you: string, they: string): void {
  p.edu.now = null;
  p.edu.droppedOut = true;
  p.health.mind = clamp(p.health.mind - 5);
  tell(g, p, you, they, 'bad');
}

function sitExams(g: GameState, p: Person, e: Enrollment): void {
  // Somebody who joined late, or has been ill for most of the year, is not examined.
  if (e.weeksIn < 12) {
    if (p.player !== null) feed(g, p.player, 'You joined too late to sit this year’s exams. You start the year fresh after the break.');
    e.weeksIn = e.weeksAttended = 0;
    e.knowledge = 0;
    return;
  }
  const nerves = Math.max(0, p.health.stress - 55) * 0.12;
  const score = Math.round(clamp(e.knowledge + gauss(g, 0, 4.5) - nerves, 3, 100));
  p.edu.lastScore = score;
  const label = yearLabel(e);
  p.edu.records.push({ week: g.week, text: `${label}, ${g.institutions[e.school].name}`, score });
  const parents = p.parents.map((i) => relationOf(g, p.id, i)).filter((r) => r !== undefined);
  for (const r of parents) r.warmth = clamp(r.warmth + (score >= 75 ? 3 : score < PASS_MARK ? -3 : 0), -100, 100);
  e.weeksIn = e.weeksAttended = 0;
  e.knowledge = 0;
  if (score < PASS_MARK) {
    p.edu.repeats++;
    p.health.mind = clamp(p.health.mind - 6);
    if (e.stage === 'primary' && p.edu.repeats > 2) e.year++;
    else {
      tell(g, p, `Exam results: ${score}. The pass mark is ${PASS_MARK}, so you will repeat ${label.toLowerCase()}.`, `failed the year's exams with ${score} and will repeat.`, 'bad');
      if (p.player === null && ageOf(g, p) >= 16 && chance(g, 0.5)) expel(g, p, '', 'has dropped out of school.');
      return;
    }
  } else {
    p.health.mind = clamp(p.health.mind + (score >= 75 ? 5 : 2));
    e.year++;
    tell(g, p, `Exam results: ${score}. You passed ${label.toLowerCase()}.`, `passed the year with ${score}.`, score >= 75 ? 'good' : 'plain');
  }
  if (e.year > STAGE_YEARS[e.stage]) graduate(g, p, e, score);
}

function graduate(g: GameState, p: Person, e: Enrollment, score: number): void {
  p.edu.now = null;
  p.edu.repeats = 0;
  const level = { primary: 1, secondary: 2, vocational: 3, university: 4 }[e.stage] as 1 | 2 | 3 | 4;
  p.edu.level = Math.max(p.edu.level, level) as typeof p.edu.level;
  if (level >= 3) p.edu.field = e.field;
  if (level === 2) p.edu.leavingScore = score;
  const what = { primary: 'primary school', secondary: 'secondary school', vocational: `a diploma in ${FIELD_NAMES[e.field].toLowerCase()}`, university: `a degree in ${FIELD_NAMES[e.field].toLowerCase()}` }[e.stage];
  p.edu.records.push({ week: g.week, text: `Completed ${what}`, score: null });
  p.health.mind = clamp(p.health.mind + 6);
  tell(g, p, `You completed ${what}.`, `completed ${what}.`, level >= 2 ? 'big' : 'good');
}

/** In the long break, everyone who has finished a stage decides what comes next. */
function placeLeavers(g: GameState): void {
  for (const p of g.people) {
    if (!isFree(p) || p.edu.now) continue;
    const a = ageOf(g, p);
    if (a < 5 || a > 24) continue;
    if (p.edu.level === 0 && a < 14) {
      const s = chooseSchool(g, p, 'primary');
      if (s) {
        enrol(g, p, s, 'primary', 'general');
        if (p.player !== null) feed(g, p.player, `You have a place at ${s.name}.`);
      }
    } else if (p.edu.level === 1 && a < 16 && !(p.edu.droppedOut && a >= 16)) {
      const s = chooseSchool(g, p, 'secondary');
      if (s) {
        enrol(g, p, s, 'secondary', 'general');
        tell(g, p, `You have a place at ${s.name} for next year. You can choose another school before term starts.`, null);
      }
    } else if (p.player === null && !p.job && a >= 16) furtherStudy(g, p);
  }
}

function furtherStudy(g: GameState, p: Person): void {
  const h = homeOf(g, p);
  const drive = p.traits.ambition * 0.4 + p.traits.openness * 0.3 + p.apt.mind * 0.4 + (p.goal === 'learning' ? 25 : 0) + (h.income / needs(g, h) > 600 * g.economy.wageIndex ? 18 : 0);
  if (p.edu.level === 2) {
    const uni = schoolsFor(g, p, 'university').filter((s) => p.edu.leavingScore >= s.entry && (s.state || h.fund > s.fee * 100));
    const fields = FIELDS.university.filter((f) => uni.some((s) => p.edu.leavingScore >= s.entry + (FIELD_BAR[f] ?? 0)));
    if (fields.length && chance(g, clamp((drive - 40) / 60, 0, 0.92))) {
      const f = pickWeighted(g, fields, (x) => FIELD_SKILLS[x].reduce((t, k) => t + p.skills[k], 0) ** 2)!;
      const s = uni.filter((x) => p.edu.leavingScore >= x.entry + (FIELD_BAR[f] ?? 0)).sort((x, y) => y.quality - x.quality)[0];
      enrol(g, p, s, 'university', f, 1, p.edu.leavingScore > 84 ? 0.5 : 0);
      tell(g, p, '', `is going to ${s.name} to study ${FIELD_NAMES[f].toLowerCase()}.`, 'good');
      return;
    }
  }
  if (p.edu.level < 3 && chance(g, 0.34)) {
    const s = schoolsFor(g, p, 'vocational').sort((x, y) => Number(y.settlement === settlementOf(g, p).id) - Number(x.settlement === settlementOf(g, p).id))[0];
    const f = pickWeighted(g, FIELDS.vocational, (x) => FIELD_SKILLS[x].reduce((t, k) => t + p.skills[k], 0) ** 2)!;
    if (s) enrol(g, p, s, 'vocational', f);
  }
}

/** Chance that a scholarship application succeeds, from marks and need. */
export function scholarshipOdds(g: GameState, p: Person): number {
  const h = homeOf(g, p);
  const need = clamp(1 - h.income / needs(g, h) / (800 * g.economy.wageIndex), 0, 1);
  return clamp((p.edu.lastScore - 62) / 38, 0, 1) * 0.6 + (p.edu.lastScore >= 60 ? need * 0.4 : 0);
}
