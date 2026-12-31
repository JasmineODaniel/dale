import { createWorld, tick } from '../src/sim/engine';
import { deserialise, serialise } from '../src/sim/save';
import { ageOf } from '../src/sim/core/query';
import { takeOver } from '../src/sim/player/dice';
import { timeUse } from '../src/sim/player/plan';
import type { GameState, Person, PlayerState } from '../src/sim/core/types';

const cache = new Map<string, string>();
/** A fresh copy of a generated world. Generation runs once for each seed. */
export function world(seed = 'test'): GameState {
  if (!cache.has(seed)) cache.set(seed, serialise(createWorld(seed)));
  return deserialise(cache.get(seed)!);
}
export function run(g: GameState, weeks: number): void {
  for (let i = 0; i < weeks; i++) tick(g);
}
/** Put a player into the first resident who fits. */
export function play(g: GameState, fits: (p: Person, age: number) => boolean): { me: Person; pl: PlayerState } {
  const me = g.people.find((p) => p.alive && fits(p, ageOf(g, p)))!;
  const pl = takeOver(g, 'Tester', me, null);
  pl.hoursLeft = timeUse(g, pl).free;
  return { me, pl };
}
