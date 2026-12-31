import { store } from '../../app/store';
import { ACTIVITIES, type Activity, type Plan } from '../../sim/core/types';
import { ACTIVITY_INFO, defaultPlan, freelanceRate, timeUse, WEEK_HOURS } from '../../sim/player/plan';
import { ageOf } from '../../sim/core/query';
import { inTerm } from '../../sim/core/time';
import { moodNotes } from '../../sim/systems/health';
import { cash, Meter, plural, Section, Slide } from '../kit';

const HUES: Record<string, string> = {
  sleep: '#31506b', upkeep: '#8ea59a', school: '#c0562f', work: '#8a5a83', study: '#d98a4e', exercise: '#3f8f6b', family: '#d9708a', friends: '#4f94a6',
  leisure: '#9bb85a', sidework: '#a37a3f', business: '#1f5c49', chores: '#b3a68a', free: '#f0a51f',
};

/** Where the 168 hours go. Everything on this page feeds the next week of the simulation. */
export function WeekPanel() {
  const g = store.game!;
  const pl = store.player;
  const me = store.me;
  const plan = pl.plan;
  const use = timeUse(g, pl);
  const age = ageOf(g, me);
  const firm = g.businesses.some((b) => b.closed === null && b.manager === me.id);
  const set = (next: Partial<Plan>): void => void store.send({ type: 'plan', plan: { ...plan, ...next } }, true);
  const hours = (a: Activity, v: number): void => set({ hours: { ...plan.hours, [a]: v } });
  const shown = ACTIVITIES.filter((a) => age >= ACTIVITY_INFO[a].from && (a !== 'business' || firm || plan.hours.business > 0));
  const parts: [string, string, number][] = [
    ['sleep', 'Sleep', use.sleep], ['upkeep', 'Eating, washing, getting around', use.upkeep], ['school', 'Lessons', use.school], ['work', 'Work and travel', use.work],
    ...shown.map((a): [string, string, number] => [a, ACTIVITY_INFO[a].name, plan.hours[a]]), ['free', 'Free', Math.max(0, use.free)],
  ];
  const notes = moodNotes(g, me);
  return (
    <>
      <Section title="How you are">
        <Meter label="Body" value={me.health.body} />
        <Meter label="Mood" value={me.health.mind} />
        <Meter label="Stress" value={me.health.stress} bad />
        <Meter label="Fitness" value={me.health.fitness} />
        {notes.length > 0 && <ul className="notes">{notes.map((n) => <li key={n.text} className={n.good ? 'good' : 'bad'}>{n.text}</li>)}</ul>}
      </Section>
      <Section title="Your week" note={<>There are {WEEK_HOURS} hours in it. Whatever you leave free is what you can spend on people, applications and errands: <b>{plural(Math.floor(pl.hoursLeft), 'hour')} left this week</b>.</>}>
        <div className="weekbar" role="img" aria-label="How your week divides">
          {parts.filter((p) => p[2] > 0).map(([k, n, h]) => <i key={k} style={{ flexGrow: h, background: HUES[k] }} title={`${n}: ${h} hours`}>{h > 11 ? h : ''}</i>)}
        </div>
        <ul className="legend">{parts.filter((p) => p[2] > 0).map(([k, n, h]) => <li key={k}><i style={{ background: HUES[k] }} />{n} {h}</li>)}</ul>
      </Section>
      <Section title="Change your plan">
        <Slide label="Sleep" value={plan.sleep} min={28} max={84} show={(v) => `${v} hours, ${(v / 7).toFixed(1)} a night`} onChange={(v) => set({ sleep: v })} note={plan.sleep < 50 ? 'Under fifty hours, your health and temper start to go.' : undefined} />
        {shown.map((a) => (
          <Slide key={a} label={ACTIVITY_INFO[a].name} value={plan.hours[a]} min={0} max={Math.min(80, plan.hours[a] + Math.max(0, use.free))} show={(v) => plural(v, 'hour')} onChange={(v) => hours(a, v)}
            note={a === 'sidework' ? `${ACTIVITY_INFO[a].effect} About ${cash(freelanceRate(g, me))} an hour.` : ACTIVITY_INFO[a].effect} />
        ))}
        {me.edu.now && <Slide label="Lessons attended" value={plan.attendance} min={0} max={100} step={5} show={(v) => `${v}%`} onChange={(v) => set({ attendance: v })} note={inTerm(g.week) ? 'Skipping frees up time. Schools notice, and so do families.' : 'The long break is on. This takes effect next term.'} />}
        {(me.edu.now || me.job) && <Slide label="Effort at school and work" value={plan.effort} min={5} max={100} step={5} show={(v) => (v > 85 ? 'Everything you have' : v > 60 ? 'Hard' : v > 35 ? 'Steady' : 'Coasting')} onChange={(v) => set({ effort: v })} note="Better results, more stress." />}
        <button type="button" className="link" onClick={() => {
          const d = defaultPlan(g, me);
          store.send({ type: 'plan', plan: { ...d, hours: { ...d.hours, business: plan.hours.business, leisure: Math.min(d.hours.leisure, plan.hours.leisure + Math.max(0, use.free)) } } });
        }}>Go back to an ordinary week</button>
      </Section>
    </>
  );
}
