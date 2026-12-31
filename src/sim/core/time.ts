import type { GameState } from './types';

export const WEEKS_PER_YEAR = 52;

/** The school year is the calendar year: teaching, then exams, results, and a long break. */
export const TERM = { start: 2, exams: 43, results: 44, breakStart: 45 } as const;

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const weekOfYear = (week: number): number => ((week % WEEKS_PER_YEAR) + WEEKS_PER_YEAR) % WEEKS_PER_YEAR;
export const yearOf = (g: GameState, week = g.week): number => g.config.startYear + Math.floor(week / WEEKS_PER_YEAR);
export const ageAt = (bornWeek: number, week: number): number => Math.floor((week - bornWeek) / WEEKS_PER_YEAR);
export const monthName = (week: number): string => MONTHS[Math.min(11, Math.floor((weekOfYear(week) * 12) / WEEKS_PER_YEAR))];
export const dateText = (g: GameState, week = g.week): string => `${monthName(week)} ${yearOf(g, week)}`;
export const inTerm = (week: number): boolean => {
  const w = weekOfYear(week);
  return w >= TERM.start && w <= TERM.exams;
};
export type Season = 'winter' | 'spring' | 'summer' | 'autumn';
export const seasonOf = (week: number): Season => {
  const m = Math.floor((weekOfYear(week) * 12) / WEEKS_PER_YEAR);
  return m < 2 || m === 11 ? 'winter' : m < 5 ? 'spring' : m < 8 ? 'summer' : 'autumn';
};
