import { BANK, PUBLIC, TRUST, type Business, type GameState, type Id, type Market, type Person, type SectorId } from '../core/types';
import { chance, gauss, pick, pickWeighted, rint, rnd } from '../core/rng';
import { clamp, nice } from '../core/util';
import { ageOf, commutable, fullName, homeOf, settlementOf } from '../core/query';
import { feed, news, tell } from '../core/log';
import { CLIENTS } from '../data/names';
import { SECTORS } from '../data/sectors';
import { emptyLedger, firmName, makeBusiness } from '../world/employers';
import { marketFor } from './economy';
import { charge, creditLimit, earn, funds, openLoan, spend } from './finance';
import { layOff } from './employment';
import { capacityOf, marketWage, rolesIn } from './staffing';
import { fairRent } from './valuation';

export const PROFIT_TAX = 0.21;
export const DIVIDEND_TAX = 0.18;

export const unitPrice = (g: GameState, b: Business): number => SECTORS[b.sector].unitPrice * g.economy.cpi * marketFor(g, b.sector, b.settlement).price * b.price;
export const unitCost = (g: GameState, b: Business): number => SECTORS[b.sector].unitPrice * SECTORS[b.sector].inputs * g.economy.cpi * (1.02 - Math.min(0.12, b.equipment * 0.01));

/** Hours the owner puts in themselves. Players choose; others work in the firm unless employed elsewhere. */
export function ownerHours(g: GameState, b: Business): number {
  if (b.manager === null) return 0;
  const m = g.people[b.manager];
  if (!m.alive || m.missing) return 0;
  if (m.player !== null) {
    const run = g.businesses.filter((x) => x.closed === null && x.manager === m.id).length;
    return g.players[m.player].plan.hours.business / Math.max(1, run);
  }
  return m.job ? 8 : 38;
}

const pullOf = (b: Business, cap: number): number =>
  (b.reputation * 0.6 + b.quality * 0.4 + 12) ** 1.4 * b.price ** -(SECTORS[b.sector].elasticity + 1.4) * (1 + Math.sqrt(b.marketing) / 28) * cap ** 0.6;

/** One week of trading for every private firm. */
export function tradeWeek(g: GameState): void {
  const byMarket = new Map<Market, { b: Business; cap: number }[]>();
  for (const b of g.businesses) {
    if (b.closed !== null) continue;
    b.last = emptyLedger();
    if (b.state) {
      payStaff(g, b);
      continue;
    }
    const m = marketFor(g, b.sector, b.settlement);
    const row = { b, cap: capacityOf(g, b, ownerHours(g, b)) };
    const list = byMarket.get(m);
    if (list) list.push(row);
    else byMarket.set(m, [row]);
  }
  for (const [m, rows] of byMarket) {
    m.supply = rows.reduce((s, r) => s + r.cap, 0);
    let demand = m.demand * (0.94 + rnd(g) * 0.12);
    // Customers pick firms by appeal. Those turned away by a full firm try the others once.
    const sold = rows.map(() => 0);
    const room = rows.map((r) => {
      let left = r.cap;
      for (const c of r.b.contracts) left -= deliver(g, r.b, c, left);
      r.b.contracts = r.b.contracts.filter((c) => c.weeksLeft > 0);
      return SECTORS[m.sector].stocked ? Math.min(left, Math.max(0, r.b.stock)) : Math.max(0, left);
    });
    const asked = rows.map(() => 0);
    for (let round = 0; round < 2; round++) {
      const pulls = rows.map((r, i) => (room[i] - sold[i] > 0.01 || round === 0 ? pullOf(r.b, Math.max(1, r.cap)) : 0));
      const total = pulls.reduce((a, b) => a + b, 0);
      if (total <= 0) break;
      let turned = 0;
      for (let i = 0; i < rows.length; i++) {
        const want = (demand * pulls[i]) / total;
        if (round === 0) asked[i] = want;
        const take = Math.min(want, room[i] - sold[i]);
        sold[i] += Math.max(0, take);
        turned += want - Math.max(0, take);
      }
      demand = turned * 0.6;
    }
    rows.forEach((r, i) => closeBooks(g, r.b, r.cap, sold[i], asked[i]));
  }
}

