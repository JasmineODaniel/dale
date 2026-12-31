import type { Id } from '../../core/types';
import { clamp } from '../../core/util';
import { ageOf, familyOf, homeOf, money, relationOf } from '../../core/query';
import { BONDS, charge, creditLimit, earn, funds, openLoan, repay, spend } from '../../systems/finance';
import { buyShares, sellShares } from '../../systems/invest';
import { INSURED_SHARE, insurancePremium } from '../../systems/health';
import { trigger } from '../../events/engine';
import { done, no, NO_TIME, useHours, type Act, type Result } from './kit';

export function save(a: Act, amount: number): Result {
  const { me } = a;
  if (amount > 0 && me.cash < amount) return no('You do not have that much in cash.');
  if (amount < 0 && me.savings < -amount) return no('You do not have that much saved.');
  me.cash -= amount;
  me.savings += amount;
  return done(amount > 0 ? `${money(a.g, amount)} moved to savings.` : `${money(a.g, -amount)} withdrawn.`);
}

export function borrow(a: Act, amount: number, years: number): Result {
  const cap = creditLimit(a.g, a.me, 'personal');
  if (ageOf(a.g, a.me) < 18) return no('Banks lend to adults only.');
  if (amount <= 0 || amount > cap) return no(`The bank will lend you up to ${money(a.g, cap)}.`);
  const l = openLoan(a.g, a.me, 'personal', amount, Math.round(clamp(years, 1, 7) * 52));
  earn(a.g, a.me, amount, 'Loan received', false);
  a.me.credit = clamp(a.me.credit - 2);
  return done(`You borrowed ${money(a.g, amount)} at ${(l.rate * 100).toFixed(1)}%, repaid at ${money(a.g, l.weekly)} a week.`);
}

export function payDown(a: Act, loan: Id, amount: number): Result {
  const l = a.g.loans.find((x) => x.id === loan && !x.closed && x.borrower === a.me.id);
  if (!l) return no('That loan is settled.');
  const pay = Math.min(amount, l.balance);
  if (l.business !== null) {
    const b = a.g.businesses[l.business];
    if (b.cash < pay) return no(`${b.name} does not have that much.`);
    b.cash -= pay;
  } else if (!spend(a.g, a.me, pay, 'Loan repayments')) return no('You do not have that much.');
  repay(a.g, l, pay);
  return done(l.closed ? 'Paid off in full.' : `You paid off ${money(a.g, pay)}. ${money(a.g, l.balance)} to go.`);
}

export function tradeShares(a: Act, firm: Id, n: number): Result {
  const { g, me } = a;
  if (ageOf(g, me) < 18) return no('You have to be 18 to open a share account.');
  if (firm === BONDS) {
    if (n > 0) {
      if (!spend(g, me, n, 'Bonds bought')) return no('You do not have that much.');
      me.holdings[BONDS] = (me.holdings[BONDS] ?? 0) + n;
      return done(`You hold ${money(g, me.holdings[BONDS])} in government bonds, paying ${g.economy.bondYield.toFixed(2)}%.`);
    }
    const give = Math.min(-n, me.holdings[BONDS] ?? 0);
    if (give <= 0) return no('You hold no bonds.');
    me.holdings[BONDS] -= give;
    if (me.holdings[BONDS] < 0.01) delete me.holdings[BONDS];
    earn(g, me, give, 'Bonds sold', false);
    return done(`You cashed in ${money(g, give)} of bonds.`);
  }
  const b = g.businesses[firm];
  if (!b?.listed) return no('That company is not on the exchange.');
  if (n > 0) {
    const got = buyShares(g, me, b, n);
    return got ? done(`You bought ${got.toLocaleString('en-GB')} shares in ${b.name}.`) : no('You cannot afford that many, or none are for sale.');
  }
  const sold = sellShares(g, me, b, -n);
  return sold ? done(`You sold ${Math.round(sold).toLocaleString('en-GB')} shares in ${b.name}.`) : no('You hold no shares in that company.');
}

export function insure(a: Act, on: boolean): Result {
  const { g, me } = a;
  if (on && funds(g, me) < insurancePremium(g, me)) return no('You cannot afford the premium.');
  me.health.insured = on;
  return done(on ? `You are insured. ${INSURED_SHARE * 100}% of medical bills are covered, for ${money(g, insurancePremium(g, me))} a week.` : 'You cancelled your health insurance.');
}

/** Health checks and treatment on the player's own initiative. */
export function seeDoctor(a: Act, condition: string | null): Result {
  const { g, me } = a;
  if (condition) {
    const c = me.health.conditions.find((x) => x.def === condition);
    if (!c) return no('You have recovered from that.');
    if (c.treatment) return no('You are being treated already.');
    if (!a.pl.events.some((e) => e.def === 'ill' && e.data.cond === condition)) trigger(g, a.pl, 'ill', { cond: condition });
    return done('You have an appointment.');
  }
  const child = ageOf(g, me) < 18;
  const payer = child ? g.people[homeOf(g, me).head] : me;
  const fee = Math.round((me.health.insured ? 15 : 70) * g.economy.cpi);
  if (funds(g, payer) < fee) return no(`A check-up costs ${money(g, fee)}.`);
  if (!useHours(a, 2)) return no(NO_TIME);
  charge(g, payer, fee, 'Medical bills');
  const found = me.health.conditions.filter((c) => !c.diagnosed);
  for (const c of found) {
    c.diagnosed = true;
    trigger(g, a.pl, 'ill', { cond: c.def });
  }
  return done(found.length ? 'The doctor found something.' : `Nothing to worry about. ${me.health.fitness < 40 ? 'You were told to move more.' : me.health.stress > 60 ? 'You were told to slow down.' : 'You were told to keep it up.'}`);
}

/** Give money to somebody. Family remembers. */
export function giveMoney(a: Act, to: Id, amount: number): Result {
  const { g, me } = a;
  const q = g.people[to];
  if (!q?.alive || amount <= 0) return no('That is not possible.');
  if (!spend(g, me, amount, 'Given to family')) return no('You do not have that much.');
  if (q.player !== null) earn(g, q, amount, 'A gift', false);
  else homeOf(g, q).fund += amount;
  const r = relationOf(g, me.id, to);
  const felt = Math.min(24, (amount / Math.max(150, homeOf(g, q).income)) * 9);
  if (r) {
    r.warmth = clamp(r.warmth + felt * (1 - Math.max(0, r.warmth) / 130), -100, 100);
    r.last = g.week;
  }
  for (const f of familyOf(g, homeOf(g, q))) f.health.stress = clamp(f.health.stress - felt * 0.5);
  return done(`You gave ${q.first} ${money(g, amount)}.`);
}
