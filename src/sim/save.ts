import type { GameState } from './core/types';
import { ageOf, districtOf, fullName } from './core/query';
import { dateText } from './core/time';
import { SAVE_VERSION } from './world/create';

export interface SaveSummary {
  slot: string;
  title: string;
  detail: string;
  savedAt: number;
}

/** Numbers are trimmed to four decimals on the way out, which roughly halves the size of a save. */
export function serialise(g: GameState): string {
  return JSON.stringify(g, (_k, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1e4) / 1e4 : v));
}

export function deserialise(text: string): GameState {
  let g: GameState;
  try {
    g = JSON.parse(text) as GameState;
  } catch {
    throw new Error('This file is not a saved game.');
  }
  if (typeof g?.version !== 'number' || !Array.isArray(g.people) || !g.config) throw new Error('This file is not a saved game.');
  if (g.version > SAVE_VERSION) throw new Error('This save comes from a newer version of the game.');
  return g;
}

export function summarise(g: GameState, slot: string): SaveSummary {
  const pl = g.players[0];
  const p = pl ? g.people[pl.person] : null;
  return {
    slot, savedAt: Date.now(), title: p ? `${fullName(p)}, ${ageOf(g, p)}` : g.config.country,
    detail: `${p?.alive ? `${districtOf(g, p).name}, ` : p ? 'Life ended, ' : ''}${dateText(g)}`,
  };
}
