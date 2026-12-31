import { useState } from 'react';
import { store, type Detail } from '../../app/store';
import { ageOf, commutable, districtOf, fullName, kinship, relationLabel, relationOf, settlementOf, stakeOf } from '../../sim/core/query';
import { STATE, type Id } from '../../sim/core/types';
import { dateText } from '../../sim/core/time';
import { SECTORS } from '../../sim/data/sectors';
import { ROLE } from '../../sim/data/roles';
import { interactions } from '../../sim/player/actions/social';
import { repairCost } from '../../sim/player/actions/estate';
import { creditLimit, firmValue, funds } from '../../sim/systems/finance';
import { addressOf, DEPOSIT, mortgageTerms, offerOdds, ownerName } from '../../sim/systems/property';
import { askingPrice, blockShare, fairRent, isHome, projectsFor, valueOf } from '../../sim/systems/valuation';
import { freeUnits, runsHome } from '../../sim/systems/household';
import { Act, Amount, cap1, cash, Line, Meter, pct, PersonLine, plural, Rows, Section, Slide, Sure, Trend } from '../kit';
import { Portrait } from '../portrait';
import { averageProfit } from './business';
import { occupation, Warmth } from './home';
import { weeklyRent } from './property';
import { GOALS, Nature } from './you';

export function DetailPanel({ d }: { d: Detail }) {
  if (d.type === 'person') return <PersonDetail key={d.id} id={d.id} />;
  return d.type === 'property' ? <PropertyDetail key={d.id} id={d.id} /> : <FirmDetail key={d.id} id={d.id} />;
}

function PersonDetail({ id }: { id: Id }) {
  const g = store.game!;
  const me = store.me;
  const p = g.people[id];
  const r = relationOf(g, me.id, id);
  const self = id === me.id;
  const known = self || kinship(g, me, p) !== null || (r?.warmth ?? 0) > 25;
  const h = g.households[p.household];
  const list = self || !p.alive || p.missing ? [] : interactions(store.act, p);
  const kin = [...p.parents, ...(p.spouse !== null ? [p.spouse] : []), ...p.children].filter((x) => x !== me.id);
  return (
    <>
      <div className="bearer">
        <Portrait look={p.look} age={ageOf(g, p)} sex={p.sex} size={96} sad={p.health.mind < 35} />
        <div>
          <h3>{fullName(p)}</h3>
          <p>{p.alive ? `${ageOf(g, p)}, of ${districtOf(g, p).name}` : `Died at ${ageOf(g, p)}, of ${p.cause}`}</p>
          <p>{self ? 'This is you' : cap1(relationLabel(g, me, p, r))}. {p.alive && occupation(p)}{p.job && <> at <button type="button" className="link" onClick={() => store.show({ type: 'firm', id: p.job!.business })}>{g.businesses[p.job.business].name}</button></>}.</p>
        </div>
      </div>
      {r && !self && (
        <Section title="Between you">
          <div className="between"><span>Warmth</span><Warmth v={r.warmth} /></div>
          <Meter label="Trust" value={r.trust} />
          {(r.romance > 0 || r.dating) && <Meter label="Romance" value={r.romance} />}
          {r.estranged && <p className="note bad">You are not speaking.</p>}
        </Section>
      )}
      {!self && p.alive && (
        <Section title="Spend time" note={p.missing ? `${p.first} is missing.` : `${plural(Math.floor(store.player.hoursLeft), 'free hour')} left this week.`}>
          <div className="acts">
            {list.map((i) => {
              const cost = [i.hours ? plural(i.hours, 'hour') : '', i.cost ? cash(i.cost) : ''].filter(Boolean).join(', ');
              const go = (): void => void store.send({ type: 'interact', person: id, kind: i.id });
              return ['divorce', 'split'].includes(i.id) ? <Sure key={i.id} ask="Are you sure?" onClick={go} blocked={i.blocked}>{i.label}</Sure> : <Act key={i.id} onClick={go} blocked={i.blocked} cost={cost}>{i.label}</Act>;
            })}
          </div>
          {r && !p.missing && ageOf(g, me) >= 13 && <Amount label={`Give ${p.first} money`} start={0} max={Math.max(0, me.cash)}>{(v) => <Act onClick={() => store.send({ type: 'give', person: id, amount: v })} blocked={v <= 0 ? 'Enter an amount' : v > funds(g, me) ? 'You do not have that much' : null}>Give</Act>}</Amount>}
        </Section>
      )}
      {known ? (
        <>
          <Section title="What they are like" note={`${GOALS[p.goal]}.`}><Nature p={p} /></Section>
          {p.alive && <Section title="How they are"><Meter label="Health" value={p.health.body} /><Meter label="Mood" value={p.health.mind} /><Meter label="Stress" value={p.health.stress} bad /></Section>}
        </>
      ) : <p className="note">You do not know them well enough to say what they are like.</p>}
      {kin.length > 0 && <Section title="Their family">{kin.map((x) => <PersonLine key={x} p={g.people[x]} note={`${cap1(kinship(g, p, g.people[x]) ?? 'family')}${g.people[x].alive ? `, ${ageOf(g, g.people[x])}` : ', died'}`} />)}</Section>}
      {known && p.diary.length > 0 && <Section title="Lately"><ol className="diary">{p.diary.slice(-12).reverse().map((x, i) => <li key={i} className={x.tone}><time>{dateText(g, x.week)}</time>{x.text}</li>)}</ol></Section>}
      {p.alive && h.property !== null && <Act onClick={() => store.lookAt(h.property!)}>See where {self ? 'you live' : 'they live'}</Act>}
    </>
  );
}

