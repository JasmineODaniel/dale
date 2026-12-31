import { useState } from 'react';
import { store } from '../../app/store';
import { ageOf } from '../../sim/core/query';
import { STATE, type Property, type PropertyKind } from '../../sim/core/types';
import { creditLimit, funds } from '../../sim/systems/finance';
import { addressOf } from '../../sim/systems/property';
import { askingPrice, blockShare, fairRent, isHome, PROPERTY_NAMES, valueOf } from '../../sim/systems/valuation';
import { cash, Line, pct, Pick, plural, Rows, Section } from '../kit';

const KINDS: PropertyKind[] = ['land', 'cottage', 'terrace', 'house', 'villa', 'apartments', 'shop', 'office', 'workshop', 'factory', 'farm'];
export const weeklyRent = (p: Property): number => (isHome(p) ? p.rent * p.tenants.filter((h) => store.game!.households[h].property === p.id && store.game!.households[h].tenure === 'rent').length : p.business !== null ? p.rent : 0);
/** Yearly rent as a share of the price. */
const yieldOf = (p: Property, price: number): number => (p.kind === 'land' ? 0 : (fairRent(store.game!, p) * (p.kind === 'apartments' ? p.units : 1) * 52) / price);

export function PropertyPanel() {
  const g = store.game!;
  const me = store.me;
  const own = g.properties.filter((p) => p.owner === me.id);
  const debt = g.loans.reduce((s, l) => s + (!l.closed && l.borrower === me.id && l.kind === 'mortgage' ? l.balance : 0), 0);
  const [town, setTown] = useState(-1);
  const [kind, setKind] = useState<PropertyKind | 'any'>('any');
  const [sort, setSort] = useState<'price' | 'yield'>('price');
  const have = funds(g, me);
  const reach = ageOf(g, me) < 18 ? 0 : Math.max(have / 1.02, Math.min((have / 0.17), creditLimit(g, me, 'mortgage') / 0.85));
  const [all, setAll] = useState(false);
  const market = g.properties.filter((p) => p.owner !== me.id && p.owner !== STATE && !p.works && p.kind !== 'civic' && (p.ask !== null || p.owner < 0) && (town < 0 || g.districts[p.district].settlement === town) && (kind === 'any' || p.kind === kind))
    .map((p) => ({ p, price: askingPrice(g, p) })).filter((x) => all || !reach || x.price <= reach * 1.05).sort((a, b) => (sort === 'price' ? a.price - b.price : yieldOf(b.p, b.price) - yieldOf(a.p, a.price)));
  return (
    <>
      <Section title="What you own" note={own.length ? undefined : 'Nothing yet. A plot in a poor district is the cheapest way in, and a mortgage needs 15% down and proof of income.'}>
        {own.length > 0 && <Rows rows={[['Buildings and land', cash(own.reduce((s, p) => s + valueOf(g, p), 0))], ['Mortgages', cash(-debt)], ['Rent coming in', `${cash(own.reduce((s, p) => s + weeklyRent(p), 0))} a week`, 'good']]} />}
        {own.map((p) => {
          const b = blockShare(g, p);
          return <Line key={p.id} title={addressOf(g, p)} note={`${p.works ? `Building work, ${p.works.weeks} weeks to go` : isHome(p) ? `${p.tenants.length} of ${plural(p.units, 'home')} lived in` : p.business !== null ? `Let to ${g.businesses[p.business].name}` : p.kind === 'land' ? 'Empty plot' : 'Empty'}. ${b >= 0.5 ? `You hold ${pct(b)} of the block.` : ''}`} right={<>{cash(valueOf(g, p))}<small>{cash(weeklyRent(p))} a week</small></>} onClick={() => store.show({ type: 'property', id: p.id })} />;
        })}
        {own.length > 0 && <p className="note">Own half of a street block and rents there rise 10%. Own all of it and they rise 25%.</p>}
      </Section>
      <Section title="On the market" note={ageOf(g, me) < 18 ? 'You can look now, and buy at 18.' : `With ${cash(have)} in hand and your credit, you could reach about ${cash(reach)}.`}>
        <div className="filters">
          <Pick label="Where" value={town} options={[{ id: -1, name: 'Anywhere' }, ...g.settlements.map((s) => ({ id: s.id, name: s.name }))]} onChange={setTown} />
          <Pick label="Kind" value={kind} options={[{ id: 'any', name: 'Anything' }, ...KINDS.map((k) => ({ id: k, name: PROPERTY_NAMES[k] }))]} onChange={setKind} />
          <Pick label="Order by" value={sort} options={[{ id: 'price', name: 'Price' }, { id: 'yield', name: 'Rent for the money' }]} onChange={setSort} />
        </div>
        {reach > 0 && <label className="check"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Show what is out of reach too</label>}
        {market.slice(0, 16).map(({ p, price }) => <Line key={p.id} title={addressOf(g, p)} note={p.kind === 'land' ? 'Room to build.' : `Standard ${p.level}, repair ${Math.round(p.condition)}.${p.tenants.length ? ' Lived in.' : ''} Rents bring about ${pct(yieldOf(p, price), 1)} a year.`} right={cash(price)} onClick={() => store.show({ type: 'property', id: p.id })} />)}
        {!market.length && <p className="note">Nothing in reach fits that. Tick the box above to see the rest.</p>}
        {market.length > 16 && <p className="note">Showing 16 of {market.length}.</p>}
        <p className="note">You can also press any building in the street and make its owner an offer, whether it is for sale or not.</p>
      </Section>
    </>
  );
}
