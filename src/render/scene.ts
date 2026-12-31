import type { GameState, Id, Look, Property, PropertyKind, Tier } from '../sim/core/types';
import type { InstitutionKind } from '../sim/core/types';
import { STATE } from '../sim/core/types';
import { ageOf } from '../sim/core/query';
import { seasonOf, type Season } from '../sim/core/time';
import { dayOf } from '../sim/systems/routine';
import { BLOCK, isRoad } from '../sim/world/land';

/**
 * A description of one neighbourhood with nothing about how it is drawn. The canvas renderer reads
 * this today; a 3D renderer could read the same thing.
 */
export interface Scene {
  district: Id;
  tier: Tier;
  size: number;
  season: Season;
  week: number;
  buildings: SceneBuilding[];
  walkers: Walker[];
}
export interface SceneBuilding {
  id: Id;
  x: number;
  y: number;
  w: number;
  d: number;
  kind: PropertyKind | 'park';
  civic: InstitutionKind | null;
  units: number;
  level: number;
  condition: number;
  building: boolean;
  occupied: boolean;
  open: boolean;
  forSale: boolean;
  mine: boolean;
  home: boolean;
  label: string | null;
}
export interface Walker {
  person: Id;
  look: Look;
  child: boolean;
  elder: boolean;
  me: boolean;
  trips: { at: number; path: [number, number][] }[];
}

export function buildScene(g: GameState, district: Id, player: Id | null): Scene {
  const d = g.districts[district];
  const me = player === null ? null : g.people[g.players[player].person];
  const myHome = me ? g.households[me.household].property : null;
  const buildings = d.properties.map((i): SceneBuilding => {
    const p = g.properties[i];
    const inst = p.institution !== null ? g.institutions[p.institution] : null;
    const firm = p.business !== null ? g.businesses[p.business] : null;
    return {
      id: p.id, x: p.x, y: p.y, w: p.w, d: p.d, kind: p.kind === 'land' && p.owner === STATE ? 'park' : p.kind, civic: inst?.kind ?? null, units: p.units, level: p.level,
      condition: p.condition, building: p.works !== null, occupied: p.tenants.length > 0, open: firm !== null, forSale: p.ask !== null, mine: me !== null && p.owner === me.id, home: p.id === myHome,
      label: inst?.name ?? firm?.name ?? null,
    };
  });
  return { district, tier: d.tier, size: d.size, season: seasonOf(g.week), week: g.week, buildings, walkers: walkersIn(g, district, me?.id ?? null) };
}

/** Everyone whose day passes through this neighbourhood, with the routes they walk. */
function walkersIn(g: GameState, district: Id, me: Id | null): Walker[] {
  const out: Walker[] = [];
  const lots = new Set(g.districts[district].properties);
  for (const p of g.people) {
    if (!p.alive) continue;
    const trips = dayOf(g, p).filter((t) => lots.has(t.from) || lots.has(t.to));
    if (!trips.length) continue;
    const age = ageOf(g, p);
    out.push({
      person: p.id, look: p.look, child: age < 13, elder: age > 68, me: p.id === me,
      trips: trips.map((t) => ({ at: t.at, path: route(lots.has(t.from) ? g.properties[t.from] : null, lots.has(t.to) ? g.properties[t.to] : null, g.districts[district].size, p.id) })),
    });
    if (out.length > 260 && me === null) break;
  }
  return out;
}

/** The spot on the pavement outside a building. */
export function doorOf(p: Pick<Property, 'x' | 'y' | 'w' | 'd'>): [number, number] {
  const cx = Math.floor(p.x + p.w / 2);
  const cy = Math.floor(p.y + p.d / 2);
  if ((p.y + p.d) % BLOCK === 0) return [cx, p.y + p.d];
  if (p.y % BLOCK === 1) return [cx, p.y - 1];
  if ((p.x + p.w) % BLOCK === 0) return [p.x + p.w, cy];
  return [p.x - 1, cy];
}

const cache = new Map<string, [number, number][]>();
function route(a: Property | null, b: Property | null, size: number, seed: number): [number, number][] {
  // People coming from elsewhere arrive at one of the streets that lead out of the district.
  const gates: [number, number][] = [[0, BLOCK], [BLOCK * 2, 0], [size - 1, BLOCK * 2], [BLOCK, size - 1]];
  const gate = gates[seed % gates.length];
  const from = a ? doorOf(a) : gate;
  const to = b ? doorOf(b) : gate;
  const key = `${size}:${from}:${to}`;
  let path = cache.get(key);
  if (!path) cache.set(key, (path = search(from, to, size)));
  return path;
}

/** Shortest way along the streets. */
function search(from: [number, number], to: [number, number], size: number): [number, number][] {
  const at = (x: number, y: number): number => y * size + x;
  const prev = new Int32Array(size * size).fill(-1);
  const queue = [at(...from)];
  prev[queue[0]] = queue[0];
  for (let i = 0; i < queue.length; i++) {
    const x = queue[i] % size;
    const y = Math.floor(queue[i] / size);
    if (x === to[0] && y === to[1]) break;
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size || !isRoad(nx, ny) || prev[at(nx, ny)] >= 0) continue;
      prev[at(nx, ny)] = queue[i];
      queue.push(at(nx, ny));
    }
  }
  if (prev[at(...to)] < 0) return [from, to];
  const out: [number, number][] = [];
  for (let k = at(...to); ; k = prev[k]) {
    out.push([k % size, Math.floor(k / size)]);
    if (prev[k] === k) break;
  }
  return out.reverse();
}

export interface Camera {
  x: number;
  y: number;
  zoom: number;
}
export type Target = { type: 'person'; id: Id } | { type: 'building'; id: Id } | null;

/** What any view of a neighbourhood has to be able to do. */
export interface WorldRenderer {
  setScene(scene: Scene): void;
  /** Draw a frame. `hour` is the time of day, 0 to 24. */
  frame(hour: number, ms: number): void;
  pick(px: number, py: number): Target;
  setHover(p: Target): void;
  focus(x: number, y: number): void;
  pan(dx: number, dy: number): void;
  zoomAt(px: number, py: number, factor: number): void;
  resize(w: number, h: number, dpr: number): void;
  /** Screen position of a building, for placing labels and cards. */
  locate(id: Id): { x: number; y: number } | null;
}
