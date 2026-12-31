import { useEffect, useState } from 'react';
import { store, useStore } from '../app/store';
import { ageOf, districtOf, familyOf, fullName, homeOf, relationLabel, relationOf, settlementOf } from '../sim/core/query';
import { CLASS_NAMES } from '../sim/data/backgrounds';
import { FORTUNE_TEXT, readDice, START_AGES, startFacts, SUPPORT_TEXT } from '../sim/player/dice';
import { HAIR, OUTFIT, SKIN } from '../render/palette';
import type { Look, Sex } from '../sim/core/types';
import { cap1, cash, PersonLine, Rows, Slide, Tabs } from './kit';
import { occupation } from './panels/home';
import { Guilloche } from './play';
import { Portrait } from './portrait';

const PIPS: Record<number, [number, number][]> = {
  1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [2, 0], [0, 2], [2, 2]], 5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]], 6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
};
function Die({ value, rolling, i }: { value: number; rolling: boolean; i: number }) {
  const [face, setFace] = useState(value);
  useEffect(() => {
    if (!rolling) return setFace(value);
    const t = setInterval(() => setFace((f) => (f % 6) + 1), 70 + i * 6);
    return () => clearInterval(t);
  }, [rolling, value, i]);
  return (
    <svg className={`die ${rolling ? 'rolling' : ''}`} style={{ animationDelay: `${i * -0.09}s` }} viewBox="0 0 40 40" role="img" aria-label={rolling ? 'Rolling' : String(value)}>
      <rect x="2" y="2" width="36" height="36" rx="7" />
      {PIPS[face].map(([x, y]) => <circle key={`${x}${y}`} cx={11 + x * 9} cy={11 + y * 9} r="3.4" />)}
    </svg>
  );
}

/** The roll, the family it found, and the few things that may be changed before starting. */
export function Birth() {
  const s = useStore();
  const me = s.me;
  const roll = s.player.dice!;
  const fate = readDice(roll);
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [shown, setShown] = useState(calm ? 6 : 0);
  useEffect(() => {
    if (shown >= 6) return;
    const t = setTimeout(() => setShown(shown + 1), shown ? 620 : 1100);
    return () => clearTimeout(t);
  }, [shown]);
  const rows: [string, number[], string][] = [
    ['Age', roll.age, `${fate.age} years old`], ['Class', roll.wealth, CLASS_NAMES[fate.cls]], ['Family', [roll.structure], fate.structureText],
    ['Support', [roll.support], SUPPORT_TEXT[roll.support]], ['Fortune', [roll.fortune], FORTUNE_TEXT[roll.fortune]], ['Place', [roll.place], `A ${fate.place}`],
  ];
  return (
    <main className="birth">
      <section className="dice">
        <h1>{shown < 6 ? 'Rolling' : 'The dice have spoken'}</h1>
        <p>Two dice for age, two for class, and one each for the rest. The middle is common, and both ends are rare.</p>
        <ul>
          {rows.map(([label, dice, text], i) => (
            <li key={label} className={shown > i ? 'on' : ''}>
              <span>{label}</span>
              <div>{dice.map((v, k) => <Die key={k} value={v} rolling={shown <= i} i={i * 2 + k} />)}</div>
              <b>{shown > i ? text : ''}</b>
            </li>
          ))}
        </ul>
        {shown < 6 && <button type="button" className="link" onClick={() => setShown(6)}>Skip</button>}
      </section>
      {shown >= 6 && <Certificate key={me.id} />}
    </main>
  );
}

function Certificate() {
  const g = store.game!;
  const me = store.me;
  const h = homeOf(g, me);
  const f = startFacts(g, me);
  const age = ageOf(g, me);
  const [first, setFirst] = useState(me.first);
  const [sex, setSex] = useState<Sex>(me.sex);
  const [look, setLook] = useState<Look>({ ...me.look });
  const part = (k: 'skin' | 'hair' | 'style' | 'outfit', n: number, label: string, colours?: string[]) => (
    <fieldset className="swatches">
      <legend>{label}</legend>
      {Array.from({ length: n }, (_, i) => (
        <button key={i} type="button" aria-pressed={look[k] === i} aria-label={`${label} ${i + 1}`} style={colours ? { background: colours[i] } : undefined} onClick={() => setLook({ ...look, [k]: i })}>
          {!colours && <Portrait look={{ ...look, style: i }} age={age} sex={sex} size={40} />}
        </button>
      ))}
    </fieldset>
  );
  return (
    <section className="certificate">
      <header><Guilloche /><h2>{g.config.country} Register of Residents</h2></header>
      <div className="who">
        <Portrait look={look} age={age} sex={sex} size={132} />
        <div>
          <h3>{first || me.first} {me.last}</h3>
          <p>{age}, of {districtOf(g, me).name}, {settlementOf(g, me).name}</p>
          <p className="story">{f.story}</p>
        </div>
      </div>
      <Rows rows={[['Background', f.background], ['Standing', f.cls], ['Household income', `${cash(h.income)} a week after tax`], ['Put by', cash(h.fund)], ['Support at home', `${f.support} out of 100`], ['Goes to', me.edu.now ? g.institutions[me.edu.now.school].name : 'No school']]} />
      <p className="note">The dice are matched to a family that already lives here. Nothing about them is altered to fit.</p>
      <h4>The people you live with</h4>
      <div className="kin">{familyOf(g, h).filter((p) => p.id !== me.id).map((p) => <PersonLine key={p.id} p={p} note={`${cap1(relationLabel(g, me, p, relationOf(g, me.id, p.id)))}, ${ageOf(g, p)}. ${occupation(p)}`} still />)}</div>
      <h4>Before you start</h4>
      <p className="note">You can change your age, name and looks once, here. The family stays as it is.</p>
      <Slide label="Age" value={age} min={START_AGES[0]} max={START_AGES[1]} onChange={(v) => store.send({ type: 'start.age', age: v }, true)} note={`The dice said ${readDice(store.player.dice!).age}, and the closest family has a child of ${store.rolledAge}. Your school follows your age.`} />
      <div className="pick"><label htmlFor="first">First name</label><input id="first" value={first} maxLength={24} onChange={(e) => setFirst(e.target.value)} /></div>
      <Tabs value={sex} options={[{ id: 'f', name: 'Female' }, { id: 'm', name: 'Male' }]} onChange={setSex} />
      {part('skin', SKIN.length, 'Skin', SKIN)}
      {part('hair', HAIR.length, 'Hair', HAIR)}
      {part('style', 6, 'Hairstyle')}
      {part('outfit', OUTFIT.length, 'Clothes', OUTFIT)}
      <label className="check"><input type="checkbox" checked={look.glasses} onChange={(e) => setLook({ ...look, glasses: e.target.checked })} /> Glasses</label>
      <button type="button" className="btn main big" onClick={() => { if (store.send({ type: 'identity', first: first || me.first, sex, look }, true).ok) store.enter(); }}>Start living as {fullName({ ...me, first: first.trim() || me.first })}</button>
    </section>
  );
}
