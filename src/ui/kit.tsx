import { useId, useState, type ReactNode } from 'react';
import { store } from '../app/store';
import { money as fmt } from '../sim/core/query';
import type { Id, Person } from '../sim/core/types';
import { ageOf, fullName } from '../sim/core/query';
import { Portrait } from './portrait';

export const cash = (v: number): string => fmt(store.game!, v);
export const pct = (v: number, digits = 0): string => `${(v * 100).toFixed(digits)}%`;
export const cap1 = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
export const plural = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;

export function Section({ title, note, children, aside }: { title: string; note?: ReactNode; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="sec">
      <header>
        <h3>{title}</h3>
        {aside}
      </header>
      {note && <p className="note">{note}</p>}
      {children}
    </section>
  );
}

/** A 0 to 100 reading. `bad` flips the colours, for things such as stress. */
export function Meter({ label, value, bad = false, note }: { label: string; value: number; bad?: boolean; note?: string }) {
  const v = Math.max(0, Math.min(100, value));
  const good = bad ? 100 - v : v;
  return (
    <div className="meter" title={note}>
      <span>{label}</span>
      <div role="meter" aria-label={label} aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100}>
        <i style={{ width: `${v}%` }} className={good < 30 ? 'low' : good < 55 ? 'mid' : ''} />
      </div>
      <b>{Math.round(v)}</b>
    </div>
  );
}

export function Rows({ rows }: { rows: ([ReactNode, ReactNode] | [ReactNode, ReactNode, 'good' | 'bad' | 'total'] | null | undefined | false)[] }) {
  return (
    <dl className="rows">
      {rows.map((r, i) => r && (
        <div key={i} className={r[2]}>
          <dt>{r[0]}</dt>
          <dd>{r[1]}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A button that says why it cannot be pressed instead of silently doing nothing. */
export function Act({ children, onClick, blocked, kind = 'plain', cost }: { children: ReactNode; onClick: () => void; blocked?: string | null; kind?: 'plain' | 'main' | 'risk'; cost?: ReactNode }) {
  return (
    <span className="act">
      <button type="button" className={`btn ${kind}`} disabled={!!blocked} onClick={onClick}>
        {children}
        {cost !== undefined && <small>{cost}</small>}
      </button>
      {blocked && <em>{blocked}</em>}
    </span>
  );
}

/** For steps that cannot be taken back: the first press asks, the second does it. */
export function Sure({ children, ask, onClick, blocked }: { children: ReactNode; ask: string; onClick: () => void; blocked?: string | null }) {
  const [open, setOpen] = useState(false);
  if (!open || blocked) return <Act kind="risk" blocked={blocked} onClick={() => setOpen(true)}>{children}</Act>;
  return (
    <span className="sure">
      <span>{ask}</span>
      <button type="button" className="btn risk" onClick={() => { setOpen(false); onClick(); }}>Yes</button>
      <button type="button" className="btn" onClick={() => setOpen(false)}>No</button>
    </span>
  );
}

export function Slide({ label, value, min, max, step = 1, show, onChange, note }: { label: string; value: number; min: number; max: number; step?: number; show?: (v: number) => ReactNode; onChange: (v: number) => void; note?: ReactNode }) {
  const id = useId();
  return (
    <div className="slide">
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id}>{show ? show(value) : value}</output>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} style={{ '--at': `${((value - min) / Math.max(1e-9, max - min)) * 100}%` } as React.CSSProperties} />
      {note && <p className="note">{note}</p>}
    </div>
  );
}

/** Type an amount, then choose what to do with it. */
export function Amount({ label, start, max, children }: { label: string; start: number; max?: number; children: (v: number) => ReactNode }) {
  const [text, setText] = useState(String(Math.max(0, Math.round(start))));
  const id = useId();
  const v = Math.max(0, Number(text.replace(/[^\d.]/g, '')) || 0);
  return (
    <div className="amount">
      <label htmlFor={id}>{label}</label>
      <div>
        <input id={id} inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} />
        {max !== undefined && <button type="button" className="link" onClick={() => setText(String(Math.floor(Math.max(0, max))))}>All</button>}
        {children(v)}
      </div>
    </div>
  );
}

export function Pick<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; name: string }[]; onChange: (v: T) => void }) {
  const id = useId();
  return (
    <div className="pick">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={String(value)} onChange={(e) => onChange(options.find((o) => String(o.id) === e.target.value)!.id)}>
        {options.map((o) => <option key={String(o.id)} value={String(o.id)}>{o.name}</option>)}
      </select>
    </div>
  );
}

