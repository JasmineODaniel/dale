import { useState } from 'react';
import { store } from '../../app/store';
import { ageOf, debtsOf, homeOf } from '../../sim/core/query';
import { BONDS, creditLimit, LOAN_NAMES, loanRate, weeklyPayment, worthOf } from '../../sim/systems/finance';
import { sharesOnOffer } from '../../sim/systems/invest';
import { SECTORS } from '../../sim/data/sectors';
import { runsHome } from '../../sim/systems/household';
import { Act, Amount, cap1, cash, Line, Meter, pct, plural, Rows, Section, Slide, Tabs, Trend } from '../kit';

type Tab = 'account' | 'loans' | 'invest';
export function MoneyPanel() {
  const [tab, setTab] = useState<Tab>('account');
  return (
    <>
      <Tabs value={tab} options={[{ id: 'account', name: 'Account' }, { id: 'loans', name: 'Loans' }, { id: 'invest', name: 'Investments' }]} onChange={setTab} />
      {tab === 'account' ? <Account /> : tab === 'loans' ? <Loans /> : <Invest />}
    </>
  );
}

function Account() {
  const g = store.game!;
  const me = store.me;
  const pl = store.player;
  const w = worthOf(g, me);
  const flows = new Map<string, number>();
  for (const f of pl.flows) flows.set(f.label, (flows.get(f.label) ?? 0) + f.amount);
  const list = [...flows].filter(([, v]) => Math.abs(v) >= 0.5).sort((a, b) => b[1] - a[1]);
  const net = list.reduce((s, [, v]) => s + v, 0);
  return (
    <>
      <Section title="In hand">
        <div className="bignum"><span>Cash</span><b className={me.cash < 0 ? 'bad' : ''}>{cash(me.cash)}</b></div>
        <div className="bignum"><span>Savings, earning {(g.economy.baseRate * 0.55).toFixed(1)}%</span><b>{cash(me.savings)}</b></div>
        <Amount label="Move between them" start={Math.max(0, me.cash * 0.5)} max={Math.max(me.cash, me.savings)}>
          {(v) => <><Act onClick={() => store.send({ type: 'bank.save', amount: Math.min(v, Math.max(0, me.cash)) })} blocked={v <= 0 ? 'Enter an amount' : me.cash <= 0 ? 'No cash' : null}>Save</Act><Act onClick={() => store.send({ type: 'bank.save', amount: -Math.min(v, me.savings) })} blocked={v <= 0 ? 'Enter an amount' : me.savings <= 0 ? 'No savings' : null}>Withdraw</Act></>}
        </Amount>
        {!runsHome(g, me) && <p className="note">This is your own money. The household has {cash(homeOf(g, me).fund)} of its own.</p>}
      </Section>
      <Section title="Last week">
        {list.length ? <Rows rows={[...list.map(([k, v]): [string, string, 'good' | 'bad'] => [k, cash(v), v > 0 ? 'good' : 'bad']), [net >= 0 ? 'Better off by' : 'Worse off by', cash(Math.abs(net)), 'total']]} /> : <p className="note">Nothing came in or went out.</p>}
      </Section>
      <Section title="Net worth">
        <Trend label="Over your life" points={pl.worth.map((x) => ({ x: x.week, y: x.value }))} show={cash} zero />
        <Rows rows={[['Cash and savings', cash(w.cash)], w.property > 0 && ['Property', cash(w.property)], w.firms > 0 && ['Your share of businesses', cash(w.firms)], w.shares > 0 && ['Shares and bonds', cash(w.shares)], w.debt > 0 && ['Debts', cash(-w.debt), 'bad'], ['Altogether', cash(w.total), 'total']]} />
      </Section>
    </>
  );
}

