import { PUBLIC, STATE, TRUST, type Business, type EduLevel, type FieldId, type GameState, type Institution, type InstitutionKind, type Person, type Property, type SectorId } from '../core/types';
import { chance, gauss, pick, pickWeighted, rint, rnd, shuffle } from '../core/rng';
import { clamp, nice } from '../core/util';
import { ageOf, commutable, settlementOf } from '../core/query';
import { FIRM_WORDS, PROPERTY_ROADS } from '../data/names';
import { TIERS } from '../data/geography';
import { PRIVATE_SECTORS, SECTORS } from '../data/sectors';
import type { RoleDef } from '../data/roles';
import { CLASS_WAGE } from '../data/backgrounds';
import { idealTeam, marketWage } from '../systems/staffing';
import { fairRent } from '../systems/valuation';
import { educate } from './people';
import type { LandResult } from './land';

const INSTITUTION_STAFF: Record<InstitutionKind, number> = {
  primary: 2, secondary: 4, vocational: 3, university: 6, hospital: 8, clinic: 2, police: 3, council: 4, bank: 2, market: 1, cinema: 1, station: 1, library: 1,
};

export function emptyLedger(): Business['last'] {
  return { sold: 0, revenue: 0, wages: 0, inputs: 0, rent: 0, other: 0, interest: 0, tax: 0, profit: 0 };
}

export function makeBusiness(g: GameState, o: Partial<Business> & Pick<Business, 'name' | 'sector' | 'settlement'>): Business {
  const b: Business = {
    id: g.businesses.length, property: null, founded: g.week, closed: null, state: false, owners: [], manager: null, cash: 0, staff: [], target: 1,
    quality: 50, reputation: 45, price: 1, pay: 1, stock: 0, autoStock: true, marketing: 0, equipment: 1, listed: false, sharePrice: 0, shares: 0,
    contracts: [], red: 0, last: emptyLedger(), history: [], offer: null, ...o,
  };
  g.businesses.push(b);
  if (b.property !== null) g.properties[b.property].business = b.id;
  return b;
}

export function firmName(g: GameState, sector: SectorId): string {
  const words = FIRM_WORDS[sector];
  const used = new Set(g.businesses.map((b) => b.name));
  for (let i = 0; i < 30; i++) {
    const name = `${pick(g, i > 10 ? PROPERTY_ROADS : words.front)} ${pick(g, words.back)}`;
    if (!used.has(name)) return name;
  }
  return `${pick(g, PROPERTY_ROADS)} & ${pick(g, PROPERTY_ROADS)} ${pick(g, words.back)}`;
}

export function openInstitutions(g: GameState, civic: LandResult['civic']): void {
  let unis = 0;
  for (const { property: p, kind } of civic) {
    const d = g.districts[p.district];
    const town = g.settlements[d.settlement];
    const t = TIERS[d.tier];
    const school = kind === 'primary' || kind === 'secondary';
    const isPrivate = (school && (d.tier === 'wealthy' || (d.tier === 'middle' && chance(g, 0.5)))) || (kind === 'clinic' && d.tier === 'wealthy') || (kind === 'university' && unis++ === 1);
    const quality = clamp(gauss(g, t.school + (isPrivate ? 7 : 0) + (kind === 'university' ? 14 : 0), 5), 20, 97);
    const names: Record<InstitutionKind, string> = {
      primary: `${d.name} ${isPrivate ? 'Preparatory' : 'Primary School'}`, secondary: isPrivate ? `${d.name} Academy` : `${d.name} High School`,
      vocational: `${town.name} Technical Institute`, university: isPrivate ? `${town.name} University College` : `University of ${town.name}`,
      hospital: `${town.name} General Hospital`, clinic: isPrivate ? `${d.name} Medical Suites` : `${d.name} Clinic`, police: `${d.name} Police Station`,
      council: `${town.name} Council`, bank: `${g.config.country} National Bank, ${d.name}`, market: `${d.name} Market Hall`, cinema: `The ${d.name} Picturehouse`,
      station: `${town.name} Station`, library: `${d.name} Library`,
    };
    const fees: Partial<Record<InstitutionKind, [number, number]>> = { primary: [3, 125], secondary: [7, 205], vocational: [38, 60], university: [92, 265], clinic: [0.35, 1.25], hospital: [0.4, 1.3] };
    const b = makeBusiness(g, { name: names[kind], sector: 'public', settlement: town.id, property: p.id, state: true, owners: [{ owner: isPrivate ? TRUST : STATE, share: 1 }], target: INSTITUTION_STAFF[kind], quality, reputation: quality, founded: g.week - rint(g, 500, 4000), pay: isPrivate ? 1.15 : 1 });
    const inst: Institution = {
      id: g.institutions.length, kind, name: names[kind], settlement: town.id, property: p.id, business: b.id, state: !isPrivate, quality,
      fee: fees[kind]?.[isPrivate ? 1 : 0] ?? 0, entry: kind === 'university' ? (isPrivate ? 58 : 68) : kind === 'secondary' && isPrivate ? 52 : 0,
    };
    g.institutions.push(inst);
    p.institution = inst.id;
  }
}

