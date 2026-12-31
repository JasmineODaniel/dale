import { useState } from 'react';
import { store } from '../../app/store';
import { ageOf, classOf, commutable, districtOf, familyOf, homeOf, relationLabel, relationOf, settlementOf } from '../../sim/core/query';
import { billsOf, freeUnits, playerShare, runsHome } from '../../sim/systems/household';
import { addressOf, ownerName } from '../../sim/systems/property';
import { fairRent, isHome, PROPERTY_NAMES } from '../../sim/systems/valuation';
import { homeSupport } from '../../sim/systems/education';
import { CLASS_NAMES } from '../../sim/data/backgrounds';
import { ROLE } from '../../sim/data/roles';
import { TIERS } from '../../sim/data/geography';
import type { Person } from '../../sim/core/types';
import { Act, Amount, cap1, cash, Line, Meter, PersonLine, Pick, plural, Rows, Section, Slide } from '../kit';

export function occupation(p: Person): string {
  const g = store.game!;
  if (!p.alive) return 'Died';
  if (p.missing) return 'Missing';
  if (p.job) return ROLE[p.job.role].title;
  if (p.edu.now) return p.edu.now.stage === 'university' ? 'Student' : p.edu.now.stage === 'vocational' ? 'Trainee' : 'At school';
  const firm = g.businesses.find((b) => b.closed === null && b.manager === p.id);
  if (firm) return `Runs ${firm.name}`;
  if (p.retired) return 'Retired';
  return ageOf(g, p) < 5 ? 'Not at school yet' : ageOf(g, p) < 16 ? 'Not in school' : 'Out of work';
}

export function HomePanel() {
  const g = store.game!;
  const me = store.me;
  const h = homeOf(g, me);
  const home = h.property === null ? null : g.properties[h.property];
  const bills = billsOf(g, h);
  const mine = runsHome(g, me);
  const age = ageOf(g, me);
  const d = districtOf(g, me);
  return (
    <>
      <Section title={home ? addressOf(g, home) : 'No fixed address'} note={home ? `${PROPERTY_NAMES[home.kind]}, ${h.tenure === 'own' ? 'owned by the household' : `rented from ${ownerName(g, home.owner)}`}. ${settlementOf(g, me).name}, ${TIERS[d.tier].label.toLowerCase()} area.` : 'You are staying in a shelter. Rent somewhere below.'}>
        <Meter label="Safety" value={d.safety} note="Affects burglary and worse" />
        <Meter label="Area" value={d.development} note="Streets, services and shops" />
        {home && <Meter label="Repair" value={home.condition} />}
        {!mine && <Meter label="Support" value={homeSupport(g, me)} note="Adults who care, adults who know the schoolwork, and quiet to work in" />}
        {home && <Act onClick={() => store.show({ type: 'property', id: home.id })}>See the building</Act>}
      </Section>
      <Section title="Who lives here">
        {familyOf(g, h).filter((p) => p.id !== me.id).map((p) => {
          const r = relationOf(g, me.id, p.id);
          return <PersonLine key={p.id} p={p} note={`${cap1(relationLabel(g, me, p, r))}, ${ageOf(g, p)}. ${occupation(p)}`} right={r ? <Warmth v={r.warmth} /> : undefined} />;
        })}
        {h.members.length === 1 && <p className="note">You live alone.</p>}
      </Section>
      <Section title="What it costs" note={mine ? `Your share of the bills is ${Math.round(playerShare(g, h, me) * 100)}%, by earnings.` : 'The adults pay the bills. You can help out with board if you want to.'}>
        <Rows rows={[
          ['Food, clothes and everything else', cash(bills.living)], ['Water, power, phones', cash(bills.utilities)],
          h.tenure === 'rent' && ['Rent', cash(bills.housing)], h.tenure === 'own' && ['Upkeep', cash(bills.upkeep)], ['A week', cash(bills.total), 'total'],
          ['Household income after tax, a week', cash(h.income)], !mine && ['Put by', cash(h.fund)], h.arrears > 0 && ['Behind on bills', plural(Math.ceil(h.arrears), 'week'), 'bad'],
          ['Standing', CLASS_NAMES[classOf(g, h)]],
        ]} />
        {mine ? (
          <Slide label="How you live" value={h.lifestyle} min={0.62} max={3} step={0.02} show={(v) => (v < 0.8 ? 'Counting every coin' : v < 1.05 ? 'Plainly' : v < 1.4 ? 'Comfortably' : v < 2 ? 'Well' : 'Lavishly')} onChange={(v) => store.send({ type: 'home.lifestyle', level: v }, true)} note={`Living costs come to ${cash(bills.living)} a week. Living better lifts everyone’s mood.`} />
        ) : age >= 13 && (
          <Amount key={store.player.keep} label="Board you pay each week" start={store.player.keep}>{(v) => <Act onClick={() => store.send({ type: 'home.keep', amount: v })}>Set</Act>}</Amount>
        )}
      </Section>
      {age >= 18 ? <Moving /> : <Section title="Leaving home"><p className="note">You can get a place of your own at 18.</p></Section>}
    </>
  );
}

export function Warmth({ v }: { v: number }) {
  return <span className={`warmth ${v < -12 ? 'cold' : v > 45 ? 'close' : ''}`} title={`Warmth ${Math.round(v)} out of 100`}><i style={{ width: `${Math.abs(v) / 2}%`, [v < 0 ? 'right' : 'left']: '50%' }} /></span>;
}

function Moving() {
  const g = store.game!;
  const me = store.me;
  const here = settlementOf(g, me);
  const [town, setTown] = useState(here.id);
  const [cap, setCap] = useState(0);
  const home = homeOf(g, me).property;
  const list = g.properties.filter((p) => isHome(p) && p.id !== home && g.districts[p.district].settlement === town && freeUnits(g, p.id) > 0 && (p.owner === me.id || !(p.owner >= 0 && p.ask !== null)))
    .map((p) => ({ p, rent: p.owner === me.id ? 0 : p.rent || fairRent(g, p) })).filter((x) => !cap || x.rent <= cap).sort((a, b) => a.rent - b.rent);
  return (
    <Section title={runsHome(g, me) ? 'Move somewhere else' : 'Get a place of your own'} note={runsHome(g, me) ? 'Everyone in your household moves with you.' : 'Four weeks’ rent up front, and the bills are yours from then on.'}>
      <div className="filters">
        <Pick label="Where" value={town} options={g.settlements.map((s) => ({ id: s.id, name: s.id === here.id ? `${s.name} (here)` : s.name }))} onChange={setTown} />
        <Pick label="Rent" value={cap} options={[{ id: 0, name: 'Any' }, ...[100, 200, 350, 600].map((v) => ({ id: Math.round(v * g.economy.cpi), name: `Up to ${cash(v * g.economy.cpi)}` }))]} onChange={setCap} />
      </div>
      {me.job && !commutable(g, g.businesses[me.job.business].settlement, town) && <p className="note bad">Too far from your job. Moving there would mean giving it up.</p>}
      {list.slice(0, 12).map(({ p, rent }) => (
        <Line key={p.id} title={addressOf(g, p)} note={`${PROPERTY_NAMES[p.kind]}, ${g.districts[p.district].name}. Standard ${p.level} of 5.`} right={rent ? `${cash(rent)} a week` : 'Yours'} onClick={() => store.show({ type: 'property', id: p.id })} />
      ))}
      {!list.length && <p className="note">Nothing to let there at that price. Try another town or wait a few weeks.</p>}
      {list.length > 12 && <p className="note">{list.length - 12} more. Narrow the rent to see them.</p>}
    </Section>
  );
}
