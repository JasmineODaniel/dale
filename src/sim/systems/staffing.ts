import { type Business, type GameState, type Person, type SectorId } from '../core/types';
import { ROLE, ROLES, type RoleDef } from '../data/roles';
import { SECTORS } from '../data/sectors';
import { clamp } from '../core/util';
import { ageOf } from '../core/query';

export const FULL_TIME = 40;
export const PART_TIME = 14;

/** Every role that exists in this firm or public institution. */
export function rolesIn(g: GameState, b: Business): RoleDef[] {
  if (b.sector !== 'public') return ROLES.filter((r) => r.sectors.includes(b.sector));
  const inst = g.institutions.find((i) => i.business === b.id);
  return ROLES.filter((r) => r.sectors.includes('public') && inst && r.at?.includes(inst.kind));
}

/** The team a firm of this size would like to have. */
export function idealTeam(g: GameState, b: Business, size: number): RoleDef[] {
  const roles = rolesIn(g, b);
  if (!roles.length) return [];
  const count = new Map<RoleDef, number>();
  const team: RoleDef[] = [];
  for (let i = 0; i < size; i++) {
    let best = roles[0];
    let score = -1;
    for (const r of roles) {
      const n = count.get(r) ?? 0;
      if (r.rung >= 2 && (size < 4 || n >= 1 + Math.floor(size / 12))) continue;
      const s = (r.rung >= 2 && size >= 4 ? r.mix + 2 : r.mix) / (n + 1);
      if (s > score) [best, score] = [r, s];
    }
    count.set(best, (count.get(best) ?? 0) + 1);
    team.push(best);
  }
  return team;
}

/** The role this firm is most short of. */
export function missingRole(g: GameState, b: Business): RoleDef | null {
  const have = new Map<string, number>();
  for (const s of b.staff) {
    const r = g.people[s].job?.role;
    if (r) have.set(r, (have.get(r) ?? 0) + 1);
  }
  for (const v of g.vacancies) if (v.business === b.id) have.set(v.role, (have.get(v.role) ?? 0) + 1);
  for (const r of idealTeam(g, b, b.target)) {
    const n = have.get(r.id) ?? 0;
    if (n <= 0) return r;
    have.set(r.id, n - 1);
  }
  return null;
}

export const marketWage = (g: GameState, r: RoleDef): number => Math.max(g.economy.minWage, r.wage * g.economy.wageIndex);

/** Share of a role's requirements this person meets, 0 to about 1.5. Below 0.7 is a clear mismatch. */
export function fitFor(g: GameState, p: Person, r: RoleDef): number {
  const edu = p.edu.level >= r.edu ? 1 : p.edu.level === r.edu - 1 ? 0.45 : 0.15;
  const field = !r.field || r.edu < 3 || r.field.includes(p.edu.field) ? 1 : 0.35;
  const skill = r.need === 0 ? 0.9 + p.skills[r.skill] / 200 : clamp(p.skills[r.skill] / r.need, 0, 1.5);
  const years = r.years === 0 ? 1 : clamp((p.experience[r.track] ?? 0) / r.years, 0, 1.2);
  const apt = 0.8 + p.apt[r.apt] / 250;
  const record = 1 - p.record * 0.25;
  return edu * field * (0.25 + skill * 0.4 + years * 0.35) * apt * Math.max(0.3, record);
}

/** What one person contributes compared with an ordinary trained worker. */
export function productivity(g: GameState, p: Person): number {
  if (!p.job) return 0;
  const r = ROLE[p.job.role];
  const skill = clamp(0.55 + (p.skills[r.skill] - r.need) / 60, 0.45, 1.35);
  const state = 0.55 + p.health.body / 400 + p.health.mind / 400;
  return (p.job.hours / FULL_TIME) * skill * state * (0.7 + p.job.performance / 170) * (ageOf(g, p) > 70 ? 0.8 : 1);
}

/** Units the firm can produce this week. An owner who works in the business counts as labour. */
export function capacityOf(g: GameState, b: Business, ownerHours = 0): number {
  const s = SECTORS[b.sector as SectorId];
  let labour = 0;
  let lead = 0;
  for (const id of b.staff) {
    const p = g.people[id];
    if (!p.job) continue;
    labour += productivity(g, p);
    if (ROLE[p.job.role].rung >= 2) lead = Math.max(lead, p.skills.leadership / 100);
  }
  if (b.manager !== null && ownerHours > 0) {
    const m = g.people[b.manager];
    labour += (ownerHours / 40) * clamp(0.5 + (m.skills[s.skill] + m.skills.business) / 130, 0.5, 1.4) * (0.6 + m.health.body / 250);
    lead = Math.max(lead, m.skills.leadership / 120);
  }
  return labour * s.output * (1 + (b.equipment - 1) * 0.035) * (0.88 + lead * 0.22);
}