/** Found the country's firms, in premises, with owners drawn from the people who live there. */
export function foundFirms(g: GameState, flex: LandResult['flex']): void {
  const lots = [...flex.values()].flat();
  const residents = g.settlements.map((s) => g.people.filter((p) => p.alive && settlementOf(g, p).id === s.id).length);
  const adults = shuffle(g, g.people.filter((p) => p.alive && ageOf(g, p) >= 26 && ageOf(g, p) < 66));
  const rank = { struggling: 0, low: 0.4, average: 1, middle: 1.6, upper: 4, wealthy: 14 };
  const listedLeft = new Map<SectorId, number>(PRIVATE_SECTORS.filter((s) => !SECTORS[s].local).map((s) => [s, s === 'farming' ? 0 : 1]));
  for (const sector of PRIVATE_SECTORS) {
    const def = SECTORS[sector];
    for (let i = 0; i < def.firms; i++) {
      const open = lots.filter((p) => p.business === null && (sector === 'farming' ? p.kind === 'farm' : p.kind !== 'farm'));
      const where = pickWeighted(g, open, (p) => {
        const d = g.districts[p.district];
        const s = g.settlements[d.settlement];
        if (def.local) return residents[s.id] * (d.tier === 'commercial' ? 1.6 : 1) / Math.max(1, open.filter((q) => g.districts[q.district].settlement === s.id).length);
        return (s.specialty === sector ? 6 : 1) * (d.tier === 'commercial' ? 5 : def.premises[0] === 'factory' && d.tier === 'low' ? 5 : 0.4);
      });
      if (!where) continue;
      where.kind = pick(g, def.premises);
      const settlement = g.districts[where.district].settlement;
      const b = makeBusiness(g, {
        name: firmName(g, sector), sector, settlement, property: where.id, target: rint(g, def.size[0], def.size[1]),
        quality: clamp(gauss(g, 54, 11), 20, 92), reputation: clamp(gauss(g, 52, 12), 15, 92), price: clamp(gauss(g, 1, 0.05), 0.85, 1.2),
        pay: clamp(gauss(g, 1, 0.07), 0.85, 1.25), equipment: rint(g, 1, 4), founded: g.week - rint(g, 60, 1800),
      });
      const left = listedLeft.get(sector) ?? 0;
      if (left > 0) {
        listedLeft.set(sector, left - 1);
        b.target = Math.round(def.size[1] * 1.2);
        b.listed = true;
        b.shares = 100000;
        b.owners = [{ owner: PUBLIC, share: 1 }];
      } else {
        const owner = pickWeighted(g, adults.filter((p) => commutable(g, settlementOf(g, p).id, settlement)), (p) =>
          (rank[g.households[p.household].origin] * (0.4 + p.traits.nerve / 100)) / (1 + g.businesses.filter((x) => x.owners.some((o) => o.owner === p.id)).length * 2));
        const boss = owner ?? pick(g, adults);
        b.owners = [{ owner: boss.id, share: 1 }];
        b.manager = boss.id;
        boss.skills.business = clamp(boss.skills.business + 22);
        boss.skills.leadership = clamp(boss.skills.leadership + 14);
        boss.skills[def.skill] = clamp(boss.skills[def.skill] + 18);
      }
    }
  }
  // Whatever nobody took stays as an empty shop or an open plot.
  for (const p of lots) if (p.business === null && p.kind !== 'farm') p.kind = chance(g, 0.5) ? 'shop' : 'land';
}

const FIELDS_BY_LEVEL: Record<number, FieldId[]> = {
  3: ['trades', 'trades', 'care', 'hospitality', 'computing'], 4: ['business', 'science', 'arts', 'engineering', 'teaching', 'computing', 'law'],
};