function PropertyDetail({ id }: { id: Id }) {
  const g = store.game!;
  const me = store.me;
  const p = g.properties[id];
  const d = g.districts[p.district];
  const mine = p.owner === me.id;
  const inst = p.institution === null ? null : g.institutions[p.institution];
  const firm = p.business === null ? null : g.businesses[p.business];
  const share = blockShare(g, p, me.id);
  const homes = p.tenants.map((t) => g.households[t]);
  const age = ageOf(g, me);
  const live = g.households[me.household].property === id;
  if (inst) {
    const staff = g.businesses[inst.business].staff.length;
    const school = ['primary', 'secondary', 'vocational', 'university'].includes(inst.kind);
    const pupils = school ? g.people.filter((q) => q.alive && q.edu.now?.school === inst.id).length : 0;
    return (
      <Section title={inst.name} note={`${d.name}, ${g.settlements[d.settlement].name}. ${inst.state ? 'Run by the state' : 'Private'}.`}>
        <Meter label="Quality" value={inst.quality} />
        <Rows rows={[['Staff', String(staff)], school && ['Students', String(pupils)], school && ['Fees', inst.fee * g.economy.cpi > 0.5 ? `${cash(inst.fee * g.economy.cpi)} a week in term` : 'None'], inst.entry > 0 && ['Entry mark', String(inst.entry)]]} />
        <div className="acts">
          {school && <Act onClick={() => store.open('school')}>Places and fees</Act>}
          {(inst.kind === 'hospital' || inst.kind === 'clinic') && <Act onClick={() => store.open('health')}>Your health</Act>}
          {inst.kind === 'bank' && <Act onClick={() => store.open('money')}>Your money</Act>}
          <Act onClick={() => store.show({ type: 'firm', id: inst.business })}>Who works here</Act>
        </div>
      </Section>
    );
  }
  if (p.owner === STATE) return <Section title={p.kind === 'land' ? `${d.name} Park` : addressOf(g, p)} note="Public land. The state is not selling it."><Meter label="Safety here" value={d.safety} /></Section>;
  return (
    <>
      <Section title={addressOf(g, p)} note={`${g.settlements[d.settlement].name}. Owned by ${mine ? 'you' : ownerName(g, p.owner)}.${p.ask !== null ? ' For sale.' : ''}`} aside={<button type="button" className="link" onClick={() => store.lookAt(id)}>Show me</button>}>
        {p.works && <p className="note good">Building work under way: {plural(p.works.weeks, 'week')} to go.</p>}
        <Rows rows={[['Worth about', cash(valueOf(g, p))], p.kind !== 'land' && ['Standard', `${p.level} of 5`], p.kind === 'apartments' && ['Flats', `${p.tenants.length} of ${p.units} lived in`], p.kind !== 'land' && ['Fair rent', `${cash(fairRent(g, p))} a week${p.units > 1 ? ' each' : ''}`], p.rent > 0 && p.kind !== 'land' && ['Rent asked', `${cash(p.rent)} a week`], share > 0 && ['Your share of this block', pct(share)]]} />
        {p.kind !== 'land' && <Meter label="Repair" value={p.condition} />}
        {firm && <Line title={firm.name} note={SECTORS[firm.sector].name} right="Look" onClick={() => store.show({ type: 'firm', id: firm.id })} />}
      </Section>
      {mine && <Landlord id={id} />}
      {!mine && <Offer id={id} />}
      {isHome(p) && !live && age >= 18 && (() => {
        const rent = p.rent || fairRent(g, p);
        const wall = freeUnits(g, id) < 1 ? 'Occupied' : !mine && p.owner >= 0 && p.ask !== null ? 'For sale, not to let' : !mine && funds(g, me) < rent * 4 ? `Needs ${cash(rent * 4)} up front` : null;
        const far = me.job && !commutable(g, g.businesses[me.job.business].settlement, d.settlement);
        return <Section title="Live here" note={mine ? 'It is yours, so there is no rent.' : `${cash(rent)} a week, with four weeks in advance.`}><Sure ask={`${runsHome(g, me) ? 'Move the household here?' : 'Leave home and move here?'}${far ? ' You would lose your job.' : ''}`} blocked={wall} onClick={() => store.send({ type: 'home.move', property: id })}>Move in</Sure></Section>;
      })()}
      {homes.length > 0 && <Section title="Who lives here">{homes.flatMap((h) => h.members).map((i) => g.people[i]).filter((q) => q.alive).slice(0, 24).map((q) => <PersonLine key={q.id} p={q} note={`${ageOf(g, q)}. ${occupation(q)}`} />)}</Section>}
    </>
  );
}

