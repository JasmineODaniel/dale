import { store } from '../../app/store';
import { APTITUDES, EDU_NAMES, SKILLS, TRAITS, type GoalKind, type Person, type Trait } from '../../sim/core/types';
import { ageOf, fullName, stageOf } from '../../sim/core/query';
import { dateText } from '../../sim/core/time';
import { reckon } from '../../sim/player/succession';
import { ROLES } from '../../sim/data/roles';
import { cap1, Meter, Rows, Section, Trend, cash } from '../kit';
import { Portrait } from '../portrait';

const TRAIT_WORDS: Record<Trait, [string, string]> = {
  ambition: ['Content', 'Driven'], kindness: ['Hard-edged', 'Kind'], discipline: ['Easygoing', 'Disciplined'], openness: ['Traditional', 'Curious'],
  sociability: ['Private', 'Outgoing'], honesty: ['Slippery', 'Honest'], nerve: ['Cautious', 'Bold'],
};
export const GOALS: Record<GoalKind, string> = {
  wealth: 'Wants to be rich', family: 'Wants a family', career: 'Wants to get to the top', learning: 'Wants to understand things', home: 'Wants a home of their own',
  business: 'Wants to run something', peace: 'Wants a quiet life', community: 'Wants to be useful',
};
const APT = { mind: 'Mind', body: 'Body', craft: 'Hands', charm: 'Charm' };

export function Nature({ p }: { p: Person }) {
  return (
    <ul className="nature">
      {TRAITS.map((t) => (
        <li key={t}>
          <span>{TRAIT_WORDS[t][0]}</span>
          <div><i style={{ left: `${p.traits[t]}%` }} /></div>
          <span>{TRAIT_WORDS[t][1]}</span>
        </li>
      ))}
    </ul>
  );
}

export function YouPanel() {
  const g = store.game!;
  const me = store.me;
  const tracks = Object.entries(me.experience).filter(([, y]) => y >= 0.2).sort((a, b) => b[1] - a[1]);
  const name = (k: string): string => (k === 'freelance' ? 'Freelance' : cap1(ROLES.find((r) => r.track === k && r.rung === 0)?.title ?? k));
  return (
    <>
      <div className="bearer">
        <Portrait look={me.look} age={ageOf(g, me)} sex={me.sex} size={96} sad={me.health.mind < 35} />
        <div>
          <h3>{fullName(me)}</h3>
          <p>{cap1(stageOf(ageOf(g, me)))}, {ageOf(g, me)}. {GOALS[me.goal]}.</p>
          <p>{EDU_NAMES[me.edu.level]}{me.record > 0 ? '. Has a police record.' : ''}</p>
        </div>
      </div>
      <Section title="How life is going" note="Six separate scales. Nothing adds them up, because no one of them wins.">
        {reckon(g, me).map((r) => <Meter key={r.label} label={r.label} value={r.score} note={r.note} />)}
      </Section>
      <Section title="Temperament" note="Mostly settled in childhood. It colours how people take to you and how you hold up.">
        <Nature p={me} />
      </Section>
      <Section title="Born with">{APTITUDES.map((a) => <Meter key={a} label={APT[a]} value={me.apt[a]} />)}</Section>
      <Section title="Learned" note="Study, school, jobs and odd work all build these.">{SKILLS.map((s) => <Meter key={s} label={cap1(s)} value={me.skills[s]} />)}</Section>
      {tracks.length > 0 && <Section title="Experience"><Rows rows={tracks.map(([k, y]) => [name(k), `${y.toFixed(1)} years`])} /></Section>}
      <Section title="Net worth"><Trend label="Net worth" points={store.player.worth.map((w) => ({ x: w.week, y: w.value }))} show={cash} zero /></Section>
      <Section title="Diary">
        <ol className="diary">{me.diary.slice(-60).reverse().map((d, i) => <li key={i} className={d.tone}><time>{dateText(g, d.week)}</time>{d.text}</li>)}</ol>
      </Section>
    </>
  );
}
