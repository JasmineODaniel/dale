import { BANK, type GameState, type Id, type Loan, type Person } from '../core/types';
import { ageOf, debtsOf, firmsOf, homeOf, relationOf, stakeOf } from '../core/query';
import { clamp } from '../core/util';
import { feed, tell } from '../core/log';
import { valueOf } from './valuation';

/** Weight of the latest week in a household's average income. */
export const INCOME_MEMORY = 0.04;

/**
 * Money. A character controlled by a player keeps their own purse; everybody else pools theirs in
 * the household fund. All income and spending goes through earn() and spend() so that both work.
 */
export function earn(g: GameState, p: Person, amount: number, label: string, regular = true): void {
  if (amount <= 0) return;
  // Household income is a moving average over about half a year. Windfalls do not count towards it.
  if (regular) homeOf(g, p).income += amount * INCOME_MEMORY;
  if (p.player !== null) {
    p.cash += amount;
    flow(g, p, label, amount);
  } else homeOf(g, p).fund += amount;
}

/** Take money if it is there. Savings are used when cash runs out. */
export function spend(g: GameState, p: Person, amount: number, label: string): boolean {
  if (amount <= 0) return true;
  if (funds(g, p) < amount) return false;
  charge(g, p, amount, label);
  return true;
}

/** Take money whether or not it is there. The shortfall becomes an overdraft. */
export function charge(g: GameState, p: Person, amount: number, label: string): void {
  if (p.player === null) {
    homeOf(g, p).fund -= amount;
    return;
  }
  p.cash -= amount;
  if (p.cash < 0 && p.savings > 0) {
    const move = Math.min(p.savings, -p.cash);
    p.savings -= move;
    p.cash += move;
  }
  flow(g, p, label, -amount);
}

export const funds = (g: GameState, p: Person): number => (p.player !== null ? p.cash + p.savings : homeOf(g, p).fund);

function flow(g: GameState, p: Person, label: string, amount: number): void {
  const flows = g.players[p.player!].flows;
  const f = flows.find((x) => x.label === label);
  if (f) f.amount += amount;
  else flows.push({ label, amount });
}

export function incomeTax(g: GameState, weekly: number): number {
  const e = g.economy;
  const top = 1150 * e.wageIndex;
  const free = e.taxFree * e.wageIndex;
  return Math.max(0, Math.min(weekly, top) - free) * e.taxRate + Math.max(0, weekly - top) * e.topRate;
}

/* ---------- Net worth ---------- */

export interface Worth {
  cash: number;
  property: number;
  firms: number;
  shares: number;
  debt: number;
  total: number;
}
export function firmValue(g: GameState, id: Id): number {
  const b = g.businesses[id];
  if (b.closed !== null) return 0;
  if (b.listed) return b.sharePrice * b.shares;
  const recent = b.history.slice(-13);
  const avg = recent.length ? recent.reduce((s, x) => s + x, 0) / recent.length : 0;
  const debt = g.loans.reduce((s, l) => (!l.closed && l.business === id ? s + l.balance : s), 0);
  return Math.max(500, b.cash + b.equipment * 2200 * g.economy.cpi + Math.max(0, avg) * 52 * 3.2 + b.reputation * 40 - debt);
}
export function worthOf(g: GameState, p: Person): Worth {
  const cash = p.player !== null ? p.cash + p.savings : homeOf(g, p).head === p.id ? homeOf(g, p).fund : 0;
  let property = 0;
  for (const q of g.properties) if (q.owner === p.id) property += valueOf(g, q);
  const firms = firmsOf(g, p.id).reduce((s, b) => s + firmValue(g, b.id) * stakeOf(b, p.id), 0);
  const shares = Object.entries(p.holdings).reduce((s, [b, n]) => s + (Number(b) === BONDS ? n : g.businesses[Number(b)].sharePrice * n), 0);
  const debt = debtsOf(g, p.id);
  return { cash, property, firms, shares, debt, total: cash + property + firms + shares - debt };
}

/** Government bonds are held as an amount of money under this pseudo-company number. */
export const BONDS = -1;

/* ---------- Loans ---------- */

export function weeklyPayment(principal: number, yearlyRate: number, weeks: number): number {
  const r = yearlyRate / 52;
  return r === 0 ? principal / weeks : (principal * r) / (1 - (1 + r) ** -weeks);
}

export function loanRate(g: GameState, p: Person, kind: Loan['kind']): number {
  const margin = { mortgage: 0.022, business: 0.045, personal: 0.075, student: 0.008, family: 0 }[kind];
  if (kind === 'family') return 0;
  return Math.max(0.01, g.economy.baseRate / 100 + margin + ((55 - p.credit) / 100) * (kind === 'mortgage' ? 0.03 : 0.09));
}

/** Regular yearly income a bank would count. */
export function provenIncome(g: GameState, p: Person): number {
  let weekly = p.job?.wage ?? 0;
  if (p.player === null) weekly = Math.max(weekly, homeOf(g, p).income * 0.7);
  for (const q of g.properties) if (q.owner === p.id && q.tenants.length) weekly += q.rent * q.tenants.length * 0.7;
  for (const b of firmsOf(g, p.id)) {
    const h = b.history.slice(-26);
    if (h.length >= 13) weekly += Math.max(0, h.reduce((s, x) => s + x, 0) / h.length) * stakeOf(b, p.id) * 0.6;
  }
  if (p.retired) weekly += g.economy.pension * g.economy.wageIndex;
  return weekly * 52;
}