function Offer({ id }: { id: Id }) {
  const g = store.game!;
  const me = store.me;
  const p = g.properties[id];
  const ask = askingPrice(g, p);
  const [k, setK] = useState(1);
  const [mortgage, setMortgage] = useState(true);
  const offer = Math.round((ask * k) / 100) * 100;
  const down = (mortgage ? offer * DEPOSIT : offer) + offer * 0.02;
  const borrow = offer * (1 - DEPOSIT);
  const cap = creditLimit(g, me, 'mortgage');
  const odds = offerOdds(g, me, p, offer);
  const wall = ageOf(g, me) < 18 ? 'You can buy property at 18' : p.works ? 'It is a building site' : (store.player.cooldown[`offer:${id}`] ?? -99) > g.week - 3 ? 'They have only just heard from you' : funds(g, me) < down ? `You need ${cash(down)} in hand` : mortgage && cap < borrow ? `The bank would lend you ${cash(cap)}` : store.player.hoursLeft < 3 ? 'Needs 3 free hours' : null;
  return (
    <Section title="Make an offer" note={p.ask !== null ? `They are asking ${cash(p.ask)}.` : p.owner >= 0 ? 'It is not on the market, so they will want more than it is worth.' : `The asking price is ${cash(ask)}.`}>
      <Slide label="Your offer" value={k} min={0.7} max={1.4} step={0.01} show={() => cash(offer)} onChange={setK} note={odds > 0.85 ? 'They would almost certainly say yes.' : odds > 0.5 ? 'They might well say yes.' : odds > 0.15 ? 'They would probably say no.' : 'They would not take it seriously.'} />
      <label className="check"><input type="checkbox" checked={mortgage} onChange={(e) => setMortgage(e.target.checked)} /> With a mortgage over 25 years</label>
      <Rows rows={[['Needed now, with fees', cash(down)], mortgage && ['Borrowed', cash(borrow)], mortgage && ['Repayments', `${cash(mortgageTerms(g, me, borrow).weekly)} a week at ${pct(mortgageTerms(g, me, borrow).rate, 1)}`]]} />
      <Act kind="main" blocked={wall} cost="3 hours" onClick={() => store.send({ type: 'property.buy', property: id, offer, mortgage })}>Offer {cash(offer)}</Act>
    </Section>
  );
}

