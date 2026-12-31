import type { GameState, Person, PlayerState } from '../../core/types';

export interface Result {
  ok: boolean;
  text: string;
}
export const done = (text: string): Result => ({ ok: true, text });
export const no = (text: string): Result => ({ ok: false, text });

export interface Act {
  g: GameState;
  pl: PlayerState;
  me: Person;
}

/** Take hours out of the free part of the week. */
export function useHours(a: Act, n: number): boolean {
  if (a.pl.hoursLeft < n) return false;
  a.pl.hoursLeft -= n;
  return true;
}
export const NO_TIME = 'You have no free hours left this week. Leave more of your week unplanned.';
