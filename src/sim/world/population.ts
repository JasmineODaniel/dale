import { CLASSES, STATE, TRUST, type ClassId, type GameState, type Household, type Person, type Property } from '../core/types';
import { chance, gauss, pick, pickWeighted, rint, rnd, shuffle } from '../core/rng';
import { BACKGROUNDS, HOME_TIERS, type Background } from '../data/backgrounds';
import { GEOGRAPHY } from '../data/geography';
import { LAST } from '../data/names';
import { ageOf } from '../core/query';
import { isHome } from '../systems/valuation';
import { ensureRelation, makeHousehold, makePerson, marry } from './people';

const CLASS_MIX: Record<ClassId, number> = { struggling: 9, low: 24, average: 32, middle: 21, upper: 9, wealthy: 5 };

export function populate(g: GameState): void {
  // First, one family of every background in every class it can appear in, so the dice always
  // have somebody real to choose from.
  for (const b of BACKGROUNDS) {
    if (b.kids[1] === 0) continue;
    for (const c of Object.keys(b.classes) as ClassId[]) settle(g, b, c);
  }
  while (g.people.filter((p) => p.alive).length < g.config.population) {
    const c = pickWeighted(g, CLASSES, (x) => CLASS_MIX[x])!;
    const b = pickWeighted(g, BACKGROUNDS, (x) => (x.classes[c] ?? 0) * (x.kids[1] === 0 ? 1.5 : 1))!;
    if (!settle(g, b, c)) break;
  }
  linkKin(g);
}

function settle(g: GameState, b: Background, c: ClassId): boolean {
  const home = findHome(g, c, b.structure === 'large' || b.structure === 'multigen');
  if (!home) return false;
  const h = makeHousehold(g, b.id, c, '');
  fillHousehold(g, h, b);
  h.name = g.people[h.head].last;
  h.lifestyle = 0.9 + rnd(g) * 0.3;
  moveIn(g, h, home);
  const own = { struggling: 0.03, low: 0.15, average: 0.45, middle: 0.68, upper: 0.88, wealthy: 0.96 }[c];
  const headAge = ageOf(g, g.people[h.head]);
  if (home.kind !== 'apartments' && home.owner === TRUST && chance(g, own * (headAge < 30 ? 0.4 : 1))) {
    home.owner = h.head;
    h.tenure = 'own';
  } else {
    h.tenure = 'rent';
    if (home.owner === TRUST && g.districts[home.district].tier === 'low' && chance(g, 0.4)) home.owner = STATE;
  }
  return true;
}

const weights = new Map(GEOGRAPHY.flatMap((s) => s.districts.map((d) => [d.name, d.weight] as const)));

export function vacantUnits(p: Property): number {
  return isHome(p) && !p.works ? p.units - p.tenants.length : 0;
}

function findHome(g: GameState, c: ClassId, big: boolean): Property | null {
  const tiers = HOME_TIERS[c];
  const open = g.districts
    .map((d) => ({ d, homes: d.properties.map((i) => g.properties[i]).filter((p) => vacantUnits(p) > 0 && (!big || p.kind !== 'apartments')) }))
    .filter((x) => x.homes.length > 0);
  const choice = pickWeighted(g, open, (x) => (tiers[x.d.tier] ?? 0) * (weights.get(x.d.name) ?? 1)) ?? open.find((x) => x.d.tier !== 'wealthy') ?? open[0];
  return choice ? pick(g, choice.homes) : null;
}

export function moveIn(g: GameState, h: Household, p: Property): void {
  if (h.property !== null) {
    const old = g.properties[h.property];
    old.tenants = old.tenants.filter((t) => t !== h.id);
  }
  h.property = p.id;
  p.tenants.push(h.id);
}