function Landlord({ id }: { id: Id }) {
  const g = store.game!;
  const p = g.properties[id];
  const have = funds(g, store.me);
  const value = valueOf(g, p);
  const mortgage = g.loans.find((l) => !l.closed && l.property === id);
  const projects = projectsFor(g, p);
  const fair = fairRent(g, p);
  return (
    <>
      <Section title="As the owner">
        <Rows rows={[p.kind !== 'land' && ['Rent coming in', `${cash(weeklyRent(p))} a week`, 'good'], mortgage && ['Mortgage left', cash(mortgage.balance)], mortgage && ['Repayments', `${cash(mortgage.weekly)} a week`]]} />
        {p.kind !== 'land' && <Slide label="Rent" value={p.rent} min={0} max={Math.max(Math.round(fair * 1.6), p.rent)} show={(v) => `${cash(v)} a week${p.units > 1 ? ' each' : ''}`} onChange={(v) => store.send({ type: 'property.rent', property: id, rent: v }, true)} note={p.rent > fair * 1.1 ? 'Above what the street will bear. Tenants will leave.' : p.rent < fair * 0.85 ? 'A bargain. Tenants will stay.' : 'About right for the street.'} />}
        <div className="acts">
          {p.kind !== 'land' && <Act onClick={() => store.send({ type: 'property.repair', property: id })} cost={cash(repairCost(store.act, id))} blocked={p.condition > 96 ? 'In excellent repair' : have < repairCost(store.act, id) ? 'You cannot afford it' : null}>Repair everything</Act>}
        </div>
        {p.ask === null ? <Amount label="Put it up for sale at" start={value * 1.04}>{(v) => <Act onClick={() => store.send({ type: 'property.list', property: id, ask: v })} blocked={v < 1000 ? 'Too low' : null}>List it</Act>}</Amount>
          : <><p className="note">For sale at {cash(p.ask)}. {p.ask > value * 1.1 ? 'That is a lot to ask.' : 'Buyers look every month.'}</p><Act onClick={() => store.send({ type: 'property.list', property: id, ask: null })}>Take it off the market</Act></>}
      </Section>
      {projects.length > 0 && !p.works && (
        <Section title="Build" note={p.kind === 'land' ? 'What stands here is up to you.' : undefined}>
          <ul className="cards">{projects.map((x, i) => (
            <li key={x.label}>
              <h4>{x.label} <b>{cash(x.cost)}</b></h4>
              <p>{plural(x.weeks, 'week')} of work. Worth about {cash(valueOf(g, { ...p, kind: x.to, units: x.units, level: x.level, condition: 100 }))} when finished.</p>
              <Sure ask={`Spend ${cash(x.cost)}?`} blocked={have < x.cost ? 'You cannot afford it' : p.tenants.length && x.to !== p.kind ? 'Somebody lives there' : null} onClick={() => store.send({ type: 'property.develop', property: id, project: i })}>Start work</Sure>
            </li>
          ))}</ul>
        </Section>
      )}
    </>
  );
}

