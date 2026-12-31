import { useEffect, useRef } from 'react';
import { store, useStore, type PanelId } from '../app/store';
import { ageOf, districtOf, fullName, settlementOf } from '../sim/core/query';
import { monthName, weekOfYear, yearOf } from '../sim/core/time';
import { openEvents, viewEvent } from '../sim/events/engine';
import { mood } from '../sim/systems/economy';
import { cash, plural } from './kit';
import { Icon } from './icons';
import { Portrait } from './portrait';
import { Street } from './street';
import { Ending } from './ending';
import { WeekPanel } from './panels/week';
import { YouPanel } from './panels/you';
import { HomePanel } from './panels/home';
import { SchoolPanel } from './panels/school';
import { WorkPanel } from './panels/work';
import { BusinessPanel } from './panels/business';
import { PropertyPanel } from './panels/property';
import { MoneyPanel } from './panels/money';
import { HealthPanel } from './panels/health';
import { PeoplePanel } from './panels/people';
import { MapPanel } from './panels/map';
import { NewsPanel } from './panels/news';
import { MenuPanel } from './panels/menu';
import { DetailPanel } from './panels/detail';

const PANELS: { id: PanelId; name: string; title: string; view: () => React.ReactNode }[] = [
  { id: 'week', name: 'Week', title: 'Your week', view: () => <WeekPanel /> },
  { id: 'you', name: 'You', title: 'You', view: () => <YouPanel /> },
  { id: 'home', name: 'Home', title: 'Household', view: () => <HomePanel /> },
  { id: 'school', name: 'School', title: 'Education', view: () => <SchoolPanel /> },
  { id: 'work', name: 'Work', title: 'Work', view: () => <WorkPanel /> },
  { id: 'business', name: 'Business', title: 'Business', view: () => <BusinessPanel /> },
  { id: 'property', name: 'Property', title: 'Property', view: () => <PropertyPanel /> },
  { id: 'money', name: 'Money', title: 'Money', view: () => <MoneyPanel /> },
  { id: 'health', name: 'Health', title: 'Health', view: () => <HealthPanel /> },
  { id: 'people', name: 'People', title: 'People', view: () => <PeoplePanel /> },
  { id: 'map', name: 'Map', title: 'Map', view: () => <MapPanel /> },
  { id: 'news', name: 'News', title: 'News', view: () => <NewsPanel /> },
  { id: 'menu', name: 'Menu', title: 'Menu', view: () => <MenuPanel /> },
];
const DETAIL = { person: 'Person', property: 'Building', firm: 'Business' };
const SPEEDS = ['Pause', 'A week every seven seconds', 'Fast', 'Very fast'];

export function Play() {
  const s = useStore();
  useKeys();
  if (s.player.over) return <><Street /><Ending /></>;
  return (
    <div className={`play ${s.panel || s.trail.length ? 'with-drawer' : ''}`}>
      <Street />
      <Bearer />
      <Clock />
      <nav className="tabs-edge" aria-label="Pages">
        {PANELS.map((p) => (
          <button key={p.id} type="button" aria-pressed={s.panel === p.id && !s.trail.length} onClick={() => store.open(p.id)}>
            <Icon id={p.id} /><span>{p.name}</span>
          </button>
        ))}
      </nav>
      <Drawer />
      <Letter />
    </div>
  );
}