function deliver(g: GameState, b: Business, c: Business['contracts'][number], left: number): number {
  c.weeksLeft--;
  const have = SECTORS[b.sector].stocked ? Math.min(left, b.stock) : left;
  if (have >= c.units) {
    b.last.revenue += c.units * c.price;
    b.last.sold += c.units;
    if (SECTORS[b.sector].stocked) b.stock -= c.units;
    else b.last.inputs += c.units * unitCost(g, b);
    b.reputation = clamp(b.reputation + 0.12);
    c.missed = 0;
    return c.units;
  }
  c.missed++;
  b.reputation = clamp(b.reputation - 1.5);
  if (c.missed >= 3) {
    c.weeksLeft = 0;
    b.reputation = clamp(b.reputation - 6);
    tellOwners(g, b, `${cap1(c.client)} cancelled its contract with ${b.name} after three missed deliveries.`, 'bad');
  }
  return 0;
}
const cap1 = (s: string): string => s[0].toUpperCase() + s.slice(1);

function closeBooks(g: GameState, b: Business, cap: number, sold: number, asked: number): void {
  const s = SECTORS[b.sector];
  const l = b.last;
  const price = unitPrice(g, b);
  l.sold += sold;
  l.revenue += sold * price;
  if (s.stocked) b.stock = Math.max(0, b.stock - sold);
  else l.inputs += sold * unitCost(g, b);
  payStaff(g, b);
  if (b.property !== null) {
    const p = g.properties[b.property];
    if (!b.owners.some((o) => o.owner === p.owner)) {
      l.rent = p.rent;
      if (p.owner >= 0) earn(g, g.people[p.owner], p.rent * 0.85, 'Rent received');
    }
  }
  l.other = b.equipment * 14 * g.economy.cpi + l.revenue * 0.075 + b.marketing;
  if (s.stocked && b.autoStock) {
    // Keep about a week and a half of expected sales on the shelf.
    const want = Math.min(cap, Math.max(sold, asked) * 1.1 + 5) * 1.5 - b.stock;
    if (want > 0) {
      const units = Math.min(want, Math.max(cap * 0.3, (b.cash + l.revenue) / unitCost(g, b)));
      b.stock += units;
      l.inputs += units * unitCost(g, b);
    }
  }
  const gross = l.revenue - l.wages - l.inputs - l.rent - l.other - l.interest;
  l.tax = Math.max(0, gross) * PROFIT_TAX;
  l.profit = gross - l.tax;
  g.economy.treasury += l.tax;
  b.cash += l.profit + l.interest;
  b.history.push(Math.round(l.profit));
  if (b.history.length > 52) b.history.shift();
  // Standing follows quality, value for money, and whether customers get served.
  const served = asked > 0 ? clamp(sold / asked, 0, 1) : 1;
  const skill = b.staff.length ? b.staff.reduce((t, i) => t + (g.people[i].job?.performance ?? 50), 0) / b.staff.length : b.manager !== null ? 40 + g.people[b.manager].skills[s.skill] * 0.4 : 45;
  b.quality = clamp(b.quality + (skill * 0.65 + b.equipment * 4 + 14 - b.quality) * 0.02);
  b.reputation = clamp(b.reputation + (b.quality + (1 - b.price) * 45 - (1 - served) * 18 + Math.sqrt(b.marketing) * 0.5 - b.reputation) * 0.025);
  if (b.manager !== null) {
    const m = g.people[b.manager];
    const h = ownerHours(g, b);
    m.skills.business = clamp(m.skills.business + h * 0.0012 * (1 - m.skills.business / 110));
    m.skills[s.skill] = clamp(m.skills[s.skill] + h * 0.001 * (1 - m.skills[s.skill] / 110));
  }
  if (b.listed) quote(g, b);
  const byPlayer = b.manager !== null && g.people[b.manager].player !== null;
  if (!byPlayer) runItself(g, b, cap, sold, asked);
  if (b.cash < 0) distress(g, b, byPlayer);
  else b.red = 0;
}

function payStaff(g: GameState, b: Business): void {
  for (const id of b.staff) {
    const p = g.people[id];
    if (!p.job) continue;
    b.last.wages += p.job.wage;
  }
  if (b.state) g.economy.treasury -= b.last.wages;
}

