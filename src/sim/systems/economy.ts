import { type Economy, type GameState, type Market, type SectorId } from '../core/types';
import { chance, gauss, pick, rnd } from '../core/rng';
import { clamp } from '../core/util';
import { ageOf, districtOfHousehold, RETIRE_AGE } from '../core/query';
import { news } from '../core/log';
import { PARTIES } from '../data/names';
import { PRIVATE_SECTORS, SECTORS } from '../data/sectors';
import { WEEKS_PER_YEAR, weekOfYear } from '../core/time';
import { INSTITUTION_STAFF, TIERS } from '../data/geography';

export function newEconomy(): Economy {
  return {
    cycle: 0.1, inflation: 2.4, cpi: 1, wageIndex: 1, baseRate: 3.5, confidence: 55, unemployment: 6, propertyIndex: 1,
    minWage: 270, pension: 250, welfare: 135, taxFree: 190, taxRate: 0.19, topRate: 0.36, schoolFunding: 1, treasury: 4_000_000,
    government: { ...PARTIES[2], since: 0 }, appetite: 1, incomeBase: 1, incomeNow: 1, bondYield: 4, history: [],
  };
}

export const marketFor = (g: GameState, sector: SectorId, settlement: number): Market =>
  g.markets.find((m) => m.sector === sector && m.settlement === (SECTORS[sector].local ? settlement : -1))!;

/** Weekly income of everyone who shops in a market, after inflation. */
function realIncome(g: GameState): number[] {
  const by = g.settlements.map(() => 0);
  for (const h of g.households) if (!h.ended) by[g.districts[districtOfHousehold(g, h).id].settlement] += h.income;
  return by.map((x) => x / g.economy.cpi);
}

/** Set demand so that the firms that exist at the start are busy but not full. */
export function openMarkets(g: GameState, capacity: (sector: SectorId, settlement: number) => number): void {
  const income = realIncome(g);
  const total = income.reduce((a, b) => a + b, 0);
  g.economy.incomeBase = g.economy.incomeNow = total;
  for (const sector of PRIVATE_SECTORS) {
    const places = SECTORS[sector].local ? g.settlements.map((s) => s.id) : [-1];
    const all = places.reduce((s, x) => s + capacity(sector, x), 0);
    for (const place of places) {
      const supply = capacity(sector, place);
      const share = place === -1 ? 1 : income[place] / total;
      // Local demand follows where the money lives, blended with where firms already are.
      const demand = (supply * 0.65 + all * share * 0.35) * 0.96;
      g.markets.push({ sector, settlement: place, open: place === -1 ? total : income[place], base: demand / (place === -1 ? total : income[place]), demand, supply, price: 1, trend: 1 });
    }
  }
}