export function Tabs<T extends string>({ value, options, onChange }: { value: T; options: { id: T; name: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="tabs" role="tablist">
      {options.map((o) => <button key={o.id} type="button" role="tab" aria-selected={o.id === value} onClick={() => onChange(o.id)}>{o.name}</button>)}
    </div>
  );
}

export function PersonLine({ p, note, right, onClick, still = false }: { p: Person; note?: ReactNode; right?: ReactNode; onClick?: () => void; still?: boolean }) {
  const g = store.game!;
  const inside = (
    <>
      <Portrait look={p.look} age={ageOf(g, p)} sex={p.sex} size={38} />
      <span><b>{fullName(p)}</b><small>{note ?? `${ageOf(g, p)}`}</small></span>
      {right !== undefined && <span className="right">{right}</span>}
    </>
  );
  if (still) return <div className="line">{inside}</div>;
  return <button type="button" className="line" onClick={onClick ?? (() => store.show({ type: 'person', id: p.id }))}>{inside}</button>;
}
export function Line({ title, note, right, onClick, tone }: { title: ReactNode; note?: ReactNode; right?: ReactNode; onClick: () => void; tone?: string }) {
  return (
    <button type="button" className={`line ${tone ?? ''}`} onClick={onClick}>
      <span><b>{title}</b><small>{note}</small></span>
      {right !== undefined && <span className="right">{right}</span>}
    </button>
  );
}
export const personName = (id: Id): string => fullName(store.game!.people[id]);

/** One series over time. Labels the first, last and extreme values so it can be read without hovering. */
export function Trend({ points, label, show, zero = false, height = 92 }: { points: { x: number; y: number }[]; label: string; show: (y: number) => string; zero?: boolean; height?: number }) {
  const [at, setAt] = useState<number | null>(null);
  if (points.length < 2) return <p className="note">{label}: not enough history yet.</p>;
  const W = 400;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  let lo = Math.min(...ys, ...(zero ? [0] : []));
  let hi = Math.max(...ys, ...(zero ? [0] : []));
  if (hi - lo < 1e-6) [lo, hi] = [lo - 1, hi + 1];
  const X = (x: number): number => ((x - xs[0]) / Math.max(1, xs[xs.length - 1] - xs[0])) * (W - 8) + 4;
  const Y = (y: number): number => height - 8 - ((y - lo) / (hi - lo)) * (height - 16);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join('');
  const cur = points[at ?? points.length - 1];
  return (
    <figure className="trend">
      <figcaption><span>{label}</span><b>{show(cur.y)}</b></figcaption>
      <svg viewBox={`0 0 ${W} ${height}`} role="img" aria-label={`${label}, now ${show(ys[ys.length - 1])}`} onPointerLeave={() => setAt(null)}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const k = (e.clientX - r.left) / r.width;
          setAt(Math.max(0, Math.min(points.length - 1, Math.round(k * (points.length - 1)))));
        }}>
        {zero && lo < 0 && <line x1="0" x2={W} y1={Y(0)} y2={Y(0)} className="axis" />}
        <path d={`${path}L${X(xs[xs.length - 1])} ${height}L4 ${height}Z`} className="area" />
        <path d={path} className="curve" />
        <circle cx={X(cur.x)} cy={Y(cur.y)} r="4" />
      </svg>
      <div className="ends"><span>{show(Math.min(...ys))} low</span><span>{show(Math.max(...ys))} high</span></div>
    </figure>
  );
}