/** Decisions of owners who are not players: prices, headcount, profit taking. */
function runItself(g: GameState, b: Business, cap: number, sold: number, asked: number): void {
  if ((g.week + b.id) % 4 !== 0) return;
  const recent = b.history.slice(-8);
  const avg = recent.reduce((s, x) => s + x, 0) / Math.max(1, recent.length);
  const use = sold / Math.max(1, cap);
  const boss = b.manager !== null ? g.people[b.manager] : null;
  const nerve = boss ? boss.traits.nerve : 55;
  const wagesWeek = Math.max(300, b.last.wages);
  if (asked > cap * 1.04 && avg > 0 && b.cash > wagesWeek * 3) {
    // Growing only makes sense once the posts already on offer are filled.
    if (b.staff.length >= b.target && b.target < SECTORS[b.sector].size[1] * 2.2 && chance(g, 0.2 + nerve / 300)) b.target++;
    else b.price = Math.min(1.3, b.price + 0.015);
  } else if (use < 0.78) {
    if (avg < 0 && b.target > 1 && chance(g, 0.5)) b.target--;
    b.price = Math.max(0.82, b.price - 0.012);
  }
  // Pay follows how hard posts are to fill and how much there is to share.
  if (b.staff.length < b.target || avg > wagesWeek * 0.25) b.pay = Math.min(1.5, b.pay + 0.005);
  else if (b.pay > 0.95 && avg < wagesWeek * 0.1) b.pay -= 0.005;
  // Comfortable margins get competed away: somebody always cuts prices to win the street.
  if (avg > b.last.revenue * 0.14 && use < 0.98) b.price = Math.max(0.8, b.price - 0.014);
  if (avg < 0 && use > 0.9) b.price = Math.min(1.3, b.price + 0.02);
  if (b.cash > wagesWeek * 10 && b.equipment < 10 && chance(g, 0.12)) {
    b.cash -= upgradeCost(g, b);
    b.equipment++;
  }
  b.marketing = avg > 200 && use < 0.9 ? Math.min(400, avg * 0.12) : b.marketing * 0.8;
  const reserve = wagesWeek * 6 + 1500 * g.economy.cpi;
  if (b.cash > reserve) payOut(g, b, (b.cash - reserve) * 0.35);
  // A founder working alone needs something to live on.
  else if (boss && !b.listed && !boss.job && avg > -50 && b.cash > wagesWeek) payOut(g, b, Math.min(b.cash * 0.15, 330 * g.economy.wageIndex * 4));
}

/** Share profit among owners. Everyone is paid in proportion to their stake. */
export function payOut(g: GameState, b: Business, amount: number): void {
  if (amount <= 0) return;
  b.cash -= amount;
  if (b.listed) {
    const perShare = amount / b.shares;
    for (const p of g.people) if (p.alive && p.holdings[b.id]) earn(g, p, perShare * p.holdings[b.id] * (1 - DIVIDEND_TAX), 'Dividends');
    return;
  }
  for (const o of b.owners) if (o.owner >= 0 && g.people[o.owner].alive) earn(g, g.people[o.owner], amount * o.share * (1 - DIVIDEND_TAX), 'Business income');
}

export const upgradeCost = (g: GameState, b: Business): number => nice((1400 + b.equipment * 1300) * g.economy.cpi * (SECTORS[b.sector].setup / 20000 + 0.5));

function quote(g: GameState, b: Business): void {
  const h = b.history;
  const avg = h.reduce((s, x) => s + x, 0) / Math.max(1, h.length);
  const mult = clamp(17 - g.economy.baseRate * 0.8 + g.economy.cycle * 6, 5, 24);
  const fair = Math.max(b.cash * 0.6 + 20000, avg * 52 * mult + b.cash * 0.5) / b.shares;
  if (b.sharePrice <= 0) b.sharePrice = fair;
  b.sharePrice = Math.max(0.05, b.sharePrice * (1 + clamp((fair / b.sharePrice - 1) * 0.06, -0.12, 0.12) + gauss(g, 0, 0.018) + g.economy.cycle * 0.0006));
}

function distress(g: GameState, b: Business, byPlayer: boolean): void {
  b.red++;
  const owner = b.owners.find((o) => o.owner >= 0);
  if (byPlayer && b.red === 1) feed(g, g.people[b.manager!].player!, `${b.name} has run out of cash. Suppliers will wait about ten weeks.`, 'bad');
  if (b.red === 3 && !byPlayer && owner) {
    // Put in savings if there are any, or try the bank.
    const p = g.people[owner.owner];
    const need = -b.cash + b.last.wages * 4;
    if (p.alive && funds(g, p) > need * 2 && spend(g, p, need, 'Money put into a business')) b.cash += need;
    else if (p.alive && creditLimit(g, p, 'business') > need) {
      openLoan(g, p, 'business', need, 156, { business: b.id });
      b.cash += need;
    } else if (b.target > 1) b.target = Math.max(1, b.target - 2);
  }
  if (b.listed && b.red > 4) {
    b.cash += 40000 * g.economy.cpi;
    b.sharePrice *= 0.8;
    b.red = 0;
  }
  if (b.red > 10) closeFirm(g, b, true);
}