function fillHousehold(g: GameState, h: Household, b: Background): void {
  const add = (age: number, o: Partial<Parameters<typeof makePerson>[1]> = {}): Person => {
    const p = makePerson(g, { age, household: h.id, ...o });
    h.members.push(p.id);
    return p;
  };
  const bond = (list: Person[]): void => {
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const r = ensureRelation(g, list[i].id, list[j].id, 'kin', gauss(g, b.warmth * 0.85, 14));
      r.trust = Math.max(r.trust, b.warmth * 0.8);
    }
  };
  const couple = (age: number, last?: string): [Person, Person] => {
    const same = chance(g, 0.05);
    const a = add(age, { last, sex: chance(g, 0.5) ? 'f' : 'm' });
    const c = add(Math.max(19, age + rint(g, -4, 4)), { last: a.last, sex: same ? a.sex : a.sex === 'f' ? 'm' : 'f' });
    marry(g, a, c);
    return [a, c];
  };
  const brood = (n: number, parents: Person[]): Person[] => {
    const youngest = Math.min(...parents.map((p) => ageOf(g, p)));
    let age = Math.min(19, Math.max(0, youngest - rint(g, 20, 30)));
    const kids: Person[] = [];
    for (let i = 0; i < n && age >= 0; i++) {
      kids.push(add(age, { parents, last: parents[0].last }));
      age -= rint(g, 1, 4);
    }
    return kids;
  };
  /** A parent who is no longer in the house: divorced and gone, or dead. */
  const absent = (partner: Person, dead: boolean): Person => {
    const p = makePerson(g, { age: Math.max(20, ageOf(g, partner) + rint(g, -4, 5)), household: h.id, last: partner.last, sex: partner.sex === 'f' ? 'm' : 'f' });
    p.alive = false;
    p.died = g.week - rint(g, 20, 300);
    p.cause = dead ? pick(g, ['a road accident', 'cancer', 'heart disease', 'a workplace accident']) : 'an illness abroad';
    return p;
  };
  const n = rint(g, b.kids[0], b.kids[1]);
  switch (b.structure) {
    case 'two':
    case 'large': {
      const ps = couple(rint(g, 32, 50));
      h.head = ps[0].id;
      bond([...ps, ...brood(n, ps)]);
      break;
    }
    case 'multigen': {
      const [a, c] = couple(rint(g, 33, 47));
      h.head = a.id;
      const kids = brood(n, [a, c]);
      const gp = add(ageOf(g, a) + rint(g, 23, 32), { last: a.last, sex: chance(g, 0.65) ? 'f' : 'm' });
      a.parents.push(gp.id);
      gp.children.push(a.id);
      bond([a, c, ...kids, gp]);
      break;
    }
    case 'single': {
      const a = add(rint(g, 30, 49), { sex: chance(g, 0.75) ? 'f' : 'm' });
      h.head = a.id;
      const other = absent(a, b.id === 'widowed');
      bond([a, ...brood(n, [a, other])]);
      break;
    }
    case 'relatives': {
      const old = b.id === 'grandparents';
      const elders = chance(g, 0.6) ? couple(old ? rint(g, 60, 72) : rint(g, 34, 54)) : [add(old ? rint(g, 60, 72) : rint(g, 34, 54), { sex: 'f' })];
      h.head = elders[0].id;
      const mid = makePerson(g, { age: old ? ageOf(g, elders[0]) - 24 : rint(g, 34, 48), household: h.id, last: elders[0].last });
      mid.alive = false;
      mid.died = g.week - rint(g, 40, 400);
      mid.cause = pick(g, ['a ferry accident', 'fen fever', 'cancer', 'a road accident']);
      if (old) {
        mid.parents = elders.map((e) => e.id);
        for (const e of elders) e.children.push(mid.id);
      } else {
        const gran = makePerson(g, { age: 70, household: h.id, last: elders[0].last });
        gran.alive = false;
        gran.died = g.week - rint(g, 40, 900);
        gran.cause = 'old age';
        for (const x of [mid, elders[0]]) {
          x.parents = [gran.id];
          gran.children.push(x.id);
        }
      }
      const kids: Person[] = [];
      let age = rint(g, 10, 17);
      for (let i = 0; i < n && age > 0; i++) {
        kids.push(add(age, { parents: [mid], last: mid.last }));
        age -= rint(g, 2, 4);
      }
      bond([...elders, ...kids]);
      break;
    }
    case 'blended': {
      const [a, c] = couple(rint(g, 35, 50));
      h.head = a.id;
      const first = brood(Math.ceil(n / 2), [a, absent(a, true)]);
      const second = brood(Math.max(1, Math.floor(n / 2)), [c, absent(c, true)]);
      bond([a, c, ...first, ...second]);
      break;
    }
    case 'solo':
      h.head = add(rint(g, 21, 63)).id;
      break;
    case 'couple': {
      const ps = couple(rint(g, 23, 60));
      h.head = ps[0].id;
      bond(ps);
      break;
    }
    case 'elderly': {
      const ps = chance(g, 0.6) ? couple(rint(g, 66, 82)) : [add(rint(g, 66, 86))];
      h.head = ps[0].id;
      if (ps[1]) bond(ps);
      break;
    }
  }
}

