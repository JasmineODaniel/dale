import { useState } from 'react';
import { store } from '../../app/store';
import { ageOf, commutable, settlementOf } from '../../sim/core/query';
import { dateText } from '../../sim/core/time';
import { ROLE, nextRung } from '../../sim/data/roles';
import { SECTORS } from '../../sim/data/sectors';
import { fitFor, FULL_TIME, marketWage, PART_TIME, rolesIn } from '../../sim/systems/staffing';
import { incomeTax } from '../../sim/systems/finance';
import { freelanceRate } from '../../sim/player/plan';
import { LAST_HIRE, need } from '../../sim/player/actions/working';
import { openEvents } from '../../sim/events/engine';
import { Act, cap1, cash, Meter, Pick, plural, Rows, Section, Sure } from '../kit';

export function WorkPanel() {
  const g = store.game!;
  const me = store.me;
  const j = me.job;
  const age = ageOf(g, me);
  const waiting = openEvents(g, store.player).filter((e) => store.later.has(e.id) && (e.def === 'interview' || e.def === 'joboffer'));
  return (
    <>
      {waiting.length > 0 && <Section title="Waiting for you" note="An employer wants an answer."><Act kind="main" onClick={() => store.bringBack()}>Open it</Act></Section>}
      {j ? <Job /> : (
        <Section title={me.retired ? 'Retired' : age < 16 ? 'Too young for a contract' : me.edu.now ? 'Studying' : 'Out of work'} note={age < 13 ? 'You can do odd jobs from 13 and be employed from 16.' : <>Odd jobs and freelancing pay you about {cash(freelanceRate(g, me))} an hour. <button type="button" className="link" onClick={() => store.open('week')}>Give it some hours</button></>}>
          {!me.edu.now && !me.retired && age >= 18 && me.jobless > 0 && <Rows rows={[['Without work for', plural(Math.round(me.jobless), 'week')]]} />}
        </Section>
      )}
      {age >= 16 && age <= LAST_HIRE && <Vacancies />}
    </>
  );

  function Job() {
    const b = g.businesses[j!.business];
    const r = ROLE[j!.role];
    const up = nextRung(r, rolesIn(g, b));
    const fair = marketWage(g, r) * (j!.hours / FULL_TIME);
    return (
      <>
        <Section title={r.title} note={<>At <button type="button" className="link" onClick={() => store.show({ type: 'firm', id: b.id })}>{b.name}</button> since {dateText(g, j!.since)}, {j!.hours} hours a week.</>}>
          <Meter label="Performance" value={j!.performance} note="Moves with skill, effort, health and sleep" />
          <Meter label="Standing" value={j!.standing} note="What colleagues and managers think of you" />
          <Rows rows={[['Pay a week', cash(j!.wage)], ['After tax', cash(j!.wage - incomeTax(g, j!.wage))], ['Going rate for this job', cash(fair)], up ? ['Next step', `${up.title}. Asks for ${need(store.act, up.id)}`] : ['Next step', 'This is as high as it goes here']]} />
        </Section>
        <Section title="Push for more">
          <div className="acts">
            <Act onClick={() => store.send({ type: 'job.raise' })} cost="1 hour" blocked={g.week - j!.lastRaise < 26 ? `Too soon. Ask in ${26 - (g.week - j!.lastRaise)} weeks` : null}>Ask for a raise</Act>
            <Act onClick={() => store.send({ type: 'job.promotion' })} cost="1 hour" blocked={!up ? 'Nowhere higher to go here' : j!.hours < FULL_TIME ? 'Full-time staff only' : (store.player.cooldown.promotion ?? -99) > g.week - 26 ? 'You asked recently' : null}>Ask for a promotion</Act>
            <Act onClick={() => store.send({ type: 'job.impress' })} cost="3 hours">Get to know people at work</Act>
            {j!.hours < FULL_TIME ? <Act onClick={() => store.send({ type: 'job.hours', full: true })} blocked={me.edu.now ? 'Not while you study' : null}>Go full time</Act> : <Act onClick={() => store.send({ type: 'job.hours', full: false })} blocked={r.rung > 0 ? 'This post is full time only' : null}>Drop to {PART_TIME} hours</Act>}
            <Sure ask={`Resign from ${b.name}?`} onClick={() => store.send({ type: 'job.resign' })}>Resign</Sure>
          </div>
        </Section>
      </>
    );
  }
}

function Vacancies() {
  const g = store.game!;
  const me = store.me;
  const town = settlementOf(g, me).id;
  const [sort, setSort] = useState<'fit' | 'pay'>('fit');
  const [where, setWhere] = useState<'near' | 'all'>('near');
  const part = me.edu.now !== null;
  const all = g.vacancies.map((v) => ({ v, r: ROLE[v.role], fit: fitFor(g, me, ROLE[v.role]), near: commutable(g, town, g.businesses[v.business].settlement) }))
    .filter((x) => (where === 'all' || x.near) && (!part || x.r.rung === 0)).sort((a, b) => (sort === 'pay' ? b.v.wage - a.v.wage : b.fit * b.v.wage ** 0.3 - a.fit * a.v.wage ** 0.3));
  return (
    <Section title="Vacancies" note={part ? 'While you study you can take part-time hours, and only starting posts.' : `${plural(all.length, 'post')} open.`}>
      <div className="filters">
        <Pick label="Order by" value={sort} options={[{ id: 'fit', name: 'Best chance' }, { id: 'pay', name: 'Best paid' }]} onChange={setSort} />
        <Pick label="Where" value={where} options={[{ id: 'near', name: 'Within reach' }, { id: 'all', name: `All of ${g.config.country}` }]} onChange={setWhere} />
      </div>
      <ul className="cards">
        {all.slice(0, 14).map(({ v, r, fit, near }) => {
          const b = g.businesses[v.business];
          const sent = (store.player.cooldown[`apply:${v.id}`] ?? -99) > g.week - 20;
          return (
            <li key={v.id}>
              <h4>{r.title} <b>{cash(v.wage * (part ? PART_TIME / FULL_TIME : 1))}</b></h4>
              <p>{b.name}, {g.settlements[b.settlement].name}. {b.state ? 'Public service' : cap1(SECTORS[b.sector].name.toLowerCase())}. {fit > 0.8 ? 'You are a strong match.' : fit > 0.55 ? 'You have a fair chance.' : `They want ${need(store.act, v.role)}.`}</p>
              <Act onClick={() => store.send({ type: 'job.apply', vacancy: v.id, part })} cost="3 hours" blocked={!near ? 'Too far to travel every day' : sent ? 'You have applied' : store.player.hoursLeft < 3 ? 'Not enough free hours' : null}>Apply</Act>
            </li>
          );
        })}
      </ul>
      {!all.length && <p className="note">Nobody near you is hiring at the moment. New posts appear most weeks.</p>}
    </Section>
  );
}
