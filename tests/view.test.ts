import { describe, expect, it } from 'vitest';
import { buildScene } from '../src/render/scene';
import { project, unproject } from '../src/render/brush';
import { placeAt } from '../src/render/figures';
import { isRoad } from '../src/sim/world/land';
import { dayOf } from '../src/sim/systems/routine';
import { settleIn, findRental } from '../src/sim/systems/household';
import { ageOf, commutable, homeOf, settlementOf } from '../src/sim/core/query';
import { unpack, pack } from '../src/app/storage';
import { serialise } from '../src/sim/save';
import { play, world } from './helpers';

describe('what the street shows', () => {
  it('lists every lot of a neighbourhood once', () => {
    const g = world();
    const s = buildScene(g, 2, null);
    expect(s.buildings.map((b) => b.id).sort()).toEqual([...g.districts[2].properties].sort());
  });
  it('sends workers to the place that employs them', () => {
    const g = world();
    const p = g.people.find((q) => q.alive && q.job && homeOf(g, q).property !== null && g.businesses[q.job.business].property !== null && !q.health.conditions.length)!;
    expect(dayOf(g, p)[0].to).toBe(g.businesses[p.job!.business].property);
  });
  it('keeps people on the streets', () => {
    const g = world();
    for (const w of buildScene(g, 3, null).walkers) for (const t of w.trips) for (const [x, y] of t.path) expect(isRoad(x, y)).toBe(true);
  });
  it('has somebody out on the way to work or school in the morning', () => {
    const g = world();
    const { walkers } = buildScene(g, 3, null);
    expect([7.8, 8.1, 8.4, 8.7].some((h) => walkers.some((w) => placeAt(w, h)))).toBe(true);
  });
  it('can turn a point on the screen back into a place', () => {
    const [x, y] = unproject(...project(5.25, 9.5));
    expect(x).toBeCloseTo(5.25);
    expect(y).toBeCloseTo(9.5);
  });
});

describe('moving away', () => {
  it('ends a job that can no longer be reached', () => {
    const g = world();
    const { me } = play(g, (p, age) => !!p.job && age > 25 && g.households[p.household].head === p.id);
    const work = g.businesses[me.job!.business].settlement;
    const far = g.settlements.find((s) => !commutable(g, s.id, work))!;
    const flat = findRental(g, { ...homeOf(g, me), income: 1e6 }, 0.36, far.id)!;
    settleIn(g, homeOf(g, me), flat, 'rent');
    expect(commutable(g, settlementOf(g, me).id, work) || me.job === null).toBe(true);
    expect(ageOf(g, me)).toBeGreaterThan(25);
  });
});

describe('save files', () => {
  it('compress to a fraction of their size and come back unchanged', async () => {
    const text = serialise(world());
    const small = await pack(text);
    expect(small.size).toBeLessThan(text.length / 3);
    expect(await unpack(small)).toBe(text);
    expect(await unpack(new Blob([text]))).toBe(text);
  });
});
