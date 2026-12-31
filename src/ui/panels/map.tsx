import { useState } from 'react';
import { store } from '../../app/store';
import { classOf, commutable, settlementOf } from '../../sim/core/query';
import { TIERS } from '../../sim/data/geography';
import { SECTORS } from '../../sim/data/sectors';
import { CLASS_NAMES } from '../../sim/data/backgrounds';
import { CLASSES, STATE } from '../../sim/core/types';
import { Act, cap1, cash, Line, Meter, plural, Rows, Section } from '../kit';

const COAST = 'M0 0H22C21 8 13 12 14 19C15 26 9 28 9 34C9 41 16 44 15 51C14 57 11 61 14 67C17 73 22 76 20 84C19 91 25 95 26 100H0Z';

export function MapPanel() {
  const g = store.game!;
  const here = settlementOf(g, store.me).id;
  const [sel, setSel] = useState(g.districts[store.district].settlement);
  const s = g.settlements[sel];
  const owned = new Set(g.properties.filter((p) => p.owner === store.me.id).map((p) => g.districts[p.district].settlement));
  const pop = (id: number): number => g.households.reduce((n, h) => n + (!h.ended && h.property !== null && g.districts[g.properties[h.property].district].settlement === id ? h.members.length : 0), 0);
  const homes = g.households.filter((h) => !h.ended && h.property !== null && g.districts[g.properties[h.property].district].settlement === sel);
  const spread = CLASSES.map((c) => ({ c, n: homes.filter((h) => classOf(g, h) === c).length }));
  return (
    <>
      <div className="atlas">
        <svg viewBox="0 0 100 100" role="group" aria-label={`Map of ${g.config.country}`}>
          <rect width="100" height="100" className="land" />
          {[0, 1, 2, 3].map((i) => <path key={i} d={COAST} className="shore" style={{ strokeWidth: 9 - i * 2.4, opacity: 0.16 + i * 0.1 }} />)}
          <path d={COAST} className="sea" />
          <path d="M92 12C80 20 76 27 66 31C57 35 55 42 48 46C40 50 30 54 14 57" className="river" />
          {[[74, 12], [80, 17], [86, 9], [90, 20], [69, 19], [83, 26], [94, 30]].map(([x, y], i) => <path key={i} d={`M${x - 4} ${y + 4}L${x} ${y - 3}L${x + 4} ${y + 4}M${x} ${y - 3}l1.4 3.4l-1 1.6`} className="hill" />)}
          {g.settlements.map((a) => g.settlements.filter((b) => b.id > a.id && commutable(g, a.id, b.id)).map((b) => <line key={`${a.id}-${b.id}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="road" />))}
          {g.settlements.map((t) => (
            <g key={t.id} className={`town ${t.id === sel ? 'on' : ''}`} role="button" tabIndex={0} aria-label={t.name} aria-pressed={t.id === sel} onClick={() => setSel(t.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(t.id); } }}>
              <circle cx={t.x} cy={t.y} r="6.5" className="hit" />
              {t.kind === 'city' ? <rect x={t.x - 2.1} y={t.y - 2.1} width="4.2" height="4.2" /> : <circle cx={t.x} cy={t.y} r={t.kind === 'town' ? 1.8 : 1.2} />}
              {t.id === here && <circle cx={t.x} cy={t.y} r="3.9" className="here" />}
              {owned.has(t.id) && <circle cx={t.x + 3} cy={t.y - 2.8} r="1.1" className="mine" />}
              <text x={t.x} y={t.y + 6.4}>{t.name}</text>
            </g>
          ))}
        </svg>
        <p className="note">Ringed: where you live.{owned.size ? ' Gold dot: you own property there.' : ''} Roads join places close enough to travel daily for work or school.</p>
      </div>
      <Section title={s.name} note={s.blurb}>
        <Rows rows={[['Kind', cap1(s.kind)], ['People', pop(sel).toLocaleString('en-GB')], ['Known for', SECTORS[s.specialty].name], ['Businesses', String(g.businesses.filter((b) => b.closed === null && !b.state && b.settlement === sel).length)], ['Posts open', String(g.vacancies.filter((v) => g.businesses[v.business].settlement === sel).length)]]} />
        <div className="spread" role="img" aria-label="Households by class">{spread.filter((x) => x.n).map((x) => <i key={x.c} data-c={x.c} style={{ flexGrow: x.n }} title={`${CLASS_NAMES[x.c]}: ${plural(x.n, 'household')}`} />)}</div>
        <p className="note">{spread.filter((x) => x.n).map((x) => `${CLASS_NAMES[x.c]} ${x.n}`).join(', ')}.</p>
      </Section>
      <Section title="Neighbourhoods" note="Choose one to see it.">
        {s.districts.map((i) => {
          const d = g.districts[i];
          return (
            <div key={i} className={store.district === i ? 'open' : ''}>
              <Line title={d.name} note={`${TIERS[d.tier].label}. ${plural(d.properties.filter((p) => g.properties[p].kind !== 'civic' && g.properties[p].owner !== STATE && (g.properties[p].ask !== null || g.properties[p].owner < 0)).length, 'building')} for sale.`} right={store.district === i ? 'Showing' : 'Go'} onClick={() => store.visit(i)} />
              {store.district === i && <div className="dealing"><Meter label="Safety" value={d.safety} /><Meter label="Services" value={d.development} /><Rows rows={[['Prices against the average', `${Math.round(d.priceIndex * 100)}%`], ['Typical house', cash(205000 * d.priceIndex * g.economy.propertyIndex)]]} /></div>}
            </div>
          );
        })}
        <Act onClick={() => { store.goHome(); store.changed(); }}>Back to where I live</Act>
      </Section>
    </>
  );
}
