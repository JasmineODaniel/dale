import { store } from '../../app/store';
import { ageOf } from '../../sim/core/query';
import { dateText } from '../../sim/core/time';
import { CONDITION } from '../../sim/data/conditions';
import { INSURED_SHARE, insurancePremium, moodNotes } from '../../sim/systems/health';
import { openEvents } from '../../sim/events/engine';
import { Act, cash, Meter, pct, plural, Rows, Section } from '../kit';

export function HealthPanel() {
  const g = store.game!;
  const me = store.me;
  const h = me.health;
  const known = h.conditions.filter((c) => c.diagnosed || c.treatment || c.refused);
  const unknown = h.conditions.length - known.length;
  const plan = store.player.plan;
  const asked = (id: string): boolean => openEvents(g, store.player).some((e) => e.def === 'ill' && e.data.cond === id);
  return (
    <>
      <Section title="How you are">
        <Meter label="Body" value={h.body} />
        <Meter label="Fitness" value={h.fitness} />
        <Meter label="Mood" value={h.mind} />
        <Meter label="Stress" value={h.stress} bad />
        <ul className="notes">{moodNotes(g, me).map((n) => <li key={n.text} className={n.good ? 'good' : 'bad'}>{n.text}</li>)}</ul>
        <p className="note">You sleep {(plan.sleep / 7).toFixed(1)} hours a night, exercise {plural(plan.hours.exercise, 'hour')} a week and rest {plan.hours.leisure}. <button type="button" className="link" onClick={() => store.open('week')}>Change that</button></p>
      </Section>
      <Section title="Conditions" note={known.length ? undefined : unknown ? 'You have not felt right lately. A check-up would tell you more.' : 'Nothing you know of.'}>
        {known.map((c) => {
          const d = CONDITION[c.def];
          return (
            <div key={c.def} className="loan">
              <Rows rows={[[d.name, `Since ${dateText(g, c.since)}`]]} />
              <Meter label="Severity" value={c.severity} bad />
              {c.treatment ? <p className="note good">{d.treatments.find((t) => t.id === c.treatment)?.name ?? 'Treatment'}{c.weeksLeft > 0 ? `, ${plural(c.weeksLeft, 'week')} to go` : ', ongoing'}.</p>
                : <><p className="note">{d.growth < 0 ? 'It should clear up by itself.' : d.growth > 0.5 ? 'Untreated, this gets worse quickly.' : 'Untreated, this gets slowly worse.'}</p><Act onClick={() => { store.send({ type: 'health.doctor', condition: c.def }); store.bringBack(); }}>{asked(c.def) ? 'Decide on treatment' : 'See a doctor about it'}</Act></>}
            </div>
          );
        })}
        <Act onClick={() => { store.send({ type: 'health.doctor', condition: null }); store.bringBack(); }} cost={`${cash((h.insured ? 15 : 70) * g.economy.cpi)}, 2 hours`} blocked={store.player.hoursLeft < 2 ? 'Not enough free hours' : null}>Have a check-up</Act>
      </Section>
      <Section title="Insurance" note={`Pays ${pct(INSURED_SHARE)} of medical bills. The premium goes up with age and long-term illness.`}>
        <Rows rows={[['Cover', h.insured ? 'Insured' : 'None', h.insured ? 'good' : 'bad'], ['Premium', `${cash(insurancePremium(g, me))} a week`]]} />
        <Act onClick={() => store.send({ type: 'health.insure', on: !h.insured })}>{h.insured ? 'Cancel cover' : 'Take out cover'}</Act>
        {ageOf(g, me) < 16 && !h.insured && <p className="note">State hospitals treat children at a reduced charge, and your family pays.</p>}
      </Section>
    </>
  );
}