/** Shut a firm. Staff lose their jobs, and unpaid debts follow the owner. */
export function closeFirm(g: GameState, b: Business, bankrupt: boolean): void {
  for (const id of [...b.staff]) layOff(g, g.people[id], bankrupt ? `${b.name} went under` : `${b.name} closed`);
  b.closed = g.week;
  b.contracts = [];
  g.vacancies = g.vacancies.filter((v) => v.business !== b.id);
  if (b.property !== null) {
    g.properties[b.property].business = null;
    b.property = null;
  }
  let owed = Math.max(0, -b.cash);
  for (const l of g.loans) if (!l.closed && l.business === b.id) {
    owed += l.balance;
    l.closed = true;
  }
  const kit = bankrupt ? b.equipment * 500 : b.equipment * 1300 + b.stock * unitCost(g, b) * 0.4;
  const left = Math.max(0, b.cash) + kit - owed;
  for (const o of b.owners) {
    if (o.owner < 0) continue;
    const p = g.people[o.owner];
    if (!p.alive) continue;
    if (left >= 0) earn(g, p, left * o.share, 'Left from closing a business', false);
    else {
      charge(g, p, Math.min(-left * o.share, Math.max(0, funds(g, p)) * 0.5), 'Business debts');
      p.credit = clamp(p.credit - 24);
    }
    p.health.stress = clamp(p.health.stress + (bankrupt ? 25 : 8));
    p.health.mind = clamp(p.health.mind - (bankrupt ? 10 : 2));
    tell(g, p, bankrupt ? `${b.name} is bankrupt. You had to let everyone go.` : `You closed ${b.name}.`, bankrupt ? `lost ${b.name} to bankruptcy.` : `closed ${b.name}.`, bankrupt ? 'bad' : 'plain');
  }
  b.cash = 0;
  if (bankrupt) news(g, `${b.name} of ${g.settlements[b.settlement].name} has gone bankrupt.`, 'bad');
}

export function tellOwners(g: GameState, b: Business, text: string, tone: 'good' | 'bad' | 'plain'): void {
  for (const o of b.owners) {
    if (o.owner < 0) continue;
    const p = g.people[o.owner];
    if (p.player !== null) feed(g, p.player, text, tone);
  }
}

/* ---------- Starting up ---------- */

export function startupCost(g: GameState, sector: SectorId, fromHome: boolean): number {
  return nice(SECTORS[sector].setup * g.economy.cpi * (fromHome ? 0.12 : 1));
}

/** Empty premises a firm in this industry could rent. */
export function premisesFor(g: GameState, sector: SectorId, settlement: Id): Id[] {
  const kinds = SECTORS[sector].premises;
  return g.settlements[settlement].districts.flatMap((d) => g.districts[d].properties).filter((i) => {
    const p = g.properties[i];
    return p.business === null && !p.works && kinds.includes(p.kind);
  });
}

export function foundFirm(g: GameState, p: Person, sector: SectorId, o: { name?: string; property: Id | null; capital: number }): Business {
  const settlement = o.property !== null ? g.districts[g.properties[o.property].district].settlement : settlementOf(g, p).id;
  if (o.property !== null) {
    const q = g.properties[o.property];
    q.rent = fairRent(g, q);
  }
  const b = makeBusiness(g, {
    name: o.name?.trim() || firmName(g, sector), sector, settlement, property: o.property, owners: [{ owner: p.id, share: 1 }], manager: p.id, target: p.player !== null ? 0 : 1,
    cash: o.capital, quality: clamp(30 + p.skills[SECTORS[sector].skill] * 0.4), reputation: clamp(24 + p.traits.sociability * 0.12 + p.skills.business * 0.1), equipment: 1,
  });
  if (SECTORS[sector].stocked) {
    const units = Math.min((o.capital * 0.4) / unitCost(g, b), SECTORS[sector].output);
    b.stock = units;
    b.cash -= units * unitCost(g, b);
  }
  return b;
}

/** Residents who see unmet demand, have the nerve and the money, and set up on their own. */
export function newVentures(g: GameState): void {
  // Fat margins attract more than one newcomer at a time.
  const tries = g.markets.some((m) => m.price > 1.12) ? 3 : 1;
  for (let i = 0; i < tries; i++) venture(g);
}

