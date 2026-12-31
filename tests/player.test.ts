import { describe, expect, it } from 'vitest';
import { classFromDice, findFamily, readDice, rollDice, setStartAge, takeOver } from '../src/sim/player/dice';
import { dispatch } from '../src/sim/player/commands';
import { fitPlan, timeUse } from '../src/sim/player/plan';
import { ageOf, homeOf } from '../src/sim/core/query';
import { deserialise, serialise } from '../src/sim/save';
import { continueAs, reckon, successors } from '../src/sim/player/succession';
import { die } from '../src/sim/systems/lifecycle';
import { events, stillStands, trigger, viewEvent } from '../src/sim/events/engine';
import { play, run, world } from './helpers';

describe('dice', () => {
  it('centres starting age on thirteen and makes both ends of the class ladder rare', () => {
    const g = world();
    const ages: number[] = [];
    const cls: Record<string, number> = {};
    for (let i = 0; i < 3000; i++) {
      const f = readDice(rollDice(g));
      ages.push(f.age);
      cls[f.cls] = (cls[f.cls] ?? 0) + 1;
    }
    expect(ages.reduce((a, b) => a + b, 0) / ages.length).toBeCloseTo(13, 0);
    expect(cls.average).toBeGreaterThan(cls.wealthy * 2);
    expect(cls.average).toBeGreaterThan(cls.struggling * 2);
    expect(classFromDice(12)).toBe('wealthy');
  });
  it('places the player in a family that already existed, without editing it', () => {
    const g = world();
    const people = g.people.length;
    const roll = rollDice(g);
    const p = findFamily(g, roll);
    const members = [...homeOf(g, p).members];
    takeOver(g, 'Tester', p, roll);
    expect(g.people.length).toBe(people);
    expect(homeOf(g, p).members).toEqual(members);
    expect(members.length).toBeGreaterThan(1);
  });
  it('lets the starting age be changed within reason, and moves the school year with it', () => {
    const g = world();
    const { me } = play(g, (p, a) => a === 13 && p.edu.now !== null && p.parents.every((i) => ageOf(g, g.people[i]) > 34));
    expect(setStartAge(g, me, 16)).toBe(true);
    expect(ageOf(g, me)).toBe(16);
    expect(me.edu.now?.year).toBe(5);
    expect(setStartAge(g, me, 40)).toBe(false);
  });
});

describe('the weekly plan', () => {
  it('refuses more hours than a week holds', () => {
    const g = world();
    const { pl } = play(g, (_p, a) => a === 14);
    const plan = structuredClone(pl.plan);
    plan.hours.study = 80;
    plan.hours.leisure = 60;
    expect(dispatch(g, 0, { type: 'plan', plan }).ok).toBe(false);
    pl.plan = plan;
    fitPlan(g, pl);
    expect(timeUse(g, pl).free).toBeGreaterThanOrEqual(0);
  });
  it('turns study into marks', () => {
    const result = (study: number): number => {
      const g = world();
      const { me, pl } = play(g, (p, a) => a === 14 && p.edu.now?.stage === 'secondary');
      pl.plan.hours = { ...pl.plan.hours, study, leisure: 6, friends: 4 };
      me.edu.now!.knowledge = 0;
      run(g, 12);
      return me.edu.now!.knowledge;
    };
    expect(result(16)).toBeGreaterThan(result(0) + 3);
  });
  it('turns exercise into fitness and overwork into stress', () => {
    const g = world();
    const { me, pl } = play(g, (p, a) => a === 30 && p.job !== null);
    me.health.fitness = 40;
    pl.plan.hours = { study: 0, exercise: 8, family: 4, friends: 0, leisure: 0, sidework: 28, business: 0, chores: 0 };
    me.health.stress = 20;
    run(g, 20);
    expect(me.health.fitness).toBeGreaterThan(44);
    expect(me.health.stress).toBeGreaterThan(35);
  });
});

describe('events', () => {
  it('gives every event at least one open choice that settles it', () => {
    const g = world();
    const { me } = play(g, (p, a) => a === 34 && p.spouse !== null && p.children.length > 0 && p.job !== null && g.households[p.household].head === p.id);
    me.cash = 500000;
    const fresh = serialise(g);
    let tried = 0;
    for (const id of events().keys()) {
      if (['kidnap', 'interview', 'joboffer'].includes(id)) continue;
      const probe = deserialise(fresh);
      const pl = probe.players[0];
      const d = events().get(id)!;
      let data: Record<string, number | string | boolean> | null = {};
      try {
        data = d.make ? d.make({ g: probe, pl, me: probe.people[pl.person], age: 34 }) : id === 'ill' ? { cond: 'flu' } : {};
      } catch {
        continue; // The circumstances this event needs are not present in this life.
      }
      if (!data) continue;
      const first = trigger(probe, pl, id, data);
      if (!stillStands(probe, first)) continue;
      const count = viewEvent(probe, pl, first).choices.length;
      for (let i = 0; i < count; i++) {
        const h = deserialise(fresh);
        const e = trigger(h, h.players[0], id, { ...data });
        const c = viewEvent(h, h.players[0], e).choices[i];
        if (c.blocked) continue;
        const r = dispatch(h, 0, { type: 'choose', event: e.id, choice: c.id });
        expect(r.ok, `${id}/${c.id}`).toBe(true);
        expect(r.text.length).toBeGreaterThan(3);
        expect(h.players[0].events.some((x) => x.id === e.id)).toBe(false);
        expect(Number.isFinite(h.people[me.id].cash)).toBe(true);
        tried++;
      }
    }
    expect(tried).toBeGreaterThan(40);
  });
});

describe('saves and succession', () => {
  it('resumes a saved game exactly where it left off', () => {
    const g = world();
    play(g, (_p, a) => a === 15);
    run(g, 5);
    const copy = deserialise(serialise(g));
    expect(serialise(copy)).toBe(serialise(deserialise(serialise(g))));
    const again = deserialise(serialise(g));
    run(copy, 30);
    run(again, 30);
    expect(serialise(copy)).toBe(serialise(again));
  });
  it('rejects files that are not saves', () => {
    expect(() => deserialise('hello')).toThrow('not a saved game');
    expect(() => deserialise('{"version":1}')).toThrow('not a saved game');
  });
  it('lets a player go on as an heir who inherits', () => {
    const g = world();
    const { me, pl } = play(g, (p, a) => a > 40 && p.spouse === null && p.children.some((c) => g.people[c].alive && ageOf(g, g.people[c]) >= 8 && g.people[c].household === p.household));
    me.cash = 50000;
    die(g, me, 'a test');
    expect(pl.over).toBe(true);
    const heirs = successors(g, pl);
    expect(['son', 'daughter']).toContain(heirs[0].kin);
    const next = continueAs(g, pl, heirs[0].p);
    expect(next.lives).toHaveLength(2);
    expect(g.players[0].person).toBe(heirs[0].p.id);
    run(g, 4);
    expect(reckon(g, g.people[next.person])).toHaveLength(6);
  });
});
