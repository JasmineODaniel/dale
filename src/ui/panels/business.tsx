import { useState } from 'react';
import { store } from '../../app/store';
import type { Business, SectorId } from '../../sim/core/types';
import { ageOf, commutable, firmsOf, fullName, otherIn, settlementOf, stakeOf } from '../../sim/core/query';
import { PRIVATE_SECTORS, SECTORS } from '../../sim/data/sectors';
import { ROLE } from '../../sim/data/roles';
import { canStaff, ownerHours, premisesFor, startupCost, unitCost, unitPrice, upgradeCost } from '../../sim/systems/business';
import { creditLimit, firmValue, funds } from '../../sim/systems/finance';
import { marketFor } from '../../sim/systems/economy';
import { capacityOf } from '../../sim/systems/staffing';
import { addressOf } from '../../sim/systems/property';
import { fairRent } from '../../sim/systems/valuation';
import { MIN_AGE } from '../../sim/player/actions/trading';
import { Act, Amount, cap1, cash, Line, Meter, PersonLine, pct, Pick, plural, Rows, Section, Slide, Sure, Trend } from '../kit';

export function BusinessPanel() {
  const g = store.game!;
  const me = store.me;
  const firms = firmsOf(g, me.id);
  const run = firms.filter((b) => b.manager === me.id);
  const hold = firms.filter((b) => b.manager !== me.id);
  const [open, setOpen] = useState<number | null>(run[0]?.id ?? null);
  const cur = run.find((b) => b.id === open) ?? run[0];
  return (
    <>
      {run.length > 1 && <Pick label="Business" value={cur!.id} options={run.map((b) => ({ id: b.id, name: b.name }))} onChange={setOpen} />}
      {cur && <Manage key={cur.id} b={cur} others={run.filter((b) => b.id !== cur.id)} />}
      {hold.length > 0 && <Section title="Part-owned" note="You share in what these pay out. Somebody else runs them.">{hold.map((b) => <FirmLine key={b.id} b={b} right={pct(stakeOf(b, me.id))} />)}</Section>}
      <StartFirm first={!firms.length} />
      <BuyIn />
    </>
  );
}

export function FirmLine({ b, right }: { b: Business; right?: React.ReactNode }) {
  const g = store.game!;
  return <Line title={b.name} note={`${SECTORS[b.sector].name}, ${g.settlements[b.settlement].name}. ${plural(b.staff.length, 'employee')}.`} right={right} onClick={() => store.show({ type: 'firm', id: b.id })} />;
}

export const averageProfit = (b: Business, weeks = 13): number => {
  const h = b.history.slice(-weeks);
  return h.length ? h.reduce((s, x) => s + x, 0) / h.length : 0;
};