export function economyTick(g: GameState): void {
  const e = g.economy;
  // The cycle: momentum, a pull back to trend, and shocks. Tight money cools it down.
  e.cycle = clamp(e.cycle * 0.988 + gauss(g, 0, 0.022) - (e.baseRate - 4) * 0.0011 + (e.confidence - 50) * 0.00012, -1, 1);
  if (chance(g, 0.0014)) {
    e.cycle = clamp(e.cycle - 0.45, -1, 1);
    news(g, pick(g, ['Markets fall sharply after a run on two lenders.', 'A global slump reaches our ports. Export orders are being cancelled.', 'Credit dries up overnight. Economists use the word recession.']), 'bad');
  } else if (chance(g, 0.0012)) {
    e.cycle = clamp(e.cycle + 0.35, -1, 1);
    news(g, pick(g, ['A trade deal opens new export markets.', 'Investment pours in after record harvests and strong exports.']), 'good');
  }
  if (chance(g, 0.0018)) {
    e.inflation += 3 + rnd(g) * 3;
    news(g, 'Fuel and grain prices jump. Expect it at the till within weeks.', 'bad');
  }
  // When firms everywhere are short of capacity, that shows up as inflation.
  const tight = g.markets.reduce((s, m) => s + m.price, 0) / Math.max(1, g.markets.length) - 1;
  const target = 2.3 + e.cycle * 2.2 + tight * 7;
  e.inflation = clamp(e.inflation + (target - e.inflation) * 0.02 + gauss(g, 0, 0.05), -2, 18);
  e.cpi *= 1 + e.inflation / 100 / WEEKS_PER_YEAR;
  e.wageIndex *= 1 + (e.inflation * 0.85 + 0.7 + e.cycle * 0.6) / 100 / WEEKS_PER_YEAR;
  if (g.week % 6 === 0) {
    const want = clamp(2 + e.inflation * 1.05 + e.cycle * 1.2 - 1, 0.25, 19);
    const before = e.baseRate;
    e.baseRate = clamp(Math.round((e.baseRate + clamp(want - e.baseRate, -0.5, 0.5)) * 4) / 4, 0.25, 20);
    if (Math.abs(e.baseRate - before) >= 0.5) news(g, `The central bank ${e.baseRate > before ? 'raises' : 'cuts'} its rate to ${e.baseRate}%.`, e.baseRate > before ? 'bad' : 'good');
  }
  e.bondYield = Math.max(0.5, e.baseRate + 0.6);
  e.propertyIndex *= 1 + (e.inflation * 0.85 + 0.8 + e.cycle * 5 - (e.baseRate - 3.8) * 0.9 - (e.propertyIndex / e.wageIndex - 1) * 14) / 100 / WEEKS_PER_YEAR;
  e.confidence = clamp(e.confidence + (52 + e.cycle * 34 - (e.unemployment - 7) * 1.6 - Math.max(0, e.inflation - 4) * 2 - e.confidence) * 0.05);
  if (g.week % 4 === 0) monthly(g);
  if (weekOfYear(g.week) === 20 && Math.floor(g.week / WEEKS_PER_YEAR) % 4 === 2) election(g);
}

function monthly(g: GameState): void {
  const e = g.economy;
  let labour = 0;
  let idle = 0;
  for (const p of g.people) {
    if (!p.alive || p.edu.now || p.retired) continue;
    const a = ageOf(g, p);
    if (a < 18 || a >= RETIRE_AGE) continue;
    labour++;
    if (!p.job && !g.businesses.some((b) => b.closed === null && b.manager === p.id)) idle++;
  }
  e.unemployment = (idle / Math.max(1, labour)) * 100;
  // Idle workers draw in investment and cheap money; a shortage of them does the reverse. Slowly.
  e.appetite = clamp(e.appetite * (1 + clamp((e.unemployment - 6.5) * 0.0009 + Math.max(0, e.unemployment - 8.5) * 0.004 + (4 - e.baseRate) * 0.0006, -0.02, 0.035)), 0.4, 6);
  publicPosts(g);
  const income = realIncome(g);
  e.incomeNow = income.reduce((a, b) => a + b, 0);
  for (const m of g.markets) {
    const s = SECTORS[m.sector];
    m.trend = clamp(m.trend * (1 + gauss(g, 0, 0.006)) + (1 - m.trend) * 0.01, 0.65, 1.5);
    // Richer people spend a smaller part of what they earn, so demand rises more slowly than income.
    const start = m.settlement === -1 ? e.incomeBase : m.open;
    const pull = start * ((m.settlement === -1 ? e.incomeNow : income[m.settlement]) / start) ** (m.settlement === -1 ? 0.45 : 0.6) * e.appetite;
    m.demand = m.base * pull * m.trend * (1 + e.cycle * 0.16 * s.cyclical) * (0.9 + e.confidence / 550) * m.price ** -s.elasticity;
    const gap = m.demand / Math.max(1, m.supply) - 0.89;
    m.price = clamp(m.price * (1 + clamp(gap * 0.05, -0.02, 0.025) + (1 - m.price) * 0.012), 0.78, 1.28);
  }
  neighbourhoods(g);
  e.history.push({ week: g.week, inflation: e.inflation, unemployment: e.unemployment, baseRate: e.baseRate, property: e.propertyIndex, cycle: e.cycle });
  if (e.history.length > 400) e.history.shift();
}