/** Put residents into jobs, then give them the schooling and years that job implies. */
export function staffEmployers(g: GameState): void {
  const isBoss = new Set(g.businesses.map((b) => b.manager).filter((x) => x !== null));
  const pool = new Set(g.people.filter((p) => p.alive && !isBoss.has(p.id) && ageOf(g, p) >= 19 && ageOf(g, p) < 66));
  const labour = pool.size * 0.93;
  const wanted = g.businesses.reduce((s, b) => s + b.target, 0);
  const scale = Math.min(1.15, labour / wanted);
  for (const b of g.businesses) if (!b.state) b.target = Math.max(1, Math.round(b.target * scale + rnd(g) * 0.4 - 0.2));
  const slots: { b: Business; r: RoleDef }[] = g.businesses.flatMap((b) => idealTeam(g, b, b.target).map((r) => ({ b, r })));
  slots.sort((x, y) => y.r.wage - x.r.wage);
  for (const { b, r } of slots) {
    const cands: Person[] = [];
    for (const p of pool) if (commutable(g, settlementOf(g, p).id, b.settlement)) cands.push(p);
    const p = pickWeighted(g, cands, (c) => {
      const age = ageOf(g, c);
      const eduAge = r.edu === 4 ? 22 : r.edu === 3 ? 20 : 18;
      if (age < eduAge + r.years) return 0;
      const gap = Math.log(CLASS_WAGE[g.households[c.household].origin] / r.wage);
      return Math.exp(-gap * gap * 5) * (0.3 + c.apt[r.apt] / 100);
    });
    if (!p) continue;
    pool.delete(p);
    hireAtStart(g, p, b, r);
  }
  // Everyone else: schooling to match their background, and a stretch out of work or in retirement.
  for (const p of g.people) {
    if (!p.alive || p.job) continue;
    const age = ageOf(g, p);
    if (age < 18) {
      if (age >= 12) p.edu.level = 1;
      continue;
    }
    const c = g.households[p.household].origin;
    const level = pickWeighted(g, [1, 2, 3, 4] as EduLevel[], (l) => ({ struggling: [6, 4, 1, 0], low: [3, 6, 2, 0.5], average: [1, 6, 4, 2], middle: [0, 3, 3, 6], upper: [0, 1, 1, 9], wealthy: [0, 2, 0.5, 8] })[c][l - 1])!;
    if (p.edu.level === 0) educate(g, p, level, level < 3 ? 'general' : pick(g, FIELDS_BY_LEVEL[level]));
    if (age >= 66) p.retired = true;
    p.experience[pick(g, ['sales', 'office', 'trades', 'industry'])] = Math.max(0, Math.min(30, age - 22) * rnd(g));
    p.jobless = age >= 66 ? 0 : rint(g, 1, 40);
  }
}

function hireAtStart(g: GameState, p: Person, b: Business, r: RoleDef): void {
  const age = ageOf(g, p);
  educate(g, p, Math.max(r.edu, age > 18 && chance(g, 0.6) ? 2 : 1) as EduLevel, r.edu >= 3 ? pick(g, r.field ?? FIELDS_BY_LEVEL[r.edu]) : 'general');
  p.skills[r.skill] = clamp(Math.max(p.skills[r.skill], r.need + gauss(g, 8, 7)));
  p.experience[r.track] = clamp(rnd(g) * (age - 18), r.years, 40);
  const inRole = Math.min(age - 18, p.experience[r.track] - r.years);
  p.job = {
    business: b.id, role: r.id, wage: nice(marketWage(g, r) * b.pay * (0.95 + Math.min(0.25, inRole * 0.02))), since: g.week - Math.floor(rnd(g) * Math.min(12, inRole + 0.5) * 52),
    performance: clamp(gauss(g, 56, 10)), standing: clamp(gauss(g, 52, 12)), lastRaise: g.week - rint(g, 0, 60),
  };
  b.staff.push(p.id);
}

/** Who each firm pays rent to. Owners sometimes own the building as well. */
export function settlePremises(g: GameState): void {
  for (const b of g.businesses) {
    if (b.property === null || b.state) continue;
    const p: Property = g.properties[b.property];
    if (!b.listed && chance(g, b.sector === 'farming' ? 0.8 : 0.35)) p.owner = b.owners[0].owner;
    p.rent = fairRent(g, p);
  }
}