function Loans() {
  const g = store.game!;
  const me = store.me;
  const [years, setYears] = useState(3);
  const loans = g.loans.filter((l) => !l.closed && l.borrower === me.id);
  const limit = creditLimit(g, me, 'personal');
  const rate = loanRate(g, me, 'personal');
  const adult = ageOf(g, me) >= 18;
  return (
    <>
      <Section title="What you owe" note={loans.length ? `${cash(debtsOf(g, me.id))} in your own name.` : 'Nothing.'}>
        {loans.map((l) => (
          <div key={l.id} className="loan">
            <Rows rows={[[`${cap1(LOAN_NAMES[l.kind])}${l.lender >= 0 ? ` (${g.people[l.lender].first})` : ''}`, cash(l.balance)], ['Repayments', `${cash(l.weekly)} a week at ${pct(l.rate, 1)}`], l.missed > 0 && ['Missed', plural(l.missed, 'payment'), 'bad']]} />
            {l.business === null && <Amount label="Pay some off" start={Math.min(l.balance, Math.max(0, me.cash + me.savings) * 0.25)} max={Math.min(l.balance, me.cash + me.savings)}>{(v) => <Act onClick={() => store.send({ type: 'bank.repay', loan: l.id, amount: v })} blocked={v <= 0 ? 'Enter an amount' : null}>Pay</Act>}</Amount>}
          </div>
        ))}
      </Section>
      <Section title="Credit" note="Rises with payments made on time. Falls fast with missed ones.">
        <Meter label="Bank’s view of you" value={me.credit} />
      </Section>
      <Section title="Borrow for yourself">
        {adult && limit > 0 ? (
          <>
            <Slide label="Pay it back over" value={years} min={1} max={7} show={(v) => plural(v, 'year')} onChange={setYears} />
            <Amount label={`Up to ${cash(limit)}, at ${pct(rate, 1)}`} start={Math.min(limit, 1000 * g.economy.cpi)} max={limit}>{(v) => <><span className="note">{cash(weeklyPayment(v, rate, years * 52))} a week</span><Act onClick={() => store.send({ type: 'bank.borrow', amount: v, years })} blocked={v > limit ? 'More than they will lend' : v <= 0 ? 'Enter an amount' : null}>Borrow</Act></>}</Amount>
          </>
        ) : <p className="note">{adult ? 'No bank will lend to you at the moment. They look at regular income and credit.' : 'Banks lend to adults only.'}</p>}
      </Section>
    </>
  );
}

function Invest() {
  const g = store.game!;
  const me = store.me;
  const [open, setOpen] = useState<number | null>(null);
  const adult = ageOf(g, me) >= 18;
  const listed = g.businesses.filter((b) => b.closed === null && b.listed).sort((a, b) => (me.holdings[b.id] ?? 0) * b.sharePrice - (me.holdings[a.id] ?? 0) * a.sharePrice || b.sharePrice * b.shares - a.sharePrice * a.shares);
  const bonds = me.holdings[BONDS] ?? 0;
  return (
    <>
      <Section title="Government bonds" note={`Safe, and dull. Paying ${g.economy.bondYield.toFixed(2)}% a year against inflation of ${g.economy.inflation.toFixed(1)}%.`}>
        <Rows rows={[['You hold', cash(bonds)]]} />
        <Amount label="Amount" start={0} max={Math.max(bonds, me.cash + me.savings)}>{(v) => <><Act blocked={!adult ? 'From 18' : v <= 0 ? 'Enter an amount' : null} onClick={() => store.send({ type: 'bank.shares', firm: BONDS, amount: v })}>Buy</Act><Act blocked={!bonds ? 'You hold none' : v <= 0 ? 'Enter an amount' : null} onClick={() => store.send({ type: 'bank.shares', firm: BONDS, amount: -v })}>Sell</Act></>}</Amount>
      </Section>
      <Section title="The exchange" note="Prices follow what the companies earn, and the mood of the country. Dealing costs 0.6%.">
        {listed.map((b) => {
          const have = me.holdings[b.id] ?? 0;
          return (
            <div key={b.id} className={open === b.id ? 'open' : ''}>
              <Line title={b.name} note={have ? `You hold ${Math.round(have).toLocaleString('en-GB')}, worth ${cash(have * b.sharePrice)}` : SECTORS[b.sector].name} right={<>{g.config.currency.symbol}{b.sharePrice.toFixed(2)}<small className={b.last.profit < 0 ? 'bad' : 'good'}>earned {cash(b.last.profit)}</small></>} onClick={() => setOpen(open === b.id ? null : b.id)} />
              {open === b.id && (
                <div className="dealing">
                  <Amount label={`Shares (${sharesOnOffer(g, b).toLocaleString('en-GB')} to be had)`} start={Math.min(100, Math.floor(Math.max(0, me.cash) / b.sharePrice))} max={have || Math.floor(Math.max(0, me.cash + me.savings) / (b.sharePrice * 1.006))}>
                    {(v) => <><Act blocked={!adult ? 'From 18' : v <= 0 ? 'Enter an amount' : null} onClick={() => store.send({ type: 'bank.shares', firm: b.id, amount: v })}>Buy for {cash(v * b.sharePrice)}</Act><Act blocked={!have ? 'You hold none' : v <= 0 ? 'Enter an amount' : null} onClick={() => store.send({ type: 'bank.shares', firm: b.id, amount: -v })}>Sell</Act></>}
                  </Amount>
                  <button type="button" className="link" onClick={() => store.show({ type: 'firm', id: b.id })}>Look at the company</button>
                </div>
              )}
            </div>
          );
        })}
        {!listed.length && <p className="note">No company is listed at the moment.</p>}
      </Section>
    </>
  );
}