function Manage({ b, others }: { b: Business; others: Business[] }) {
  const g = store.game!;
  const me = store.me;
  const s = SECTORS[b.sector];
  const l = b.last;
  const hours = ownerHours(g, b);
  const cap = capacityOf(g, b, hours);
  const m = marketFor(g, b.sector, b.settlement);
  const loans = g.loans.filter((x) => !x.closed && x.business === b.id);
  const limit = creditLimit(g, me, 'business');
  const set = (key: 'price' | 'target' | 'marketing' | 'pay' | 'autoStock', value: number): void => void store.send({ type: 'firm.set', firm: b.id, key, value }, true);
  const share = stakeOf(b, me.id);
  const seeking = b.staff.length < b.target;
  const use = cap > 0 ? l.sold / cap : 0;
  return (
    <>
      <Section title={b.name} note={`${s.name} in ${g.settlements[b.settlement].name}, ${b.property === null ? 'run from home' : addressOf(g, g.properties[b.property])}. You own ${pct(share)}.`}>
        <div className="bignum"><span>In the business account</span><b className={b.cash < 0 ? 'bad' : ''}>{cash(b.cash)}</b></div>
        {b.cash < 0 && <p className="note bad">The account is overdrawn. If it stays that way the business fails, and your stake goes with it.</p>}
        <Trend label="Weekly profit" points={b.history.map((y, x) => ({ x, y }))} show={cash} zero />
        <Rows rows={[
          [`Sold ${Math.round(l.sold).toLocaleString('en-GB')} ${s.unit}`, cash(l.revenue)], ['Wages', cash(-l.wages)], ['Materials and stock', cash(-l.inputs)], ['Rent', cash(-l.rent)], ['Running costs and advertising', cash(-l.other)],
          l.interest > 0 && ['Loan interest', cash(-l.interest)], l.tax > 0 && ['Tax', cash(-l.tax)], ['Profit last week', cash(l.profit), 'total'],
        ]} />
        <Meter label="Reputation" value={b.reputation} />
        <Meter label="Quality" value={b.quality} />
        <Meter label="Capacity used" value={use * 100} />
        <p className="note">
          {hours < 5 && b.staff.length === 0 ? 'Nobody is doing the work. Give it hours in your week, or hire.' : use > 0.95 ? `You are selling all you can make. More hands, better equipment or a higher price would all help.` : use < 0.6 ? 'You could serve far more customers than you have. Price, quality and advertising bring them in.' : 'Supply and custom are roughly in balance.'} You put in about {Math.round(hours)} hours.
          {' '}<button type="button" className="link" onClick={() => store.open('week')}>Change your hours</button>
        </p>
      </Section>
      <Section title="Selling">
        <Slide label="Price" value={b.price} min={0.6} max={1.7} step={0.01} show={(v) => `${cash((unitPrice(g, b) / b.price) * v)} (${Math.round(v * 100)}% of the going rate)`} onChange={(v) => set('price', v)} note={`Each one costs you ${cash(unitCost(g, b))} in materials.`} />
        <Slide label="Advertising" value={b.marketing} min={0} max={Math.max(600, Math.round(b.marketing))} step={10} show={(v) => `${cash(v)} a week`} onChange={(v) => set('marketing', v)} />
        <Rows rows={[['Customers want', `${Math.round(m.demand).toLocaleString('en-GB')} ${s.unit} a week${s.local ? ' in town' : ' nationwide'}`], ['All firms together can supply', Math.round(m.supply).toLocaleString('en-GB')], ['You can supply', Math.round(cap).toLocaleString('en-GB')]]} />
      </Section>
      {s.stocked && (
        <Section title="Stock" note={`${Math.round(b.stock).toLocaleString('en-GB')} ${s.unit} on the shelves.`}>
          <label className="check"><input type="checkbox" checked={b.autoStock} onChange={(e) => set('autoStock', e.target.checked ? 1 : 0)} /> Reorder for me each week</label>
          {!b.autoStock && <Amount label={`Order more, at ${cash(unitCost(g, b))} each`} start={Math.round(cap)} max={Math.max(0, b.cash / unitCost(g, b))}>{(v) => <Act onClick={() => store.send({ type: 'firm.stock', firm: b.id, units: v })} blocked={v <= 0 ? 'Enter an amount' : null}>Order for {cash(v * unitCost(g, b))}</Act>}</Amount>}
        </Section>
      )}
      <Section title="Team" note={seeking ? `Looking for ${plural(b.target - b.staff.length, 'more person', 'more people')}. Applicants come from the same job market you do.` : undefined}>
        <Slide label="People you want" value={b.target} min={0} max={Math.max(12, b.staff.length + 6)} onChange={(v) => set('target', v)} note={canStaff(g, b).length ? `Typical wages: ${canStaff(g, b).slice(0, 3).map((r) => `${r.title.toLowerCase()} ${cash(r.wage)}`).join(', ')}.` : undefined} />
        <Slide label="Pay" value={b.pay} min={0.8} max={1.6} step={0.01} show={(v) => `${Math.round(v * 100)}% of the going rate`} onChange={(v) => set('pay', v)} />
        {b.staff.map((i) => {
          const p = g.people[i];
          return <div key={i} className="staff"><PersonLine p={p} note={`${ROLE[p.job!.role].title}. Performance ${Math.round(p.job!.performance)}`} right={cash(p.job!.wage)} /><Sure ask={`Let ${p.first} go?`} onClick={() => store.send({ type: 'firm.dismiss', firm: b.id, person: i })}>Let go</Sure></div>;
        })}
      </Section>
      <Section title="Equipment" note={`Level ${b.equipment} of 12. Better kit raises output and quality, and costs a little to run.`}>
        <Act onClick={() => store.send({ type: 'firm.upgrade', firm: b.id })} cost={cash(upgradeCost(g, b))} blocked={b.equipment >= 12 ? 'Nothing better to buy' : b.cash < upgradeCost(g, b) ? 'The business cannot afford it' : null}>Buy better equipment</Act>
      </Section>
      {b.contracts.length > 0 && <Section title="Contracts" note="Miss deliveries and the client walks away."><Rows rows={b.contracts.map((c) => [`${c.client}: ${Math.round(c.units)} ${s.unit} a week at ${cash(c.price)}`, c.missed ? `Missed ${c.missed}` : `${c.weeksLeft} weeks left`, c.missed ? 'bad' : 'good'])} /></Section>}
      <Section title="Money in and out" note="The business has its own account. Taking money out pays every owner their share, less tax.">
        <Amount label={`Put in, from your ${cash(funds(g, me))}`} start={0} max={funds(g, me)}>{(v) => <Act blocked={v <= 0 ? 'Enter an amount' : v > funds(g, me) ? 'You do not have that much' : null} onClick={() => store.send({ type: 'firm.capital', firm: b.id, amount: v })}>Put in</Act>}</Amount>
        <Amount label="Pay out to owners" start={0} max={b.cash}>{(v) => <Act onClick={() => store.send({ type: 'firm.capital', firm: b.id, amount: -v })} blocked={v <= 0 ? 'Enter an amount' : v > b.cash ? 'More than it has' : null}>Pay out</Act>}</Amount>
        {limit > 0 ? <Amount label={`Borrow, up to ${cash(limit)}`} start={Math.min(limit, 5000 * g.economy.cpi)} max={limit}>{(v) => <Act onClick={() => store.send({ type: 'firm.loan', firm: b.id, amount: v })} blocked={v > limit ? 'More than the bank will lend' : null}>Borrow</Act>}</Amount> : <p className="note">The bank will not lend to you at the moment. Age, credit and proven income all count.</p>}
        {loans.map((x) => <div key={x.id} className="loan"><Rows rows={[[`Loan at ${pct(x.rate, 1)}`, cash(x.balance)], ['A week', cash(x.weekly)]]} /><Act onClick={() => store.send({ type: 'bank.repay', loan: x.id, amount: Math.min(x.balance, Math.max(0, b.cash)) })} blocked={b.cash <= 0 ? 'The account is empty' : null}>Pay back {cash(Math.min(x.balance, Math.max(0, b.cash)))}</Act></div>)}
      </Section>
      <Partners b={b} />
      {others.filter((o) => o.sector === b.sector).length > 0 && (
        <Section title="Merge" note="Fold another of your businesses into this one.">
          {others.filter((o) => o.sector === b.sector).map((o) => <Sure key={o.id} ask={`Fold ${o.name} into ${b.name}?`} blocked={stakeOf(o, me.id) < 0.999 ? `You need to own all of ${o.name}` : null} onClick={() => store.send({ type: 'firm.merge', into: b.id, other: o.id })}>Absorb {o.name}</Sure>)}
        </Section>
      )}
      <Section title="Close it" note="Staff get redundancy pay, debts are settled, and what is left goes to the owners.">
        <Sure ask={`Close ${b.name} for good?`} blocked={share < 0.5 ? 'You need at least half of it' : null} onClick={() => store.send({ type: 'firm.close', firm: b.id })}>Close {b.name}</Sure>
      </Section>
    </>
  );
}

