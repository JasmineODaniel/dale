import { useState } from 'react';
import { store } from '../../app/store';
import { ageOf, fullName, isFree, kinship, otherIn, relationLabel } from '../../sim/core/query';
import type { Person, Relation } from '../../sim/core/types';
import { PersonLine, Pick, plural, Section, cap1 } from '../kit';
import { occupation, Warmth } from './home';

type Filter = 'close' | 'family' | 'friends' | 'work' | 'trouble' | 'gone';
export function PeoplePanel() {
  const g = store.game!;
  const me = store.me;
  const [f, setF] = useState<Filter>('close');
  const [find, setFind] = useState('');
  const all = me.rels.map((i): { r: Relation; p: Person } => ({ r: g.relations[i], p: g.people[otherIn(g.relations[i], me.id)] }));
  const tests: Record<Filter, (x: { r: Relation; p: Person }) => boolean> = {
    close: (x) => x.p.alive && (x.r.warmth > 20 || x.r.dating || x.p.household === me.household),
    family: (x) => x.p.alive && kinship(g, me, x.p) !== null, friends: (x) => x.p.alive && kinship(g, me, x.p) === null && x.r.warmth > 0,
    work: (x) => x.p.alive && (x.r.bond === 'colleague' || x.r.bond === 'partner'), trouble: (x) => x.p.alive && x.r.warmth < -5, gone: (x) => !x.p.alive,
  };
  const q = find.trim().toLowerCase();
  const list = all.filter(q ? (x) => fullName(x.p).toLowerCase().includes(q) : tests[f]).sort((a, b) => (f === 'trouble' ? a.r.warmth - b.r.warmth : b.r.warmth - a.r.warmth));
  const strangers = q.length > 2 ? g.people.filter((p) => isFree(p) && p.id !== me.id && !all.some((x) => x.p.id === p.id) && fullName(p).toLowerCase().includes(q)).slice(0, 8) : [];
  return (
    <Section title="People you know" note={`${plural(all.filter((x) => x.p.alive).length, 'person', 'people')}. You have ${plural(Math.floor(store.player.hoursLeft), 'free hour')} this week to spend on them.`}>
      <div className="filters">
        <Pick label="Show" value={f} options={[{ id: 'close', name: 'Close to you' }, { id: 'family', name: 'Family' }, { id: 'friends', name: 'Friends' }, { id: 'work', name: 'Work' }, { id: 'trouble', name: 'Trouble' }, { id: 'gone', name: 'Gone' }]} onChange={setF} />
        <div className="pick"><label htmlFor="find">Find by name</label><input id="find" value={find} onChange={(e) => setFind(e.target.value)} placeholder={`Anyone in ${g.config.country}`} /></div>
      </div>
      {list.slice(0, 40).map(({ r, p }) => <PersonLine key={p.id} p={p} note={p.alive ? `${cap1(relationLabel(g, me, p, r))}, ${ageOf(g, p)}. ${occupation(p)}` : `${cap1(relationLabel(g, me, p, r))}. Died at ${ageOf(g, p)}`} right={<Warmth v={r.warmth} />} />)}
      {!list.length && !strangers.length && <p className="note">{q ? 'Nobody by that name.' : 'Nobody here yet. Time with friends brings new people, and so does pressing somebody in the street.'}</p>}
      {strangers.length > 0 && <><h4 className="sub">People you have not met</h4>{strangers.map((p) => <PersonLine key={p.id} p={p} note={`${ageOf(g, p)}. ${occupation(p)}`} />)}</>}
    </Section>
  );
}
