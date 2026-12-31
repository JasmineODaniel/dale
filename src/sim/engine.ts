import type { GameState } from './core/types';
import type { WorldConfig } from './core/config';
import { generateWorld, WARMUP } from './world/create';
import { economyTick } from './systems/economy';
import { newVentures, tradeWeek } from './systems/business';
import { labourMarket, workWeek } from './systems/employment';
import { schoolWeek } from './systems/education';
import { payInterest, serviceLoans } from './systems/finance';
import { householdWeek, movers } from './systems/household';
import { birthdays, births } from './systems/lifecycle';
import { fadeRelations } from './systems/relationships';
import { propertyMonth, worksWeek } from './systems/property';
import { crimeWeek, investigate } from './systems/crime';
import { WEEKS_PER_YEAR } from './core/time';
import { compact } from './systems/housekeeping';
import { liveWeek, timeUse } from './player/plan';
import { eventWeek } from './events/engine';
import { independentLives } from './systems/npc';

/**
 * Advance the whole country by one week. The order matters: work earns money, money meets bills,
 * and only then do people decide what to do next.
 */
export function tick(g: GameState): void {
  g.week++;
  for (const pl of g.players) pl.flows = [];
  economyTick(g);
  tradeWeek(g);
  workWeek(g);
  schoolWeek(g);
  householdWeek(g);
  serviceLoans(g);
  payInterest(g);
  labourMarket(g);
  for (const pl of g.players) liveWeek(g, pl);
  independentLives(g);
  fadeRelations(g);
  births(g);
  birthdays(g);
  investigate(g);
  crimeWeek(g);
  worksWeek(g);
  if (g.week % 4 === 0) {
    propertyMonth(g);
    movers(g);
    newVentures(g);
  }
  if (g.week % WEEKS_PER_YEAR === 0) compact(g);
  for (const pl of g.players) {
    if (pl.over) continue;
    eventWeek(g, pl);
    pl.hoursLeft = Math.max(0, timeUse(g, pl).free);
  }
}

export function createWorld(seed: string, config: Partial<WorldConfig> = {}): GameState {
  const g = generateWorld(seed, config);
  for (let i = 0; i < WARMUP; i++) tick(g);
  return g;
}