function Partners({ b }: { b: Business }) {
  const g = store.game!;
  const me = store.me;
  const [share, setShare] = useState(0.2);
  const value = firmValue(g, b.id);
  const max = Math.floor((stakeOf(b, me.id) - 0.05) * 20) / 20;
  const known = me.rels.map((i) => ({ r: g.relations[i], p: g.people[otherIn(g.relations[i], me.id)] })).filter((x) => x.p.alive && x.p.player === null && ageOf(g, x.p) >= 18 && x.p.household !== me.household && x.r.warmth > 5)
    .sort((x, y) => y.r.warmth - x.r.warmth).slice(0, 8);
  return (
    <Section title="Partners" note={`The whole business is worth about ${cash(value)}. A partner brings cash, and takes their share of every payout.`}>
      <Rows rows={b.owners.map((o) => [o.owner === me.id ? 'You' : o.owner >= 0 ? fullName(g.people[o.owner]) : 'A trust', pct(o.share)])} />
      {max >= 0.05 && known.length > 0 && (
        <>
          <Slide label="Share to offer" value={Math.min(share, max)} min={0.05} max={max} step={0.05} show={(v) => `${pct(v)} for ${cash(value * v)}`} onChange={setShare} />
          {known.map(({ p }) => <div key={p.id} className="staff"><PersonLine p={p} note={p.job ? ROLE[p.job.role].title : 'No job'} /><Act onClick={() => store.send({ type: 'firm.sellStake', firm: b.id, person: p.id, share: Math.min(share, max) })} blocked={store.player.hoursLeft < 3 ? 'Needs 3 free hours' : null}>Ask</Act></div>)}
        </>
      )}
    </Section>
  );
}