function FirmDetail({ id }: { id: Id }) {
  const g = store.game!;
  const me = store.me;
  const b = g.businesses[id];
  const s = SECTORS[b.sector];
  const share = stakeOf(b, me.id);
  const seller = b.owners.filter((o) => o.owner !== me.id).sort((x, y) => y.share - x.share)[0];
  const value = firmValue(g, id);
  const posts = g.vacancies.filter((v) => v.business === id);
  const [part, setPart] = useState(1);
  const [k, setK] = useState(1.2);
  const take = Math.min(part, seller?.share ?? 0);
  const offer = Math.round((value * take * k) / 10) * 10;
  return (
    <>
      <Section title={b.name} note={`${b.state ? 'Public service' : s.name}, ${g.settlements[b.settlement].name}. ${b.closed !== null ? `Closed in ${dateText(g, b.closed)}.` : `Founded ${b.founded <= 0 ? 'before your time' : dateText(g, b.founded)}.`}`} aside={b.property !== null ? <button type="button" className="link" onClick={() => store.lookAt(b.property!)}>Show me</button> : undefined}>
        {!b.state && b.closed === null && (
          <>
            <Rows rows={[['Worth about', cash(value)], ['Employees', String(b.staff.length)], ['Average profit', `${cash(averageProfit(b))} a week`, averageProfit(b) < 0 ? 'bad' : 'good'], b.listed ? ['On the exchange', `${g.config.currency.symbol}${b.sharePrice.toFixed(2)} a share`] : ['Owned by', b.owners.map((o) => `${o.owner === me.id ? 'you' : o.owner >= 0 ? fullName(g.people[o.owner]) : 'a trust'} ${pct(o.share)}`).join(', ')]]} />
            <Meter label="Reputation" value={b.reputation} /><Meter label="Quality" value={b.quality} />
            <Trend label="Weekly profit" points={b.history.map((y, x) => ({ x, y }))} show={cash} zero />
          </>
        )}
        {b.manager === me.id && b.closed === null && <Act onClick={() => store.open('business')}>Run it</Act>}
      </Section>
      {posts.length > 0 && <Section title="Hiring" note={`${posts.map((v) => `${ROLE[v.role].title} at ${cash(v.wage)}`).join('. ')}.`}><Act onClick={() => store.open('work')}>See vacancies</Act></Section>}
      {!b.state && !b.listed && b.closed === null && seller && share < 0.999 && (
        <Section title={share ? 'Buy more of it' : 'Buy into it'} note={`${seller.owner >= 0 ? fullName(g.people[seller.owner]) : 'A trust'} holds ${pct(seller.share)}. More than half makes you the one who runs it.`}>
          <Slide label="Share" value={take} min={0.05} max={Math.max(0.05, seller.share)} step={0.05} show={(v) => pct(v)} onChange={setPart} />
          <Slide label="Your offer" value={k} min={0.6} max={2} step={0.02} show={() => cash(offer)} onChange={setK} note={`That share is worth about ${cash(value * take)}. Owners rarely sell without something on top.`} />
          <Act kind="main" cost="4 hours" blocked={ageOf(g, me) < 18 ? 'From 18' : funds(g, me) < offer ? `You have ${cash(funds(g, me))}` : store.player.hoursLeft < 4 ? 'Needs 4 free hours' : null} onClick={() => store.send({ type: 'firm.buyStake', firm: id, share: take, offer })}>Offer {cash(offer)}</Act>
        </Section>
      )}
      {b.listed && <Act onClick={() => store.open('money')}>Buy or sell shares</Act>}
      {b.staff.length > 0 && b.closed === null && <Section title="Who works there">{b.staff.slice(0, 20).map((i) => <PersonLine key={i} p={g.people[i]} note={g.people[i].job ? ROLE[g.people[i].job!.role].title : ''} />)}{b.staff.length > 20 && <p className="note">And {b.staff.length - 20} more.</p>}</Section>}
      {b.staff.length > 0 && settlementOf(g, me).id === b.settlement && <p className="note">Local to you.</p>}
    </>
  );
}
