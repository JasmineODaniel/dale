import { describe, expect, it } from 'vitest';
import { createWorld } from '../src/sim/engine';
import { ageOf, classOf, familyOf, kinship } from '../src/sim/core/query';
import { CLASSES, STATE } from '../src/sim/core/types';
import { isRoad } from '../src/sim/world/land';
import { serialise } from '../src/sim/save';
import { valueOf } from '../src/sim/systems/valuation';
import { run, world } from './helpers';

describe('world generation', () => {
  const g = world();
  it('builds cities, towns and villages with every kind of neighbourhood', () => {
    expect(new Set(g.settlements.map((s) => s.kind))).toEqual(new Set(['city', 'town', 'village']));
    expect(new Set(g.districts.map((d) => d.tier))).toEqual(new Set(['wealthy', 'middle', 'average', 'low', 'rural', 'commercial']));
  });
  it('provides every public institution', () => {
    const kinds = new Set(g.institutions.map((i) => i.kind));
    for (const k of ['primary', 'secondary', 'vocational', 'university', 'hospital', 'police', 'council', 'bank', 'market', 'cinema']) expect(kinds).toContain(k);
    expect(g.institutions.some((i) => i.kind === 'secondary' && !i.state)).toBe(true);
  });
  it('never puts a building on a street or on top of another', () => {
    for (const d of g.districts) {
      const used = new Set<string>();
      for (const i of d.properties) {
        const p = g.properties[i];
        for (let x = p.x; x < p.x + p.w; x++) for (let y = p.y; y < p.y + p.d; y++) {
          expect(isRoad(x, y)).toBe(false);
          expect(used.has(`${x},${y}`)).toBe(false);
          used.add(`${x},${y}`);
        }
      }
    }
  });
  it('houses every household and keeps membership consistent both ways', () => {
    for (const h of g.households) {
      if (h.ended) continue;
      expect(h.members).toContain(h.head);
      for (const p of familyOf(g, h)) expect(p.household).toBe(h.id);
      if (h.property !== null) expect(g.properties[h.property].tenants).toContain(h.id);
    }
    for (const p of g.properties) expect(p.tenants.length).toBeLessThanOrEqual(p.units);
  });
  it('gives every social class at least one family with a child', () => {
    const found = new Set(g.households.filter((h) => !h.ended && familyOf(g, h).some((p) => ageOf(g, p) >= 8 && ageOf(g, p) < 18)).map((h) => classOf(g, h)));
    for (const c of CLASSES) expect(found).toContain(c);
  });
  it('prices the same house higher in a wealthy district than in a poor one', () => {
    const rich = g.districts.find((d) => d.tier === 'wealthy')!;
    const poor = g.districts.find((d) => d.tier === 'low')!;
    const p = g.properties.find((x) => x.kind === 'house')!;
    expect(valueOf(g, { ...p, district: rich.id })).toBeGreaterThan(valueOf(g, { ...p, district: poor.id }) * 2);
  });
  it('knows who is related to whom', () => {
    const kid = g.people.find((p) => p.alive && p.parents.length === 2 && g.people[p.parents[0]].alive && ageOf(g, p) < 18)!;
    const parent = g.people[kid.parents[0]];
    expect(['mother', 'father']).toContain(kinship(g, kid, parent));
    expect(['son', 'daughter']).toContain(kinship(g, parent, kid));
  });
  it('is the same world every time for the same seed, and a different one for another', () => {
    const a = serialise(createWorld('same'));
    expect(serialise(createWorld('same'))).toBe(a);
    expect(serialise(createWorld('other'))).not.toBe(a);
  });
  it('takes its names from the configuration', () => {
    const amor = createWorld('amor', { country: 'Amor' });
    expect(amor.config.country).toBe('Amor');
    expect(JSON.stringify(amor.institutions)).toContain('Amor National Bank');
    expect(JSON.stringify(amor.institutions)).not.toContain('Dale');
  });
});

describe('ten years without a player', () => {
  const g = world('decade');
  const before = g.people.length;
  run(g, 520);
  it('keeps the economy inside believable limits', () => {
    expect(g.economy.unemployment).toBeGreaterThan(0.5);
    expect(g.economy.unemployment).toBeLessThan(28);
    expect(g.economy.inflation).toBeGreaterThan(-3);
    expect(g.economy.inflation).toBeLessThan(18);
  });
  it('sees people born, die, marry and change jobs', () => {
    expect(g.people.length).toBeGreaterThan(before + 40);
    expect(g.people.some((p) => !p.alive && (p.died ?? 0) > 30)).toBe(true);
    expect(g.people.filter((p) => p.job && p.job.since > 30).length).toBeGreaterThan(60);
    expect(g.businesses.some((b) => b.founded > 30)).toBe(true);
  });
  it('leaves no broken links behind', () => {
    for (const p of g.people) {
      if (!p.alive) {
        expect(p.job).toBeNull();
        expect(g.households[p.household].members).not.toContain(p.id);
        continue;
      }
      expect(g.households[p.household].members).toContain(p.id);
      expect(Number.isFinite(p.health.body) && Number.isFinite(p.health.mind)).toBe(true);
      if (p.job) {
        expect(g.businesses[p.job.business].closed).toBeNull();
        expect(g.businesses[p.job.business].staff).toContain(p.id);
      }
      if (p.spouse !== null) expect(g.people[p.spouse].spouse).toBe(p.id);
      for (const r of p.rels) expect([g.relations[r].a, g.relations[r].b]).toContain(p.id);
    }
    for (const h of g.households) if (!h.ended) {
      expect(Number.isFinite(h.fund)).toBe(true);
      expect(familyOf(g, h).some((p) => ageOf(g, p) >= 16)).toBe(true);
    }
    for (const p of g.properties) if (p.owner >= 0) expect(g.people[p.owner].alive).toBe(true);
    expect(g.properties.some((p) => p.owner === STATE)).toBe(true);
  });
});
