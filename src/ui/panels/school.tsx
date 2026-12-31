import { useState } from 'react';
import { store } from '../../app/store';
import { EDU_NAMES, type FieldId, type Institution } from '../../sim/core/types';
import { ageOf, districtOf, homeOf } from '../../sim/core/query';
import { inTerm, TERM, weekOfYear, dateText } from '../../sim/core/time';
import { barrier, FIELD_NAMES, FIELDS, nextStage, PASS_MARK, schoolsFor, scholarshipOdds, STAGE_YEARS, studyFactors, weeklyGain, yearLabel, type StageId } from '../../sim/systems/education';
import { tutorCost } from '../../sim/player/actions/learning';
import { Act, cap1, cash, Meter, pct, Pick, plural, Rows, Section, Sure, Tabs } from '../kit';

const FACTOR: Record<string, string> = { ability: 'Ability', effort: 'Effort and study hours', school: 'The school itself', home: 'Support at home', health: 'Health and stress', attendance: 'Attendance' };
const STAGES: Record<StageId, string> = { primary: 'Primary', secondary: 'Secondary', vocational: 'Trades', university: 'University' };

export function SchoolPanel() {
  const g = store.game!;
  const me = store.me;
  const e = me.edu.now;
  const a = store.act;
  const w = weekOfYear(g.week);
  return (
    <>
      {e ? <Current /> : (
        <Section title="Not enrolled" note={me.edu.droppedOut ? 'You left before finishing. You can go back at any age.' : 'You can enrol again at any age, in the long break or at the start of the year.'}>
          <Rows rows={[['Highest certificate', EDU_NAMES[me.edu.level]], me.edu.level >= 2 && ['Leaving mark', String(Math.round(me.edu.leavingScore))]]} />
        </Section>
      )}
      <Choices key={`${e?.stage}`} />
      {me.edu.records.length > 0 && (
        <Section title="Record">
          <ol className="diary">{[...me.edu.records].reverse().slice(0, 30).map((r, i) => <li key={i} className={r.score !== null && r.score < PASS_MARK ? 'bad' : ''}><time>{dateText(g, r.week)}</time>{r.text}{r.score !== null && <b> {Math.round(r.score)}</b>}</li>)}</ol>
        </Section>
      )}
    </>
  );

  function Current() {
    const s = g.institutions[e!.school];
    const f = studyFactors(g, me);
    const left = Math.max(0, TERM.exams - Math.max(w, TERM.start));
    const forecast = Math.min(100, e!.knowledge + (w <= TERM.exams ? left * weeklyGain(f) : 0));
    const fee = s.fee * g.economy.cpi * (1 - e!.scholarship);
    return (
      <>
        <Section title={s.name} note={`${yearLabel(e!)} of ${STAGE_YEARS[e!.stage]}${e!.field === 'general' ? '' : `, ${FIELD_NAMES[e!.field].toLowerCase()}`}. ${inTerm(g.week) ? left ? `${plural(left, 'week')} to the exams.` : 'Exams are on now.' : 'The long break is on.'}`}>
          <Meter label="Syllabus" value={e!.knowledge} note="How much of this year’s work you have a grip on" />
          <Meter label="Behaviour" value={e!.behaviour} />
          <Rows rows={[
            ['Heading for', `${Math.round(forecast)} marks`, forecast < PASS_MARK ? 'bad' : 'good'], ['Pass mark', String(PASS_MARK)], me.edu.lastScore > 0 && ['Last exams', String(Math.round(me.edu.lastScore))],
            ['Attendance this year', e!.weeksIn ? pct(e!.weeksAttended / e!.weeksIn) : 'Not started'],
            ['Fees', fee > 0.5 ? `${cash(fee)} a week in term` : 'None'], e!.scholarship > 0 && ['Scholarship', `Pays ${pct(e!.scholarship)}`, 'good'], ['School quality', `${Math.round(s.quality)} of 100, ${s.state ? 'state' : 'private'}`],
          ]} />
        </Section>
        <Section title="What is helping and what is not" note="An ordinary student sits at the middle line on each.">
          <ul className="factors">
            {Object.entries(f).map(([k, v]) => {
              const x = Math.max(-1, Math.min(1, (v - 1) * 2));
              return <li key={k}><span>{FACTOR[k]}</span><div><i className={x < 0 ? 'bad' : 'good'} style={{ width: `${Math.abs(x) * 50}%`, [x < 0 ? 'right' : 'left']: '50%' }} /></div><b>{x < 0 ? '−' : '+'}{Math.abs(Math.round((v - 1) * 100))}%</b></li>;
            })}
          </ul>
          <button type="button" className="link" onClick={() => store.open('week')}>Change study hours, effort and attendance</button>
        </Section>
        <Section title="Do something about it">
          <div className="acts">
            <Act onClick={() => store.send({ type: 'school.tutor' })} cost={`${cash(tutorCost(a))}, 3 hours`}>Hire a tutor</Act>
            <Act onClick={() => store.send({ type: 'school.scholarship' })} cost="4 hours" blocked={s.fee < 5 ? 'There are no fees here worth covering' : e!.scholarship > 0 ? 'You already hold one' : null}>Apply for a scholarship ({scholarshipOdds(g, me) > 0.6 ? 'good chance' : scholarshipOdds(g, me) > 0.3 ? 'some chance' : 'long shot'})</Act>
            <Sure ask="Leave school? You would start this stage again if you came back." onClick={() => store.send({ type: 'school.leave' })} blocked={ageOf(g, me) < 16 ? 'Compulsory until 16' : null}>Drop out</Sure>
          </div>
        </Section>
      </>
    );
  }
}