function StartFirm({ first }: { first: boolean }) {
  const g = store.game!;
  const me = store.me;
  const town = settlementOf(g, me).id;
  const [sector, setSector] = useState<SectorId>('food');
  const [name, setName] = useState('');
  const [site, setSite] = useState(-1);
  const [extra, setExtra] = useState(0);
  const s = SECTORS[sector];
  const sites = g.settlements.filter((x) => commutable(g, town, x.id)).flatMap((x) => premisesFor(g, sector, x.id)).slice(0, 25);
  const pick = sites.includes(site) ? site : s.home ? -1 : sites[0] ?? -2;
  const home = pick === -1;
  const cost = pick === -2 ? startupCost(g, sector, false) : startupCost(g, sector, home);
  const m = marketFor(g, sector, town);
  const mine = pick >= 0 && g.properties[pick].owner === me.id;
  const have = funds(g, me);
  const wall = ageOf(g, me) < MIN_AGE ? `You have to be ${MIN_AGE}` : pick === -2 ? 'No premises are free near you' : have < cost + extra ? `You need ${cash(cost + extra)}. You have ${cash(have)}` : store.player.hoursLeft < 8 ? 'Needs 8 free hours this week' : null;
  return (
    <Section title={first ? 'Start a business' : 'Start another business'} note="Half the opening cost goes on fittings and permits. The rest is the business’s first money.">
      <div className="filters">
        <Pick label="Kind" value={sector} options={PRIVATE_SECTORS.map((x) => ({ id: x, name: `${SECTORS[x].name}${SECTORS[x].home ? '' : ' (needs premises)'}` }))} onChange={(v) => { setSector(v); setSite(-1); }} />
        <Pick label="Where" value={pick} options={[...(s.home ? [{ id: -1, name: 'From home' }] : []), ...sites.map((i) => ({ id: i, name: `${addressOf(g, g.properties[i])}${g.properties[i].owner === me.id ? ' (yours)' : `, ${cash(g.properties[i].rent || fairRent(g, g.properties[i]))} a week`}` }))]} onChange={setSite} />
      </div>
      <div className="pick"><label htmlFor="firm-name">Name</label><input id="firm-name" value={name} maxLength={36} placeholder={`${me.last} ${s.name.split(' ')[0]}`} onChange={(e) => setName(e.target.value)} /></div>
      <Slide label="Extra money to start with" value={Math.min(extra, Math.max(0, have - cost))} min={0} max={Math.max(100, Math.floor(have - cost))} step={50} show={cash} onChange={setExtra} />
      <Rows rows={[
        ['Opening cost', cash(cost)], ['What you will sell', `${cap1(s.unit)} at about ${cash(s.unitPrice * g.economy.cpi * m.price)}`], ['Materials', `${pct(s.inputs)} of the price`], ['Skill that matters', `${cap1(s.skill)}, yours is ${Math.round(me.skills[s.skill])}`],
        ['Demand against supply', `${pct(m.demand / Math.max(1, m.supply))}`, m.demand > m.supply ? 'good' : 'bad'], ['Rivals', plural(g.businesses.filter((b) => b.closed === null && b.sector === sector && (!s.local || b.settlement === town)).length, 'firm')],
        !home && pick >= 0 && !mine && ['Rent', `${cash(g.properties[pick].rent || fairRent(g, g.properties[pick]))} a week`],
      ]} />
      <Act kind="main" blocked={wall} onClick={() => { if (store.send({ type: 'firm.start', sector, property: home ? null : pick, name: name.trim(), extra: Math.min(extra, Math.max(0, have - cost)) }).ok) setName(''); }}>Open for {cash(cost + extra)}</Act>
    </Section>
  );
}

function BuyIn() {
  const g = store.game!;
  const me = store.me;
  const [sector, setSector] = useState<SectorId | 'any'>('any');
  const list = g.businesses.filter((b) => b.closed === null && !b.state && !b.listed && stakeOf(b, me.id) === 0 && (sector === 'any' || b.sector === sector)).map((b) => ({ b, v: firmValue(g, b.id) })).sort((x, y) => x.v - y.v);
  return (
    <Section title="Buy into a business" note={ageOf(g, me) < 18 ? 'You can buy shares in a business at 18.' : 'Struggling owners take less. Keen ones want more than it is worth.'}>
      <Pick label="Kind" value={sector} options={[{ id: 'any', name: 'Any' }, ...PRIVATE_SECTORS.map((x) => ({ id: x, name: SECTORS[x].name }))]} onChange={setSector} />
      {list.slice(0, 10).map(({ b, v }) => <FirmLine key={b.id} b={b} right={<>{cash(v)}<small className={averageProfit(b) < 0 ? 'bad' : 'good'}>{cash(averageProfit(b))} a week</small></>} />)}
      {list.length > 10 && <p className="note">Showing the 10 cheapest of {list.length}.</p>}
    </Section>
  );
}
