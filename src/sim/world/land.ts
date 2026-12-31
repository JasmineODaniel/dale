import type { GameState, District, InstitutionKind, Property, PropertyKind } from '../core/types';
import { STATE, TRUST } from '../core/types';
import { GEOGRAPHY, TIERS } from '../data/geography';
import { gauss, pick, pickWeighted, rint, shuffle } from '../core/rng';
import { clamp } from '../core/util';

/** Streets run along every seventh row and column, leaving 6x6 blocks between them. */
export const BLOCK = 7;
export const BLOCKS_PER_SIDE = 3;
export const DISTRICT_SIZE = BLOCK * BLOCKS_PER_SIDE + 1;
export const isRoad = (x: number, y: number): boolean => x % BLOCK === 0 || y % BLOCK === 0;

export interface LandResult {
  /** Civic lots waiting for an institution, in district order. */
  civic: { property: Property; kind: InstitutionKind }[];
  /** Lots reserved for firms, by district. */
  flex: Map<number, Property[]>;
}

/** Lay out settlements, districts, streets and lots. No people yet. */
export function buildLand(g: GameState): LandResult {
  const out: LandResult = { civic: [], flex: new Map() };
  for (const seed of GEOGRAPHY) {
    const settlement = { id: g.settlements.length, name: seed.name, kind: seed.kind, x: seed.x, y: seed.y, blurb: seed.blurb, specialty: seed.specialty, districts: [] as number[] };
    g.settlements.push(settlement);
    for (const ds of seed.districts) {
      const t = TIERS[ds.tier];
      const d: District = {
        id: g.districts.length, settlement: settlement.id, name: ds.name, tier: ds.tier, size: DISTRICT_SIZE,
        safety: clamp(gauss(g, t.safety, 4), 10, 98), development: clamp(gauss(g, t.development, 4), 10, 98),
        priceIndex: t.price * (seed.kind === 'city' ? 1.08 : seed.kind === 'town' ? 0.92 : 0.85), properties: [],
      };
      g.districts.push(d);
      settlement.districts.push(d.id);
      layLots(g, d, ds.civic, out);
    }
  }
  return out;
}

function layLots(g: GameState, d: District, civic: InstitutionKind[], out: LandResult): void {
  const t = TIERS[d.tier];
  const centre = Math.floor((BLOCKS_PER_SIDE * BLOCKS_PER_SIDE) / 2);
  const queue = [...civic];
  const small: Property[] = [];
  for (let b = 0; b < BLOCKS_PER_SIDE ** 2; b++) {
    const bx = (b % BLOCKS_PER_SIDE) * BLOCK + 1;
    const by = Math.floor(b / BLOCKS_PER_SIDE) * BLOCK + 1;
    const civicBlock = b === centre || (queue.length > 0 && b === centre - 1 && civic.length > 3) || (queue.length > 0 && b === centre + 1 && civic.length > 7);
    if (civicBlock) {
      for (let i = 0; i < 4; i++) {
        const p = lot(g, d, b, bx + (i % 2) * 3, by + (i > 1 ? 3 : 0), 3, 3);
        // One corner of the central block stays open as the neighbourhood park.
        const kind = b === centre && i === 3 ? undefined : queue.shift();
        p.owner = STATE;
        if (kind) {
          p.kind = 'civic';
          out.civic.push({ property: p, kind });
        }
      }
    } else if (d.tier === 'rural' && b % 2 === 0) {
      for (let i = 0; i < 2; i++) {
        const p = lot(g, d, b, bx, by + i * 3, 6, 3);
        p.kind = 'farm';
        small.push(p);
      }
    } else if (d.tier === 'wealthy') {
      for (let i = 0; i < 4; i++) small.push(lot(g, d, b, bx + (i % 2) * 3, by + (i > 1 ? 3 : 0), 3, 3));
    } else {
      for (let i = 0; i < 6; i++) small.push(lot(g, d, b, bx + (i % 3) * 2, by + (i > 2 ? 3 : 0), 2, 3));
    }
  }
  const free = shuffle(g, small.filter((p) => p.kind === 'land'));
  const farms = small.filter((p) => p.kind === 'farm');
  const flex = free.splice(0, t.shops).concat(farms);
  out.flex.set(d.id, flex);
  for (const p of free.splice(t.land)) {
    p.kind = pickWeighted(g, t.homes, (h) => h[1])![0];
    p.units = p.kind === 'apartments' ? rint(g, 4, 6) : 1;
  }
}

function lot(g: GameState, d: District, block: number, x: number, y: number, w: number, dep: number): Property {
  const p: Property = {
    id: g.properties.length, district: d.id, block, x, y, w, d: dep, kind: 'land' as PropertyKind, units: 1,
    level: pick(g, d.tier === 'wealthy' ? [3, 4, 4, 5] : d.tier === 'low' ? [1, 1, 2] : [2, 2, 3]),
    condition: clamp(gauss(g, 45 + d.development * 0.45, 10), 15, 100),
    owner: TRUST, tenants: [], business: null, institution: null, rent: 0, ask: null, works: null,
  };
  g.properties.push(p);
  d.properties.push(p.id);
  return p;
}