function Choices() {
  const g = store.game!;
  const me = store.me;
  const e = me.edu.now;
  const age = ageOf(g, me);
  const start = e?.stage ?? nextStage(g, me) ?? 'university';
  const [stage, setStage] = useState<StageId>(start);
  const [field, setField] = useState<FieldId>(FIELDS[start][0]);
  const [how, setHow] = useState<'pay' | 'loan'>('pay');
  const stages: StageId[] = age < 12 && me.edu.level < 1 ? ['primary'] : me.edu.level < 2 ? (age < 16 ? ['secondary'] : ['secondary', 'vocational']) : ['university', 'vocational'];
  const list = schoolsFor(g, me, stage).slice().sort((a, b) => b.quality - a.quality);
  const higher = stage === 'university' || stage === 'vocational';
  const w = weekOfYear(g.week);
  const mid = w > TERM.start + 8 && w < TERM.breakStart;
  const why = (s: Institution): string | null => {
    if (e?.school === s.id) return 'You go here';
    const wall = barrier(g, me, s, stage, field);
    if (wall) return wall;
    if (e && !(e.stage === stage && !higher)) return 'Leave or finish your course first';
    if (!e && mid) return `Opens again in the long break, week ${TERM.breakStart} of the year`;
    if (higher && how === 'loan' && age < 18 && stage === 'university') return 'Student loans start at 18';
    return null;
  };
  return (
    <Section title={e && !higher ? 'Change school' : 'Places to study'} note={age < 18 && !higher ? 'Your family has to agree to fees, and be able to find them.' : undefined}>
      {stages.length > 1 && <Tabs value={stage} options={stages.map((s) => ({ id: s, name: STAGES[s] }))} onChange={(s) => { setStage(s); setField(FIELDS[s][0]); }} />}
      {higher && (
        <div className="filters">
          <Pick label="Subject" value={field} options={FIELDS[stage].map((f) => ({ id: f, name: FIELD_NAMES[f] }))} onChange={setField} />
          <Pick label="Fees" value={how} options={[{ id: 'pay', name: 'Pay as you go' }, { id: 'loan', name: 'Student loan' }]} onChange={setHow} />
        </div>
      )}
      <ul className="cards">
        {list.map((s) => (
          <li key={s.id}>
            <h4>{s.name}</h4>
            <p>{s.state ? 'State' : 'Private'}, {g.settlements[s.settlement].name}. Quality {Math.round(s.quality)}. {s.fee * g.economy.cpi > 0.5 ? `${cash(s.fee * g.economy.cpi)} a week in term.` : 'No fees.'}{s.entry > 0 ? ` Asks for ${s.entry} marks.` : ''}</p>
            <Act onClick={() => store.send({ type: 'school.apply', school: s.id, stage, field, how })} blocked={why(s)}>{e && !higher ? 'Ask to move here' : 'Enrol'}</Act>
          </li>
        ))}
      </ul>
      {homeOf(g, me).property !== null && !higher && <p className="note">Your home is in {districtOf(g, me).name}. Only schools within reach are listed.</p>}
      {me.edu.level >= 1 && !higher && age >= 16 && <p className="note">{cap1('trade courses take people from 16')}.</p>}
    </Section>
  );
}
