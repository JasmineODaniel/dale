import { useState } from 'react';
import { store } from '../app/store';
import { ageOf, districtOf, fullName } from '../sim/core/query';
import { yearOf } from '../sim/core/time';
import type { Person } from '../sim/core/types';
import { reckon, successors } from '../sim/player/succession';
import { Act, cap1, cash, Meter, PersonLine, Trend } from './kit';
import { Portrait } from './portrait';

/** The dozen or so moments that shaped a life, spread across all of it. */
function turningPoints(p: Person): Person['diary'] {
  const big = p.diary.filter((d) => d.tone === 'big' && !d.text.startsWith('You turned'));
  const pool = big.length >= 6 ? big : p.diary.filter((d) => d.tone !== 'plain');
  const most = 14;
  return pool.length <= most ? pool : Array.from({ length: most }, (_, i) => pool[Math.round((i * (pool.length - 1)) / (most - 1))]);
}

/** The end of a life: what it held, and who might be lived as next. */
export function Ending() {
  const g = store.game!;
  const me = store.me;
  const [hide, setHide] = useState(false);
  const next = successors(g, store.player).slice(0, 8);
  const marks = turningPoints(me);
  const others = g.players.filter((p) => !p.over);
  if (hide) return <button type="button" className="btn main return" onClick={() => setHide(false)}>Back to the record</button>;
  return (
    <div className="veil deep">
      <article className="ending" aria-label={`The life of ${fullName(me)}`}>
        <header>
          <Portrait look={me.look} age={ageOf(g, me)} sex={me.sex} size={110} />
          <div>
            <h1>{fullName(me)}</h1>
            <p>{yearOf(g, me.born)} to {yearOf(g, me.died ?? g.week)}. {ageOf(g, me)} years, last of {districtOf(g, me).name}. {me.cause ? `${cap1(me.cause)}.` : ''}</p>
          </div>
        </header>
        <div className="two">
          <section>
            <h3>What it came to</h3>
            {reckon(g, me).map((r) => <div key={r.label}><Meter label={r.label} value={r.score} /><p className="note">{r.note}</p></div>)}
            <p className="note">There is no overall score. You would have to say which of these mattered.</p>
            <Trend label="Net worth over a life" points={store.player.worth.map((w) => ({ x: w.week, y: w.value }))} show={cash} zero />
          </section>
          <section>
            <h3>What is remembered</h3>
            <ol className="diary">{marks.map((d, i) => <li key={i} className={d.tone}><time>{yearOf(g, d.week)}</time>{d.text}</li>)}</ol>
          </section>
        </div>
        <section>
          <h3>Life goes on</h3>
          {next.length > 0 ? <p>Carry on as somebody in the family, with whatever was left to them.</p> : <p>There is nobody left in the family to carry on as.</p>}
          <div className="heirs">{next.map(({ p, kin }) => <PersonLine key={p.id} p={p} note={`Your ${kin}, ${ageOf(g, p)}, ${districtOf(g, p).name}`} right="Live as" onClick={() => store.succeed(p)} />)}</div>
          <div className="acts">
            <Act kind={next.length ? 'plain' : 'main'} onClick={() => store.reborn()}>Roll for a new life in {g.config.country}</Act>
            {others.map((p) => <Act key={p.id} onClick={() => store.takeSeat(p.id)}>Switch to {p.name}</Act>)}
            <Act onClick={() => setHide(true)}>Look at the street</Act>
            <Act onClick={() => store.quit()}>Leave</Act>
          </div>
        </section>
      </article>
    </div>
  );
}
