import { store } from '../../app/store';
import { dateText } from '../../sim/core/time';
import { mood } from '../../sim/systems/economy';
import { cash, pct, Rows, Section, Trend, cap1 } from '../kit';

export function NewsPanel() {
  const g = store.game!;
  const e = g.economy;
  const hist = (k: 'inflation' | 'unemployment' | 'baseRate' | 'property'): { x: number; y: number }[] => e.history.map((h) => ({ x: h.week, y: h[k] }));
  return (
    <>
      <Section title="What happened to you">
        <ol className="diary">{store.player.feed.slice(-40).reverse().map((f, i) => <li key={i} className={f.tone}><time>{dateText(g, f.week)}</time>{f.text}</li>)}</ol>
      </Section>
      <Section title={`${g.config.country} this month`} note={`The economy is ${mood(e).toLowerCase()}. ${e.government.party} is in government.`}>
        <Rows rows={[['Inflation', `${e.inflation.toFixed(1)}%`], ['Out of work', `${e.unemployment.toFixed(1)}%`], ['Interest rate', `${e.baseRate.toFixed(2)}%`], ['Lowest legal wage, a week', cash(e.minWage * e.wageIndex)], ['Income tax above the first slice', pct(e.taxRate)], ['Prices since you began', `${pct(e.cpi - 1)} up`]]} />
        <Trend label="House prices, start is 1" points={hist('property')} show={(v) => v.toFixed(2)} />
        <Trend label="Out of work" points={hist('unemployment')} show={(v) => `${v.toFixed(1)}%`} />
        <Trend label="Inflation" points={hist('inflation')} show={(v) => `${v.toFixed(1)}%`} />
      </Section>
      <Section title="In the papers">
        <ol className="diary">{g.news.slice(-50).reverse().map((f, i) => <li key={i} className={f.tone}><time>{dateText(g, f.week)}</time>{cap1(f.text)}</li>)}</ol>
      </Section>
    </>
  );
}