/** The most the bank would lend, before looking at what the money is for. */
export function creditLimit(g: GameState, p: Person, kind: Loan['kind']): number {
  if (ageOf(g, p) < 18 || p.credit < 22) return 0;
  const income = provenIncome(g, p);
  const owed = debtsOf(g, p.id);
  const mult = { mortgage: 4.6, business: 1.6, personal: 0.45, student: 3, family: 0 }[kind] * (0.5 + p.credit / 100);
  const base = kind === 'business' ? 4000 * g.economy.cpi * (p.credit / 50) + worthOf(g, p).total * 0.25 : 0;
  return Math.max(0, income * mult + base - owed * (kind === 'mortgage' ? 1 : 0.5));
}

export function openLoan(g: GameState, p: Person, kind: Loan['kind'], amount: number, weeks: number, link: { property?: Id; business?: Id; lender?: Id } = {}): Loan {
  const rate = loanRate(g, p, kind);
  const l: Loan = {
    id: g.loans.length, borrower: p.id, business: link.business ?? null, property: link.property ?? null, kind, lender: link.lender ?? BANK,
    principal: amount, balance: amount, rate, weekly: weeklyPayment(amount, rate, weeks), missed: 0, closed: false,
  };
  g.loans.push(l);
  return l;
}

export function repay(g: GameState, l: Loan, amount: number): void {
  l.balance -= amount;
  if (l.lender >= 0 && g.people[l.lender].alive) earn(g, g.people[l.lender], amount, 'Loan repaid to you', false);
  if (l.balance <= 0.5) {
    l.balance = 0;
    l.closed = true;
    const p = g.people[l.borrower];
    if (l.kind !== 'student') p.credit = clamp(p.credit + 4);
    if (p.player !== null) feed(g, p.player, `You finished paying off your ${LOAN_NAMES[l.kind]}.`, 'good');
  }
}
export const LOAN_NAMES: Record<Loan['kind'], string> = { mortgage: 'mortgage', business: 'business loan', personal: 'personal loan', student: 'student loan', family: 'loan from someone you know' };

/** Weekly repayments, missed payments, repossession and default. */
export function serviceLoans(g: GameState): void {
  for (const l of g.loans) {
    if (l.closed) continue;
    const p = g.people[l.borrower];
    l.balance *= 1 + l.rate / 52;
    if (l.business !== null) {
      const b = g.businesses[l.business];
      if (b.closed !== null) {
        l.closed = true;
        continue;
      }
      const due = Math.min(l.weekly, l.balance);
      b.last.interest += (l.balance * l.rate) / 52;
      if (b.cash >= due) {
        b.cash -= due;
        repay(g, l, due);
        l.missed = 0;
      } else l.missed++;
      continue;
    }
    if (!p.alive) continue;
    if (l.kind === 'student') {
      // Graduates pay a share of what they earn above a threshold, and nothing below it.
      const due = Math.min(l.balance, Math.max(0, (p.job?.wage ?? 0) - 420 * g.economy.wageIndex) * 0.09);
      if (due > 0 && !p.edu.now && spend(g, p, due, 'Student loan')) repay(g, l, due);
      continue;
    }
    if (l.kind === 'family' && l.missed >= 13) {
      defaultOn(g, l, p);
      continue;
    }
    const due = Math.min(l.weekly, l.balance);
    if (spend(g, p, due, l.kind === 'mortgage' ? 'Mortgage' : 'Loan repayments')) {
      repay(g, l, due);
      if (l.missed > 0) l.missed--;
      p.credit = clamp(p.credit + 0.04);
    } else {
      l.missed++;
      p.credit = clamp(p.credit - 1.6);
      if (p.player !== null && l.missed % 4 === 1) feed(g, p.player, `You missed a payment on your ${LOAN_NAMES[l.kind]}. That is ${l.missed} in arrears.`, 'bad');
      if (l.missed >= 13) defaultOn(g, l, p);
    }
  }
}

function defaultOn(g: GameState, l: Loan, p: Person): void {
  l.closed = true;
  p.credit = clamp(p.credit - 28);
  if (l.property !== null) {
    const q = g.properties[l.property];
    if (q.owner === p.id) {
      const sale = valueOf(g, q) * 0.86;
      q.owner = BANK;
      q.ask = sale;
      if (sale > l.balance) earn(g, p, sale - l.balance, 'Left over after repossession', false);
      for (const h of q.tenants) if (g.households[h].tenure === 'own') {
        g.households[h].tenure = 'rent';
        g.households[h].arrears = 0;
      }
      tell(g, p, 'The bank repossessed your property after months of missed payments.', 'lost a property to the bank.', 'bad');
      return;
    }
  }
  if (l.lender >= 0) {
    const lender = g.people[l.lender];
    const r = relationOf(g, p.id, lender.id);
    if (r) r.warmth = clamp(r.warmth - 25, -100, 100);
    if (lender.player !== null) feed(g, lender.player, `${p.first} has stopped answering your calls about the money you lent. It is gone.`, 'bad');
    return;
  }
  tell(g, p, `You defaulted on your ${LOAN_NAMES[l.kind]}. No bank will look at you kindly for years.`, 'defaulted on a loan.', 'bad');
  p.health.stress = clamp(p.health.stress + 20);
}

export function payInterest(g: GameState): void {
  const r = Math.max(0, g.economy.baseRate - 0.8) / 100 / 52;
  for (const pl of g.players) {
    const p = g.people[pl.person];
    if (!p.alive || p.savings <= 0) continue;
    const i = p.savings * r;
    p.savings += i;
    if (i >= 1) flow(g, p, 'Savings interest', i);
  }
  for (const h of g.households) if (!h.ended && h.fund > 2000) h.fund *= 1 + r * 0.7;
  const bond = g.economy.bondYield / 100 / 52;
  for (const p of g.people) if (p.alive && p.holdings[BONDS]) earn(g, p, p.holdings[BONDS] * bond, 'Bond interest');
}