function useKeys(): void {
  useEffect(() => {
    const f = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement;
      if (t.closest('input, select, textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === ' ' && !t.closest('button')) { e.preventDefault(); store.setSpeed(store.speed ? 0 : 1); }
      else if (['1', '2', '3'].includes(e.key) && !store.waiting()) store.setSpeed(Number(e.key));
      else if (e.key === 'Escape') store.trail.length ? store.back() : store.close();
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, []);
}

/** The identity card in the corner: who you are, and the readings that matter most. */
function Bearer() {
  const g = store.game!;
  const me = store.me;
  const d = districtOf(g, me);
  const dials: [string, number, boolean][] = [['Body', me.health.body, false], ['Mood', me.health.mind, false], ['Stress', me.health.stress, true]];
  return (
    <div className="card-id">
      <button type="button" onClick={() => store.open('you')} aria-label="About you"><Portrait look={me.look} age={ageOf(g, me)} sex={me.sex} size={64} sad={me.health.mind < 35} /></button>
      <div>
        <h1>{fullName(me)}</h1>
        <p>{ageOf(g, me)}, {d.name}, {settlementOf(g, me).name}</p>
        <ul>{dials.map(([n, v, bad]) => <li key={n} className={(bad ? 100 - v : v) < 30 ? 'low' : (bad ? 100 - v : v) < 55 ? 'mid' : ''}><span>{n}</span><i><b style={{ height: `${v}%` }} /></i></li>)}</ul>
      </div>
      <button type="button" className="purse" onClick={() => store.open('money')}><span>In hand</span><b>{cash(me.cash + me.savings)}</b></button>
      {g.players.filter((p) => !p.over).length > 1 && <p className="turn">{store.player.name}’s turn</p>}
    </div>
  );
}

function Clock() {
  const s = store;
  const g = s.game!;
  const put = openEvents(g, s.player).filter((e) => s.later.has(e.id)).length;
  return (
    <div className="clock">
      <div>
        <b>{monthName(g.week)} {yearOf(g)}</b>
        <span>{s.speed === 0 && !s.waiting() ? 'Paused. Press play when you are ready' : `Week ${weekOfYear(g.week) + 1}. The economy is ${mood(g.economy).toLowerCase()}`}</span>
      </div>
      <div className="speeds" role="group" aria-label="Speed">
        {SPEEDS.map((n, i) => (
          <button key={n} type="button" aria-label={n} title={`${n}${i ? ` (${i})` : ' (space)'}`} aria-pressed={s.speed === i} onClick={() => store.setSpeed(i)}>
            {i === 0 ? <svg viewBox="0 0 16 16" width="14" height="14"><path d="M3.500 2.500h3v11h-3zM9.500 2.500h3v11h-3z" fill="currentColor" /></svg> : <svg viewBox={`0 0 ${6 + i * 6} 16`} width={5 + i * 6} height="14">{Array.from({ length: i }, (_, k) => <path key={k} d={`M${1 + k * 6} 2.500l8 5.500-8 5.500z`} fill="currentColor" />)}</svg>}
          </button>
        ))}
        <button type="button" className="one" title="Live one week" disabled={s.speed > 0 || s.waiting()} onClick={() => store.week()}>Next week</button>
      </div>
      {put > 0 && <button type="button" className="put-off" onClick={() => store.bringBack()}>{plural(put, 'decision')} waiting</button>}
    </div>
  );
}

function Drawer() {
  const s = store;
  const top = s.trail[s.trail.length - 1];
  const panel = PANELS.find((p) => p.id === s.panel);
  const body = useRef<HTMLDivElement>(null);
  const key = top ? `${top.type}${top.id}` : (panel?.id ?? '');
  useEffect(() => { body.current?.scrollTo(0, 0); }, [key]);
  if (!top && !panel) return null;
  return (
    <aside className="drawer" aria-label={top ? DETAIL[top.type] : panel!.title}>
      <header>
        <Guilloche />
        <h2>{top ? DETAIL[top.type] : panel!.title}</h2>
        <div>
          {top && (s.trail.length > 1 || panel) && <button type="button" onClick={() => store.back()}>Back</button>}
          <button type="button" onClick={() => store.close()}>Close</button>
        </div>
      </header>
      <div ref={body} className="body" key={key}>{top ? <DetailPanel d={top} /> : panel!.view()}</div>
    </aside>
  );
}

/** Fine interlaced lines, as on the edge of a banknote. */
export function Guilloche() {
  const line = (k: number): string => Array.from({ length: 61 }, (_, i) => `${i ? 'L' : 'M'}${i * 10} ${(32 + Math.sin(i * 0.42 + k * 0.5) * (11 + 9 * Math.sin(i * 0.11 + k)) + k * 1.2).toFixed(1)}`).join('');
  return <svg className="guilloche" viewBox="0 0 600 64" preserveAspectRatio="none" aria-hidden="true">{Array.from({ length: 11 }, (_, k) => <path key={k} d={line(k)} />)}</svg>;
}

export function Toasts() {
  return <div className="toasts" role="status">{store.toasts.map((t) => <p key={t.key} className={t.tone}>{t.text}</p>)}</div>;
}

/** Something has happened and wants an answer. */
function Letter() {
  const g = store.game!;
  const ref = useRef<HTMLDivElement>(null);
  const ask = store.pending();
  const id = store.outcome ? -1 : ask?.event;
  useEffect(() => { ref.current?.focus(); }, [id]);
  if (store.outcome) {
    return (
      <div className="veil">
        <div className="letter done" role="dialog" aria-modal="true" aria-label={store.outcome.title} tabIndex={-1} ref={ref}>
          <h2>{store.outcome.title}</h2>
          <p>{store.outcome.text}</p>
          <button type="button" className="btn main" onClick={() => store.dismissOutcome()}>Carry on</button>
        </div>
      </div>
    );
  }
  if (!ask || ask.seat !== store.seat) return null;
  const e = store.player.events.find((x) => x.id === ask.event)!;
  const v = viewEvent(g, store.player, e);
  const left = 6 - (g.week - e.week);
  return (
    <div className="veil">
      <div className={`letter ${v.mood}`} role="dialog" aria-modal="true" aria-label={v.title} tabIndex={-1} ref={ref}>
        <span className="postmark" aria-hidden="true"><b>{monthName(e.week).slice(0, 3)}</b>{yearOf(g, e.week)}</span>
        <h2>{v.title}</h2>
        <p>{v.text}</p>
        <ul>
          {v.choices.map((c) => (
            <li key={c.id}>
              <button type="button" disabled={!!c.blocked} onClick={() => store.choose(e.id, v.title, c.id)}><b>{c.label}</b>{(c.blocked || c.hint) && <small>{c.blocked || c.hint}</small>}</button>
            </li>
          ))}
        </ul>
        {left > 1 && <button type="button" className="link" onClick={() => store.putOff(e.id)}>Decide later. It will wait about {plural(left, 'week')}.</button>}
      </div>
    </div>
  );
}