/** Join separate households into wider families, so that people have grandparents, aunts and cousins. */
function linkKin(g: GameState): void {
  const elders = shuffle(g, g.households.filter((h) => h.background === 'elderly' || h.background === 'couple'));
  const adults = shuffle(g, g.people.filter((p) => p.alive && p.parents.length === 0 && ageOf(g, p) >= 21 && ageOf(g, p) < 62));
  let k = 0;
  for (const h of elders) {
    const olds = h.members.map((i) => g.people[i]);
    const age = Math.min(...olds.map((p) => ageOf(g, p)));
    if (age < 44) continue;
    const want = rint(g, 1, 3);
    let found = 0;
    for (let tries = 0; tries < 40 && found < want && adults.length; tries++) {
      const kid = adults[k++ % adults.length];
      const gap = age - ageOf(g, kid);
      if (gap < 20 || gap > 42 || kid.parents.length || kid.household === h.id) continue;
      if (kid.spouse !== null && g.people[kid.spouse].parents.some((x) => olds.some((o) => o.id === x))) continue;
      const near = CLASSES.indexOf(h.origin) - CLASSES.indexOf(g.households[kid.household].origin);
      if (Math.abs(near) > 2) continue;
      kid.parents = olds.map((o) => o.id);
      for (const o of olds) {
        o.children.push(kid.id);
        ensureRelation(g, o.id, kid.id, 'kin', gauss(g, 48, 22));
      }
      rename(g, kid, olds[0].last);
      for (const sib of olds[0].children) if (sib !== kid.id) ensureRelation(g, sib, kid.id, 'kin', gauss(g, 40, 22));
      for (const c of kid.children) for (const o of olds) ensureRelation(g, o.id, c, 'kin', gauss(g, 45, 16));
      found++;
    }
  }
}

/** Keep the surname consistent down a line when a family link is added after the fact. */
function rename(g: GameState, p: Person, last: string): void {
  const h = g.households[p.household];
  if (g.people[h.head].id !== p.id || p.children.some((c) => g.people[c].children.length)) return;
  const old = p.last;
  for (const i of [...h.members, ...p.children]) if (g.people[i].last === old) g.people[i].last = last;
  h.name = last;
}

/** Neighbours, classmates and colleagues give everyone a starting social circle. */
export function seedRelations(g: GameState): void {
  for (const d of g.districts) {
    const locals = d.properties.flatMap((i) => g.properties[i].tenants).flatMap((h) => g.households[h].members).map((i) => g.people[i]);
    for (const p of locals) {
      const age = ageOf(g, p);
      if (age < 5) continue;
      const peers = locals.filter((q) => q.household !== p.household && Math.abs(ageOf(g, q) - age) <= (age < 18 ? 2 : 12));
      const want = 1 + Math.round(p.traits.sociability / 35);
      for (let i = 0; i < want && peers.length; i++) {
        const q = pick(g, peers);
        const school = p.edu.now && q.edu.now && p.edu.now.school === q.edu.now.school;
        ensureRelation(g, p.id, q.id, school ? 'classmate' : chance(g, 0.4) ? 'friend' : 'neighbour', gauss(g, 22, 18));
      }
    }
  }
  for (const b of g.businesses) {
    for (const s of b.staff) if (b.staff.length > 1) ensureRelation(g, s, pick(g, b.staff.filter((x) => x !== s)), 'colleague');
  }
}

/** Rich residents and the land trust own what the occupiers do not. */
export function assignLandlords(g: GameState): void {
  const rich = g.people.filter((p) => p.alive && ageOf(g, p) >= 32 && ['upper', 'wealthy'].includes(g.households[p.household].origin));
  for (const p of g.properties) {
    if (p.owner !== TRUST || p.kind === 'land') continue;
    if (chance(g, 0.42) && rich.length) p.owner = pick(g, rich).id;
  }
}