/** Schools, hospitals and councils grow with the population they serve, budget allowing. */
function publicPosts(g: GameState): void {
  const people = g.people.reduce((n, p) => n + (p.alive ? 1 : 0), 0);
  const scale = (people / g.config.population) * (0.75 + g.economy.schoolFunding * 0.25);
  for (const i of g.institutions) g.businesses[i.business].target = Math.max(1, Math.round(INSTITUTION_STAFF[i.kind] * scale));
}

/** Streets improve or decline with what residents earn, what is open, and what stands empty. */
function neighbourhoods(g: GameState): void {
  const e = g.economy;
  const crime = g.districts.map(() => 0);
  for (const c of g.cases) if (g.week - c.opened < 52) crime[g.properties[g.households[g.people[c.victim].household].property ?? 0].district]++;
  for (const d of g.districts) {
    let income = 0;
    let homes = 0;
    let open = 0;
    let shut = 0;
    let repair = 0;
    for (const i of d.properties) {
      const p = g.properties[i];
      repair += p.condition;
      for (const h of p.tenants) {
        income += g.households[h].income;
        homes++;
      }
      if (p.kind === 'shop' || p.kind === 'office') p.business !== null ? open++ : shut++;
    }
    const base = TIERS[d.tier].development;
    const wealth = homes ? clamp(((income / homes / e.wageIndex - 380) / 1500) * 60 + 30, 10, 95) : base;
    const aim = base * 0.5 + wealth * 0.25 + (repair / d.properties.length) * 0.2 + (open - shut) * 0.8 + (e.government.stance === 'welfare' && d.tier === 'low' ? 5 : 0);
    d.development = clamp(d.development + (aim - d.development) * 0.012, 8, 99);
    d.safety = clamp(d.safety + (TIERS[d.tier].safety * 0.6 + d.development * 0.35 - (e.unemployment - 7) * 0.8 - crime[d.id] * 1.2 + 2 - d.safety) * 0.02, 8, 99);
    const seed = TIERS[d.tier].price;
    const kind = g.settlements[d.settlement].kind;
    const pull = seed * (kind === 'city' ? 1.08 : kind === 'town' ? 0.92 : 0.85) * (1 + (d.development - base) / 90 + (d.safety - TIERS[d.tier].safety) / 260);
    d.priceIndex += (pull - d.priceIndex) * 0.03;
  }
}

function election(g: GameState): void {
  const e = g.economy;
  const poor = e.unemployment > 9 || e.inflation > 6;
  const next = pick(g, poor ? PARTIES.filter((p) => p.party !== e.government.party) : [...PARTIES, PARTIES.find((p) => p.party === e.government.party) ?? PARTIES[0]]);
  const changed = next.party !== e.government.party;
  if (changed) e.government = { ...next, since: g.week };
  if (next.stance === 'welfare') Object.assign(e, { welfare: 165, pension: 275, taxRate: 0.215, topRate: 0.42, schoolFunding: 1.1 });
  if (next.stance === 'market') Object.assign(e, { welfare: 110, pension: 235, taxRate: 0.165, topRate: 0.3, schoolFunding: 0.92 });
  if (next.stance === 'centre') Object.assign(e, { welfare: 135, pension: 250, taxRate: 0.19, topRate: 0.36, schoolFunding: 1 });
  news(g, `${next.party} ${changed ? 'wins the election' : 'is returned to office'}. ${next.stance === 'welfare' ? 'Benefits and school budgets go up, and so do taxes.' : next.stance === 'market' ? 'Taxes come down, and so do benefits.' : 'Tax and spending stay close to the middle.'}`, 'big');
}

export const mood = (e: Economy): string => (e.cycle > 0.45 ? 'Boom' : e.cycle > 0.12 ? 'Growing' : e.cycle > -0.15 ? 'Flat' : e.cycle > -0.45 ? 'Slowing' : 'Recession');