function venture(g: GameState): void {
  const hot = g.markets.filter((m) => m.demand > m.supply * 1.03 || m.price > 1.08);
  if (!hot.length || !chance(g, 0.75)) return;
  const m = pickWeighted(g, hot, (x) => x.demand / Math.max(1, x.supply))!;
  const s = SECTORS[m.sector];
  const cost = startupCost(g, m.sector, false);
  const boss = pickWeighted(g, g.people, (p) => {
    if (!p.alive || p.player !== null || p.missing || p.edu.now || p.retired) return 0;
    const a = ageOf(g, p);
    if (a < 22 || a > 62 || g.businesses.some((b) => b.closed === null && b.manager === p.id)) return 0;
    if (m.settlement !== -1 && !commutable(g, settlementOf(g, p).id, m.settlement)) return 0;
    if (homeOf(g, p).fund < cost * 0.8) return 0;
    return (p.traits.nerve + p.skills.business + p.skills[s.skill]) * (p.goal === 'business' ? 4 : p.goal === 'wealth' ? 2 : 1) * (p.job ? 0.5 : 1.5);
  });
  if (!boss) return;
  const where = m.settlement === -1 ? settlementOf(g, boss).id : m.settlement;
  const lots = premisesFor(g, m.sector, where);
  if (!lots.length) return;
  const lot = pick(g, lots);
  if (!spend(g, boss, cost, 'Starting a business')) return;
  const b = foundFirm(g, boss, m.sector, { property: lot, capital: cost * 0.55 });
  if (boss.job) quietlyLeave(g, boss);
  tell(g, boss, '', `opened ${b.name} in ${g.settlements[where].name}.`, 'good');
}
function quietlyLeave(g: GameState, p: Person): void {
  const b = g.businesses[p.job!.business];
  b.staff = b.staff.filter((x) => x !== p.id);
  p.job = null;
}

/* ---------- Contracts and takeovers ---------- */

/** A trade client offers steady work at a discount to the shop price. */
export function contractOffer(g: GameState, b: Business): { client: string; units: number; price: number; weeks: number } {
  const cap = Math.max(4, capacityOf(g, b, ownerHours(g, b)));
  return { client: pick(g, CLIENTS), units: Math.max(1, Math.round(cap * (0.2 + rnd(g) * 0.35))), price: Math.round(unitPrice(g, b) * (0.82 + rnd(g) * 0.16) * 100) / 100, weeks: rint(g, 12, 52) };
}

export function addContract(g: GameState, b: Business, c: { client: string; units: number; price: number; weeks: number }): void {
  b.contracts.push({ id: g.nextId++, client: c.client, units: c.units, price: c.price, weeksLeft: c.weeks, missed: 0 });
}

/** Fold one firm into another: staff, stock, customers and equipment move across. */
export function absorb(g: GameState, into: Business, other: Business): void {
  for (const id of other.staff) {
    const p = g.people[id];
    if (p.job) p.job.business = into.id;
    into.staff.push(id);
  }
  into.target = Math.max(into.target, into.staff.length);
  into.cash += Math.max(0, other.cash);
  into.stock += other.stock;
  into.equipment = Math.min(12, into.equipment + Math.ceil(other.equipment / 2));
  into.reputation = clamp(into.reputation * 0.75 + other.reputation * 0.25);
  into.contracts.push(...other.contracts);
  for (const l of g.loans) if (!l.closed && l.business === other.id) l.business = into.id;
  if (other.property !== null) g.properties[other.property].business = null;
  other.property = null;
  other.staff = [];
  other.contracts = [];
  other.closed = g.week;
  g.vacancies = g.vacancies.filter((v) => v.business !== other.id);
  news(g, `${into.name} has taken over ${other.name}.`, 'plain');
}

export const canStaff = (g: GameState, b: Business): { id: string; title: string; wage: number }[] =>
  rolesIn(g, b).map((r) => ({ id: r.id, title: r.title, wage: nice(marketWage(g, r) * b.pay) }));
export const ownerNames = (g: GameState, b: Business): string =>
  b.owners.map((o) => (o.owner === PUBLIC ? 'Shareholders' : o.owner === TRUST || o.owner === BANK ? 'Private trust' : o.owner < 0 ? 'The state' : fullName(g.people[o.owner]))).join(', ');
