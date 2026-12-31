import type { GameState } from '../core/types';
import { hashSeed, rnd } from '../core/rng';
import { makeConfig, type WorldConfig } from '../core/config';
import { familyOf, needs } from '../core/query';
import { BACKGROUNDS, CLASS_SAVINGS } from '../data/backgrounds';
import { capacityOf } from '../systems/staffing';
import { newEconomy, openMarkets } from '../systems/economy';
import { enrolAtStart } from '../systems/education';
import { incomeTax, openLoan } from '../systems/finance';
import { fairRent, isHome, valueOf } from '../systems/valuation';
import { ownerHours, unitCost } from '../systems/business';
import { buildLand } from './land';
import { assignLandlords, populate, seedRelations } from './population';
import { foundFirms, openInstitutions, settlePremises, staffEmployers } from './employers';
import { SECTORS } from '../data/sectors';

export const SAVE_VERSION = 1;
/** Weeks the country runs before anyone can be born into it, so that nothing starts artificially still. */
const WARMUP = 26;

export function emptyState(seed: string, over: Partial<WorldConfig> = {}): GameState {
  return {
    version: SAVE_VERSION, seed: hashSeed(seed), rng: hashSeed(seed), config: makeConfig(over), week: 0, settlements: [], districts: [], properties: [],
    institutions: [], people: [], relations: [], households: [], businesses: [], loans: [], markets: [], vacancies: [], cases: [], economy: newEconomy(), players: [], news: [], nextId: 1,
  };
}

export function generateWorld(seed: string, over: Partial<WorldConfig> = {}): GameState {
  const g = emptyState(seed, over);
  const land = buildLand(g);
  populate(g);
  openInstitutions(g, land.civic);
  foundFirms(g, land.flex);
  staffEmployers(g);
  enrolAtStart(g);
  assignLandlords(g);
  settlePremises(g);
  startingMoney(g);
  seedRelations(g);
  openMarkets(g, (sector, place) =>
    g.businesses.reduce((s, b) => (b.sector === sector && (place === -1 || b.settlement === place) ? s + capacityOf(g, b, ownerHours(g, b)) : s), 0));
  return g;
}

function startingMoney(g: GameState): void {
  for (const p of g.properties) p.rent = p.kind === 'land' || p.kind === 'civic' ? 0 : fairRent(g, p);
  for (const b of g.businesses) {
    if (b.state) continue;
    const wages = b.staff.reduce((s, i) => s + (g.people[i].job?.wage ?? 0), 0);
    b.cash = wages * (3 + rnd(g) * 6) + 2500;
    if (SECTORS[b.sector].stocked) b.stock = capacityOf(g, b, ownerHours(g, b)) * 1.3;
    if (b.listed) b.sharePrice = Math.max(0.5, (wages * 52 * 0.9) / b.shares);
    b.cash += b.stock * unitCost(g, b) * 0.1;
  }
  for (const h of g.households) {
    const bg = BACKGROUNDS.find((b) => b.id === h.background)!;
    for (const p of familyOf(g, h)) if (p.job) h.income += p.job.wage - incomeTax(g, p.job.wage);
    for (const p of familyOf(g, h)) if (p.retired) h.income += g.economy.pension;
    for (const b of g.businesses) if (b.manager !== null && h.members.includes(b.manager)) h.income += 480;
    h.fund = CLASS_SAVINGS[h.origin] * bg.fortune * (0.6 + rnd(g) * 0.9);
    if (h.tenure === 'own' && h.property !== null) {
      const v = valueOf(g, g.properties[h.property]);
      const share = Math.min(0.75, Math.max(0, (h.income / needs(g, h) - 150) / 900)) * (0.4 + rnd(g) * 0.8);
      const afford = h.income * 52 * 3.2;
      if (share > 0.05) openLoan(g, g.people[h.head], 'mortgage', Math.min(v * share, afford), 780, { property: h.property });
    }
    for (const i of h.members) g.people[i].credit = 35 + Math.min(45, Math.log10(1 + h.fund) * 9);
  }
  for (const p of g.properties) if (p.owner >= 0 && isHome(p) && p.tenants.length === 0) p.ask = null;
}

export { WARMUP };
