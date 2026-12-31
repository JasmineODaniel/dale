import { noise } from '../sim/core/rng';
import { lerp } from '../sim/core/util';
import { Brush, project } from './brush';
import { bush, hedge, tree } from './nature';
import { AWNINGS, GRASS, ROOFS, WALLS } from './palette';
import type { SceneBuilding } from './scene';
import type { Tier } from '../sim/core/types';

const STOREY = 0.62;
const LIT = '#ffd98a';

interface Site {
  b: Brush;
  s: SceneBuilding;
  tier: Tier;
  /** Repeatable chance for this building. */
  r: (k: number) => number;
  /** Colours fade as a building falls into disrepair. */
  wall: string;
  roof: string;
}

const mixHex = (a: string, c: string, k: number): string => {
  const p = (h: string, i: number): number => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(lerp(p(a, i), p(c, i), k)).toString(16).padStart(2, '0')).join('')}`;
};
const faded = new Map<string, string>();
function worn(hex: string, condition: number): string {
  const step = Math.floor(Math.max(0, 70 - condition) / 12);
  if (step <= 0) return hex;
  const key = hex + step;
  if (!faded.has(key)) faded.set(key, mixHex(hex, '#8b867a', step * 0.12));
  return faded.get(key)!;
}

/** Everything on one lot, back to front. Lots never overlap, so each can be painted whole. */
export function drawLot(b: Brush, s: SceneBuilding, tier: Tier): void {
  const r = (k: number): number => noise(s.id, k, 77);
  const pickFrom = (list: string[], k: number): string => list[Math.floor(r(k) * list.length)];
  const set = s.kind === 'villa' ? [...WALLS.stone, WALLS.render[0], WALLS.render[5]] : s.kind === 'cottage' ? [...WALLS.stone, ...WALLS.render]
    : s.kind === 'terrace' ? (tier === 'low' ? WALLS.brick : [...WALLS.brick, ...WALLS.bright]) : s.kind === 'apartments' ? [...WALLS.render, ...WALLS.brick]
      : s.kind === 'office' ? WALLS.glass : s.kind === 'workshop' || s.kind === 'factory' ? WALLS.metal : s.kind === 'shop' ? [...WALLS.render, ...WALLS.bright, ...WALLS.brick] : WALLS.render;
  const site: Site = { b, s, tier, r, wall: worn(pickFrom(set, 1), s.condition), roof: worn(pickFrom(ROOFS, 2), s.condition) };
  if (s.building) return works(site);
  switch (s.kind) {
    case 'cottage': return cottage(site);
    case 'terrace': return terrace(site);
    case 'house': return house(site);
    case 'villa': return villa(site);
    case 'apartments': return apartments(site);
    case 'farm': return farm(site);
    case 'shop': return shop(site);
    case 'office': return office(site);
    case 'workshop': return workshop(site);
    case 'factory': return factory(site);
    case 'civic': return civic(site);
    case 'park': return park(site);
    case 'land': return emptyLot(site);
  }
}

/** Are the lights on in this window right now? */
function lit({ b, s, r }: Site, k: number): boolean {
  if (b.dark < 0.25) return false;
  const h = b.hour;
  const homey = s.occupied || s.kind === 'civic';
  const late = h > 23 || h < 5.5 ? 0.1 : h > 21.8 ? 0.5 : 0.78;
  const work = s.open && !homey ? (h > 20.5 || h < 6 ? 0.12 : 0.6) : 0;
  return r(k + 300) < (homey ? late : work);
}

/** Rows of windows on both visible walls. */
function windows(site: Site, x0: number, y0: number, x1: number, y1: number, z0: number, floors: number, opt: { w?: number; gap?: number; h?: number; door?: boolean; storey?: number } = {}): void {
  const { b } = site;
  const st = opt.storey ?? STOREY;
  const w = opt.w ?? 0.2;
  const gap = opt.gap ?? 0.44;
  const h = opt.h ?? 0.3;
  const glass = '#5f7f8c';
  for (let f = 0; f < floors; f++) {
    const z = z0 + f * st + st * 0.34;
    const nx = Math.max(1, Math.floor((x1 - x0) / gap));
    const ny = Math.max(1, Math.floor((y1 - y0) / gap));
    for (let i = 0; i < nx; i++) {
      const cx = x0 + ((i + 0.5) / nx) * (x1 - x0);
      if (opt.door && f === 0 && i === Math.floor(nx / 2)) continue;
      const on = lit(site, f * 20 + i);
      b.poly([project(cx - w / 2, y1, z), project(cx + w / 2, y1, z), project(cx + w / 2, y1, z + h), project(cx - w / 2, y1, z + h)], on ? LIT : b.tint(glass, 1.1));
      if (site.tier !== 'low') b.line([project(cx - w / 2 - 0.02, y1, z), project(cx + w / 2 + 0.02, y1, z)], b.tint('#f4efe2', 1), 1.2);
    }
    for (let i = 0; i < ny; i++) {
      const cy = y0 + ((i + 0.5) / ny) * (y1 - y0);
      const on = lit(site, f * 20 + i + 10);
      b.poly([project(x1, cy - w / 2, z), project(x1, cy + w / 2, z), project(x1, cy + w / 2, z + h), project(x1, cy - w / 2, z + h)], on ? '#f3c674' : b.tint(glass, 0.82));
    }
  }
}
function door(site: Site, x: number, y: number, hex: string, z0 = 0, w = 0.22, h = 0.44): void {
  site.b.poly([project(x - w / 2, y, z0), project(x + w / 2, y, z0), project(x + w / 2, y, z0 + h), project(x - w / 2, y, z0 + h)], site.b.tint(hex, 0.95));
}
function chimney(site: Site, x: number, y: number, z: number, smoke: boolean): void {
  const { b } = site;
  b.box(x, y, x + 0.16, y + 0.16, z, z + 0.42, '#8f5a48');
  if (smoke && site.s.occupied && (b.season === 'winter' || b.season === 'autumn')) puff(b, x + 0.08, y + 0.08, z + 0.5, 3, site.s.id);
}
function puff(b: Brush, x: number, y: number, z: number, size: number, seed: number): void {
  const c = b.ctx;
  for (let i = 0; i < 4; i++) {
    const k = (b.t * 0.22 + i / 4 + noise(seed, 9)) % 1;
    const [sx, sy] = project(x, y, z + k * 0.9);
    c.globalAlpha = (1 - k) * 0.4;
    b.ellipse(sx + k * 14, sy, size * (0.6 + k * 1.4), size * (0.5 + k), b.tint('#eef0ec'));
  }
  c.globalAlpha = 1;
}

/** Gardens take the side of the lot away from the street. */
const facesSouth = (s: SceneBuilding): boolean => (s.y + s.d) % 7 === 0;

function garden({ b, s, r, tier }: Site, density: number): void {
  const edge = tier === 'wealthy' ? '#5d8f58' : tier === 'low' ? '#a59b86' : tier === 'rural' ? '#a08a68' : '#7ba06a';
  hedge(b, s.x + 0.08, s.y + 0.08, s.x + 0.08, s.y + s.d - 0.08, edge);
  if (!facesSouth(s)) return;
  for (let i = 0; i < density; i++) if (r(20 + i) < 0.7) bush(b, s.x + 0.25 + r(30 + i) * (s.w - 0.5), s.y + 0.25 + r(40 + i) * 0.25, s.id + i);
}
function frontage({ b, s, r, tier }: Site, trees: number): void {
  const back = !facesSouth(s);
  const y0 = s.y + s.d - (back ? 0.75 : 0.35);
  for (let i = 0; i < trees; i++) if (r(50 + i) < 0.62) tree(b, s.x + 0.4 + r(60 + i) * (s.w - 0.8), y0 + (back ? r(70 + i) * 0.4 : 0), s.id * 7 + i, back ? 0.9 : 0.62);
  if (!back) for (let i = 0; i < 3; i++) if (r(80 + i) < 0.6) bush(b, s.x + 0.3 + r(90 + i) * (s.w - 0.6), s.y + s.d - 0.22, s.id + i * 3);
  if (back && r(95) < 0.4 && s.occupied && tier !== 'wealthy' && b.dark < 0.5) washing(b, s.x + 0.4, s.y + s.d - 0.5, s.w - 0.9, s.id);
}
/** Clothes on a line. A lived-in back garden, and nothing more. */
function washing(b: Brush, x: number, y: number, len: number, seed: number): void {
  b.line([project(x, y), project(x, y, 0.42)], b.tint('#8a8172'), 1);
  b.line([project(x + len, y), project(x + len, y, 0.42)], b.tint('#8a8172'), 1);
  b.line([project(x, y, 0.4), project(x + len, y, 0.4)], b.tint('#f4efe2'), 0.7);
  const n = Math.floor(len / 0.24);
  for (let i = 0; i < n; i++) if (noise(seed, 11, i) < 0.7) {
    const u = x + 0.06 + i * 0.24;
    const sway = Math.sin(b.t * 2 + i) * 0.02;
    b.poly([project(u, y, 0.4), project(u + 0.16, y, 0.4), project(u + 0.16 + sway, y, 0.17), project(u + sway, y, 0.17)], b.tint(['#f4efe2', '#d97b8f', '#6f9fc0', '#e3b04c'][Math.floor(noise(seed, 12, i) * 4)]));
  }
}

const inset = (s: SceneBuilding, side: number, depth: number, front = 0.5): [number, number, number, number] =>
  facesSouth(s) ? [s.x + side, s.y + s.d - front - depth, s.x + s.w - side, s.y + s.d - front] : [s.x + side, s.y + front * 0.6, s.x + s.w - side, s.y + front * 0.6 + depth];

function cottage(k: Site): void {
  const { b, s } = k;
  garden(k, 4);
  const [x0, y0, x1, y1] = inset(s, 0.38, 1.05, 0.8);
  b.shadow(x0, y0, x1, y1, 0.45);
  const h = 0.62;
  b.left(x0, x1, y1, 0, h, k.wall);
  b.right(x1, y0, y1, 0, h, k.wall);
  windows(k, x0, y0, x1, y1, -0.03, 1, { gap: 0.4, door: true, w: 0.17, h: 0.24 });
  door(k, (x0 + x1) / 2, y1, '#5c7a5f', 0, 0.2, 0.4);
  b.gable(x0, y0, x1, y1, h, 0.58, k.roof === ROOFS[2] ? k.roof : '#8d7a55', k.wall, 0.13);
  chimney(k, x0 + 0.16, (y0 + y1) / 2 - 0.08, h + 0.42, true);
  frontage(k, 2);
}

function terrace(k: Site): void {
  const { b, s, r } = k;
  garden(k, 0);
  const [x0, y0, x1, y1] = inset(s, 0.03, 1.55, 0.42);
  const h = STOREY * 2;
  b.shadow(x0, y0, x1, y1, 0.7);
  b.left(x0, x1, y1, 0, h, k.wall);
  b.right(x1, y0, y1, 0, h, k.wall);
  windows(k, x0, y0, x1, y1, 0, 2, { gap: 0.62, door: true, w: 0.24 });
  door(k, x0 + ((Math.floor(3 / 2) + 0.5) / 3) * (x1 - x0), y1, AWNINGS[Math.floor(r(3) * 6)]);
  if (s.condition < 38) b.poly([project(x0 + 0.2, y1, 0.5), project(x0 + 0.5, y1, 0.42), project(x0 + 0.45, y1, 0.9), project(x0 + 0.24, y1, 1)], b.tint('#6f6a60', 0.9));
  b.gable(x0, y0, x1, y1, h, 0.5, k.roof, k.wall, 0.05);
  chimney(k, x1 - 0.3, (y0 + y1) / 2 - 0.1, h + 0.36, r(4) < 0.6);
  if (r(5) < 0.3) b.line([project(x0 + 0.3, (y0 + y1) / 2, h + 0.5), project(x0 + 0.3, (y0 + y1) / 2, h + 0.86)], b.tint('#4b4f4e'), 1);
  frontage(k, facesSouth(s) ? 0 : 1);
}

function house(k: Site): void {
  const { b, s, r } = k;
  garden(k, 4);
  const [x0, y0, x1, y1] = inset(s, 0.24, 1.35, 0.62);
  const h = STOREY * 2;
  b.shadow(x0, y0, x1, y1, 0.7);
  b.left(x0, x1, y1, 0, h, k.wall);
  b.right(x1, y0, y1, 0, h, k.wall);
  windows(k, x0, y0, x1, y1, 0, 2, { gap: 0.5, door: true });
  const dx = x0 + ((Math.floor(Math.floor((x1 - x0) / 0.5) / 2) + 0.5) / Math.floor((x1 - x0) / 0.5)) * (x1 - x0);
  door(k, dx, y1, '#7a3f35');
  if (r(6) < 0.5) b.hip(x0, y0, x1, y1, h, 0.58, k.roof, 0.14);
  else b.gable(x0, y0, x1, y1, h, 0.6, k.roof, k.wall, 0.12);
  chimney(k, x0 + 0.5, (y0 + y1) / 2 - 0.08, h + 0.4, true);
  // Porch
  b.box(dx - 0.2, y1, dx + 0.2, y1 + 0.16, 0.5, 0.56, '#f1ebdc');
  if (s.level > 3) b.flat(x0 + 0.5, (y0 + y1) / 2 + 0.25, x0 + 0.95, y1 - 0.05, '#2f4a63', h + 0.3);
  frontage(k, 2);
}

function villa(k: Site): void {
  const { b, s, r } = k;
  garden(k, 5);
  const south = facesSouth(s);
  const pool = !south || s.level > 3;
  const [x0, y0, x1, y1] = inset(s, 0.35, 1.45, south ? 0.8 : 0.4);
  const mid = x0 + (x1 - x0) * 0.58;
  const h = STOREY * 2.1;
  b.shadow(x0, y0, x1, y1, 0.75);
  b.left(x0, x1, y1, 0, STOREY, k.wall);
  b.right(x1, y0, y1, 0, STOREY, k.wall);
  windows(k, mid, y0, x1, y1, 0, 1, { gap: 0.42, w: 0.3, h: 0.36 });
  b.flat(x0, y0, x1, y1, '#cdbfa2', STOREY);
  b.left(x0, mid, y1, 0, h, k.wall);
  b.right(mid, y0, y1, STOREY, h, k.wall);
  windows(k, x0, y0, mid, y1, 0, 2, { gap: 0.46, w: 0.26, h: 0.36, door: true });
  door(k, x0 + (mid - x0) * 0.5, y1, '#3b2f28', 0, 0.28, 0.5);
  b.hip(x0, y0, mid, y1, h, 0.42, r(7) < 0.5 ? '#a4623f' : '#5b636b', 0.16);
  for (let i = 0; i < 4; i++) b.line([project(mid + 0.1 + i * 0.28, y1 - 0.06, STOREY), project(mid + 0.1 + i * 0.28, y1 - 0.06, STOREY + 0.16)], b.tint('#f4efe2'), 1.2);
  b.line([project(mid, y1 - 0.06, STOREY + 0.16), project(x1, y1 - 0.06, STOREY + 0.16)], b.tint('#f4efe2'), 1.2);
  if (pool) {
    const py = s.y + s.d - (south ? 0.62 : 0.95);
    b.flat(s.x + 1.3, py, s.x + 2.55, py + (south ? 0.4 : 0.62), '#efe6d2');
    b.flat(s.x + 1.38, py + 0.06, s.x + 2.47, py + (south ? 0.34 : 0.56), b.season === 'winter' ? '#9db8bb' : '#5fb7c4', 0, 1 + Math.sin(b.t * 1.4) * 0.03);
  }
  tree(b, s.x + 0.4, s.y + s.d - 0.4, s.id * 5, 0.95);
  if (r(8) < 0.6) tree(b, s.x + 0.95, s.y + s.d - 0.25, s.id * 5 + 1, 0.7);
  hedge(b, s.x + 0.1, s.y + s.d - 0.06, s.x + s.w - 0.1, s.y + s.d - 0.06, '#5d8f58', 0.1);
}

function apartments(k: Site): void {
  const { b, s, r } = k;
  garden(k, 1);
  const [x0, y0, x1, y1] = inset(s, 0.16, 1.8, 0.4);
  const floors = Math.max(3, Math.ceil(s.units / 2) + 1);
  const h = floors * 0.56;
  b.shadow(x0, y0, x1, y1, 1.1);
  b.left(x0, x1, y1, 0, h, k.wall);
  b.right(x1, y0, y1, 0, h, k.wall);
  windows(k, x0, y0, x1, y1, 0, floors, { gap: 0.42, w: 0.2, h: 0.27, storey: 0.56, door: true });
  door(k, x0 + ((x1 - x0) * 1.5 * (Math.floor((x1 - x0) / 0.42) > 3 ? 5 / 3 / 2 : 1)) / 3, y1, '#39464c', 0, 0.26, 0.44);
  for (let f = 1; f < floors; f++) {
    const z = f * 0.56;
    b.box(x0 + 0.1, y1, x0 + 0.62, y1 + 0.14, z, z + 0.05, '#d9d2c1');
    b.line([project(x0 + 0.1, y1 + 0.14, z + 0.2), project(x0 + 0.62, y1 + 0.14, z + 0.2)], b.tint('#55605d'), 1);
    if (r(100 + f) < 0.4) b.ellipse(...project(x0 + 0.5, y1 + 0.14, z + 0.14), 3, 2.6, b.tint('#5f9355'));
  }
  b.flat(x0 - 0.03, y0 - 0.03, x1 + 0.03, y1 + 0.03, '#b7b1a2', h, 1);
  b.flat(x0 + 0.08, y0 + 0.08, x1 - 0.08, y1 - 0.08, '#98948a', h, 1);
  b.box(x0 + 0.3, y0 + 0.4, x0 + 0.75, y0 + 0.85, h, h + 0.3, '#c9c2b0');
  if (r(9) < 0.6) {
    b.box(x1 - 0.6, y0 + 0.5, x1 - 0.25, y0 + 0.85, h + 0.12, h + 0.48, '#7b8f94');
    b.line([project(x1 - 0.6, y0 + 0.85, h), project(x1 - 0.6, y0 + 0.85, h + 0.12)], b.tint('#444'), 1);
  }
  frontage(k, facesSouth(s) ? 1 : 2);
}

function farm(k: Site): void {
  const { b, s, r } = k;
  const crop = { spring: ['#8fbf5c', '#a5876a'], summer: ['#d9bc4f', '#c9a63e'], autumn: ['#a5876a', '#94785c'], winter: ['#b8b09b', '#a9a08a'] }[b.season];
  const fx = s.x + 2.3;
  for (let i = 0; i < 9; i++) b.flat(fx, s.y + 0.2 + i * 0.29, s.x + s.w - 0.2, s.y + 0.2 + i * 0.29 + 0.17, crop[i % 2]);
  if (b.season === 'spring' || b.season === 'summer') {
    for (let i = 0; i < 9; i += 2) for (let j = 0; j < 13; j++) {
      const [sx, sy] = project(fx + 0.15 + j * 0.27, s.y + 0.28 + i * 0.29);
      b.ellipse(sx, sy - 2.4, 1.7, 2.8 + Math.sin(b.t + j) * 0.2, b.tint(b.season === 'summer' ? '#e6cd68' : '#7fb35a', 1));
    }
  }
  b.flat(s.x + 0.1, s.y + 0.2, s.x + 2.1, s.y + 2.8, '#c9b48c');
  const [x0, y0, x1, y1] = [s.x + 0.3, s.y + 0.35, s.x + 1.9, s.y + 1.55];
  b.shadow(x0, y0, x1, y1, 0.7);
  const red = worn('#a8452f', s.condition);
  b.left(x0, x1, y1, 0, 0.85, red);
  b.right(x1, y0, y1, 0, 0.85, red);
  door(k, x0 + 0.8, y1, '#f1ebdc', 0, 0.62, 0.62);
  door(k, x0 + 0.8, y1, '#8d3626', 0.03, 0.52, 0.54);
  b.gable(x0, y0, x1, y1, 0.85, 0.62, '#6e5a50', red, 0.1);
  if (r(10) < 0.6) {
    const [sx, sy] = project(s.x + 0.55, s.y + 2.3);
    b.ellipse(sx, sy, 9, 4.6, b.tint('#8f9a98', 0.8));
    b.poly([[sx - 9, sy], [sx + 9, sy], [sx + 9, sy - 32], [sx - 9, sy - 32]], b.tint('#c3cbc7', 0.92));
    b.ellipse(sx, sy - 32, 9, 7, b.tint('#dfe5e0'));
  }
  // Animals in the yard, facing whichever way they like.
  for (let i = 0; i < 3; i++) {
    const ax = s.x + 1 + r(110 + i) * 1.05 + Math.sin(b.t * 0.15 + i * 2) * 0.08;
    const [sx, sy] = project(ax, s.y + 1.95 + r(120 + i) * 0.65);
    b.ellipse(sx, sy - 3.4, 4.2, 2.7, b.tint(r(130) < 0.5 ? '#f1ebdc' : '#8a5f43'));
    b.ellipse(sx + 4, sy - 5, 1.7, 1.6, b.tint('#4a3b32'));
  }
  hedge(b, s.x + 0.05, s.y + s.d - 0.05, s.x + s.w - 0.05, s.y + s.d - 0.05, '#a08a68', 0.1);
  if (!s.open) sign(k, 'Idle');
}

function shop(k: Site): void {
  const { b, s, r } = k;
  const floors = s.level > 2 ? 2 : 1 + (r(11) < 0.5 ? 1 : 0);
  const [x0, y0, x1, y1] = inset(s, 0.06, 1.95, 0.42);
  const h = 0.78 + (floors - 1) * STOREY;
  b.flat(s.x, s.y, s.x + s.w, s.y + s.d, '#cfc6b3');
  b.shadow(x0, y0, x1, y1, 0.7);
  b.left(x0, x1, y1, 0, h, k.wall);
  b.right(x1, y0, y1, 0, h, k.wall);
  if (floors > 1) windows(k, x0, y0, x1, y1, 0.74, floors - 1, { gap: 0.5 });
  const hue = AWNINGS[Math.floor(r(12) * AWNINGS.length)];
  const glass = s.open ? (b.dark > 0.25 && b.hour < 21 && b.hour > 6 ? LIT : b.tint('#86a9ad', 1.05)) : b.tint('#8c8778');
  const pane = (u0: number, u1: number): void => b.poly([project(u0, y1, 0.08), project(u1, y1, 0.08), project(u1, y1, 0.46), project(u0, y1, 0.46)], glass);
  pane(x0 + 0.12, x0 + 0.86);
  pane(x1 - 0.55, x1 - 0.1);
  door(k, x0 + 1.12, y1, s.open ? '#33434a' : '#7b766a', 0, 0.28, 0.48);
  if (s.open) {
    // Striped awning over the window
    const n = 8;
    for (let i = 0; i < n; i++) {
      const u0 = x0 + 0.05 + (i / n) * (x1 - x0 - 0.1);
      const u1 = x0 + 0.05 + ((i + 1) / n) * (x1 - x0 - 0.1);
      b.poly([project(u0, y1, 0.66), project(u1, y1, 0.66), project(u1, y1 + 0.32, 0.5), project(u0, y1 + 0.32, 0.5)], b.tint(i % 2 ? '#f6efdf' : hue));
    }
    b.poly([project(x0 + 0.1, y1, 0.68), project(x1 - 0.1, y1, 0.68), project(x1 - 0.1, y1, 0.82), project(x0 + 0.1, y1, 0.82)], b.tint(hue, 0.7));
  } else for (let i = 1; i < 5; i++) b.line([project(x0 + 0.12, y1, i * 0.09), project(x0 + 0.86, y1, i * 0.09)], b.tint('#6f6a5e'), 0.8);
  b.flat(x0 - 0.03, y0 - 0.03, x1 + 0.03, y1 + 0.03, '#d9d2c1', h);
  b.flat(x0 + 0.08, y0 + 0.08, x1 - 0.08, y1 - 0.08, '#a8a294', h);
  b.box(x0 + 0.3, y0 + 0.4, x0 + 0.65, y0 + 0.7, h, h + 0.18, '#b9b9b0');
  if (!s.open) sign(k, 'To let');
}

function office(k: Site): void {
  const { b, s, r } = k;
  const floors = 3 + Math.floor(r(13) * 2) + Math.floor(s.level / 2);
  const [x0, y0, x1, y1] = inset(s, 0.12, 2.1, 0.4);
  const h = floors * 0.58;
  b.flat(s.x, s.y, s.x + s.w, s.y + s.d, '#cbc6b8');
  b.shadow(x0, y0, x1, y1, 1.3);
  b.left(x0, x1, y1, 0, h, '#e3ddcd');
  b.right(x1, y0, y1, 0, h, '#e3ddcd');
  for (let f = 0; f < floors; f++) {
    const z0 = f * 0.58 + 0.12;
    const z1 = z0 + 0.36;
    for (let i = 0; i < 4; i++) {
      const u0 = x0 + 0.06 + (i / 4) * (x1 - x0 - 0.08);
      const u1 = u0 + (x1 - x0) / 4 - 0.06;
      b.poly([project(u0, y1, z0), project(u1, y1, z0), project(u1, y1, z1), project(u0, y1, z1)], lit(k, f * 20 + i) ? LIT : b.tint(k.wall, 1.05));
      const v0 = y0 + 0.06 + (i / 4) * (y1 - y0 - 0.08);
      const v1 = v0 + (y1 - y0) / 4 - 0.06;
      b.poly([project(x1, v0, z0), project(x1, v1, z0), project(x1, v1, z1), project(x1, v0, z1)], lit(k, f * 20 + i + 10) ? '#f3c674' : b.tint(k.wall, 0.8));
    }
  }
  door(k, (x0 + x1) / 2, y1, '#2f3c44', 0, 0.34, 0.46);
  b.flat(x0, y0, x1, y1, '#bdb7a8', h);
  b.box(x0 + 0.35, y0 + 0.4, x0 + 1, y0 + 1, h, h + 0.26, '#a5a79f');
  if (r(14) < 0.4) b.line([project(x1 - 0.3, y0 + 0.4, h), project(x1 - 0.3, y0 + 0.4, h + 1)], b.tint('#5b5f5e'), 1.3);
  if (!s.open) sign(k, 'To let');
  if (facesSouth(s)) tree(b, s.x + 0.25, s.y + s.d - 0.15, s.id, 0.6);
}

function workshop(k: Site): void {
  const { b, s } = k;
  const [x0, y0, x1, y1] = inset(s, 0.1, 1.9, 0.45);
  b.flat(s.x, s.y, s.x + s.w, s.y + s.d, '#c2b8a2');
  b.shadow(x0, y0, x1, y1, 0.7);
  b.left(x0, x1, y1, 0, 0.92, k.wall);
  b.right(x1, y0, y1, 0, 0.92, k.wall);
  for (let i = 1; i < 9; i++) b.line([project(x1, y0 + i * 0.21, 0), project(x1, y0 + i * 0.21, 0.92)], b.tint(k.wall, 0.66), 0.8);
  door(k, x0 + 0.62, y1, s.open ? '#3e4a4e' : '#8b8577', 0, 0.86, 0.64);
  if (s.open) for (let i = 0; i < 3; i++) b.line([project(x0 + 0.2, y1, 0.44 + i * 0.07), project(x0 + 1.04, y1, 0.44 + i * 0.07)], b.tint('#aab4b2'), 1);
  windows(k, x0 + 1.15, y0, x1, y1, 0.16, 1, { gap: 0.6 });
  b.gable(x0, y0, x1, y1, 0.92, 0.36, k.roof, k.wall, 0.08);
  if (s.open) {
    b.box(x0 + 1.25, y1 + 0.08, x0 + 1.5, y1 + 0.3, 0, 0.2, '#a87d4a');
    b.box(x0 + 1.52, y1 + 0.1, x0 + 1.72, y1 + 0.3, 0, 0.14, '#8f6a3f');
  } else sign(k, 'To let');
}

function factory(k: Site): void {
  const { b, s } = k;
  b.flat(s.x, s.y, s.x + s.w, s.y + s.d, '#b9b2a1');
  const [x0, y0, x1, y1] = inset(s, 0.08, 2.1, 0.4);
  const h = 1.05;
  b.shadow(x0, y0, x1, y1, 0.9);
  b.box(x0 + 0.15, y0 + 0.1, x0 + 0.42, y0 + 0.37, 0, 2.7, '#a5604a');
  if (s.open) puff(b, x0 + 0.28, y0 + 0.24, 2.8, 5, s.id);
  b.left(x0, x1, y1, 0, h, k.wall);
  b.right(x1, y0, y1, 0, h, k.wall);
  windows(k, x0, y0, x1, y1, 0.32, 1, { gap: 0.4, w: 0.28, h: 0.3 });
  door(k, x0 + 0.35, y1, '#4c4a45', 0, 0.44, 0.5);
  const n = 3;
  for (let i = 0; i < n; i++) {
    const v0 = y0 + (i / n) * (y1 - y0);
    const v1 = y0 + ((i + 1) / n) * (y1 - y0);
    b.poly([project(x0, v0, h), project(x1, v0, h), project(x1, v1, h + 0.4), project(x0, v1, h + 0.4)], b.tint('#8b9793', 0.86));
    b.poly([project(x0, v1, h), project(x1, v1, h), project(x1, v1, h + 0.4), project(x0, v1, h + 0.4)], b.dark > 0.3 && s.open ? '#e8c581' : b.tint('#b9d0d2', 1));
    b.poly([project(x1, v0, h), project(x1, v1, h), project(x1, v1, h + 0.4)], b.tint(k.wall, 0.7));
  }
  if (!s.open) sign(k, 'To let');
}

function works(k: Site): void {
  const { b, s, r } = k;
  b.flat(s.x + 0.05, s.y + 0.05, s.x + s.w - 0.05, s.y + s.d - 0.05, '#b89c74');
  const [x0, y0, x1, y1] = inset(s, 0.25, 1.6, 0.6);
  b.box(x0, y0, x1, y1, 0, 0.7, '#b98a6a', '#a08568');
  const pole = b.tint('#c99b3f');
  for (let i = 0; i <= 3; i++) {
    const u = x0 + (i / 3) * (x1 - x0);
    b.line([project(u, y1 + 0.12), project(u, y1 + 0.12, 1.5)], pole, 1.3);
  }
  for (const z of [0.5, 1, 1.45]) b.line([project(x0, y1 + 0.12, z), project(x1, y1 + 0.12, z)], pole, 1.2);
  const cx = s.x + s.w - 0.35;
  const cy = s.y + 0.4;
  const swing = Math.sin(b.t * 0.2 + r(15) * 6) * 0.8;
  b.line([project(cx, cy), project(cx, cy, 3)], b.tint('#d9a92f'), 2.4);
  b.line([project(cx - 1.4, cy + swing, 2.95), project(cx + 0.5, cy - swing * 0.35, 2.95)], b.tint('#d9a92f'), 2);
  b.line([project(cx - 1.2, cy + swing * 0.86, 2.95), project(cx - 1.2, cy + swing * 0.86, 1.8)], b.tint('#444'), 0.8);
  b.box(s.x + 0.2, s.y + s.d - 0.35, s.x + 0.6, s.y + s.d - 0.1, 0, 0.16, '#a5604a');
}

function emptyLot(k: Site): void {
  const { b, s, r } = k;
  b.flat(s.x + 0.1, s.y + 0.1, s.x + s.w - 0.1, s.y + s.d - 0.1, b.season === 'winter' ? '#c9c9b6' : '#b4b87c');
  for (let i = 0; i < 7; i++) {
    const [sx, sy] = project(s.x + 0.3 + r(140 + i) * (s.w - 0.6), s.y + 0.3 + r(150 + i) * (s.d - 0.6));
    b.line([[sx - 2, sy], [sx - 3, sy - 5]], b.tint('#8a9355'), 1);
    b.line([[sx, sy], [sx + 1, sy - 6]], b.tint('#97a05e'), 1);
  }
  if (r(16) < 0.4) tree(b, s.x + 0.5, s.y + 0.8, s.id, 0.8);
  sign(k, 'Plot');
}

function sign({ b, s }: Site, text: string): void {
  const [sx, sy] = project(s.x + s.w - 0.45, s.y + s.d - 0.2);
  b.line([[sx, sy], [sx, sy - 13]], b.tint('#7b6a55'), 1.5);
  b.ctx.fillStyle = b.tint(s.forSale ? '#e0962a' : '#f4efe2');
  b.ctx.fillRect(sx - 12, sy - 22, 24, 10);
  b.ctx.fillStyle = b.tint('#20342c');
  b.ctx.font = '600 7px "Instrument Sans Variable", sans-serif';
  b.ctx.textAlign = 'center';
  b.ctx.fillText(s.forSale ? 'For sale' : text, sx, sy - 14.6, 22);
}

function park(k: Site): void {
  const { b, s, r } = k;
  b.flat(s.x, s.y, s.x + s.w, s.y + s.d, GRASS[b.season], 0, 1.05);
  const path = '#dccba4';
  b.flat(s.x, s.y + s.d / 2 - 0.13, s.x + s.w, s.y + s.d / 2 + 0.13, path);
  b.flat(s.x + s.w / 2 - 0.13, s.y, s.x + s.w / 2 + 0.13, s.y + s.d, path);
  const seeds: [number, number][] = [];
  for (let i = 0; i < 8; i++) seeds.push([s.x + 0.35 + r(160 + i) * (s.w - 0.7), s.y + 0.35 + r(170 + i) * (s.d - 0.7)]);
  const [px, py] = project(s.x + s.w * 0.74, s.y + s.d * 0.26);
  b.ellipse(px, py, 19, 9.5, b.tint('#e4d9bd'));
  b.ellipse(px, py, 16.5, 8, b.tint(b.season === 'winter' ? '#c4d6d8' : '#74b4bd'));
  if (b.season !== 'winter') {
    const u = b.t * 0.3 + s.id;
    b.ellipse(px + Math.cos(u) * 9, py + Math.sin(u) * 4 - 1, 2.6, 1.6, b.tint('#f6f2e6'));
    b.ellipse(px + Math.cos(u + 0.5) * 9, py + Math.sin(u + 0.5) * 4 - 1, 2, 1.3, b.tint('#e5d9b0'));
  }
  seeds.sort((p, q) => p[0] + p[1] - q[0] - q[1]);
  seeds.forEach(([x, y], i) => {
    const near = Math.abs(x - s.x - s.w * 0.74) + Math.abs(y - s.y - s.d * 0.26) < 0.6;
    if (!near) tree(b, x, y, s.id * 11 + i, 1.05);
  });
  const bx = s.x + s.w / 2 + 0.35;
  b.box(bx, s.y + s.d / 2 + 0.16, bx + 0.42, s.y + s.d / 2 + 0.28, 0.08, 0.13, '#9a6a42');
}

/* ---------- Public buildings ---------- */

function civic(k: Site): void {
  const { b, s } = k;
  b.flat(s.x, s.y, s.x + s.w, s.y + s.d, '#d3cbb8');
  const [x0, y0, x1, y1] = [s.x + 0.25, s.y + 0.3, s.x + s.w - 0.25, s.y + s.d - 0.75];
  const block = (h: number, wall: string, floors: number, gap = 0.4): void => {
    b.shadow(x0, y0, x1, y1, h * 0.6);
    b.left(x0, x1, y1, 0, h, wall);
    b.right(x1, y0, y1, 0, h, wall);
    windows(k, x0, y0, x1, y1, 0, floors, { gap, door: true, storey: h / floors, w: 0.22, h: (h / floors) * 0.46 });
  };
  const flatRoof = (h: number, hex = '#b9b3a4'): void => {
    b.flat(x0 - 0.04, y0 - 0.04, x1 + 0.04, y1 + 0.04, '#ece4d2', h);
    b.flat(x0 + 0.1, y0 + 0.1, x1 - 0.1, y1 - 0.1, hex, h);
  };
  const columns = (h: number, n = 5): void => {
    b.box(x0 + 0.2, y1, x1 - 0.2, y1 + 0.42, 0, 0.1, '#e8e0cd');
    for (let i = 0; i < n; i++) {
      const u = x0 + 0.34 + (i / (n - 1)) * (x1 - x0 - 0.68);
      b.box(u - 0.055, y1 + 0.24, u + 0.055, y1 + 0.35, 0.1, h, '#f3ecdc');
    }
    b.box(x0 + 0.2, y1, x1 - 0.2, y1 + 0.4, h, h + 0.12, '#efe7d5');
    b.poly([project(x0 + 0.2, y1 + 0.4, h + 0.12), project(x1 - 0.2, y1 + 0.4, h + 0.12), project((x0 + x1) / 2, y1 + 0.4, h + 0.5)], b.tint('#f3ecdc', 0.98));
    b.poly([project(x1 - 0.2, y1 + 0.4, h + 0.12), project(x1 - 0.2, y1, h + 0.12), project((x0 + x1) / 2, y1, h + 0.5), project((x0 + x1) / 2, y1 + 0.4, h + 0.5)], b.tint('#b9ab8d', 0.9));
  };
  const flag = (x: number, y: number, z: number): void => {
    b.line([project(x, y, z), project(x, y, z + 0.85)], b.tint('#6b6f6c'), 1.2);
    const [sx, sy] = project(x, y, z + 0.85);
    const w = Math.sin(b.t * 3) * 1.6;
    b.poly([[sx, sy], [sx + 14, sy + w], [sx + 14, sy + 4 + w], [sx, sy + 4]], b.tint('#2f6f57'));
    b.poly([[sx, sy + 4], [sx + 14, sy + 4 + w], [sx + 14, sy + 8 + w], [sx, sy + 8]], b.tint('#e3a02c'));
  };
  const plate = (text: string, z: number, bg: string, fg = '#f6f1e4'): void => {
    const [ax, ay] = project(x0 + 0.3, y1 + 0.01, z);
    const c = b.ctx;
    c.save();
    c.transform(1, 0.5, 0, 1, ax, ay);
    c.fillStyle = b.dark > 0.4 ? bg : b.tint(bg);
    const w = (x1 - x0 - 0.6) * 32;
    c.fillRect(0, -9, w, 11);
    c.fillStyle = b.dark > 0.4 ? '#fff3cf' : b.tint(fg);
    c.font = '700 8px "Bricolage Grotesque Variable", sans-serif';
    c.textAlign = 'center';
    c.fillText(text, w / 2, -0.6, w - 4);
    c.restore();
  };
  switch (s.civic) {
    case 'primary': case 'secondary': case 'vocational': {
      const wall = s.civic === 'primary' ? '#d9905f' : s.civic === 'secondary' ? '#b9674a' : '#9fa9a0';
      const h = s.civic === 'primary' ? 0.95 : 1.4;
      block(h, wall, s.civic === 'primary' ? 1 : 2, 0.36);
      b.gable(x0, y0, x1, y1, h, 0.42, s.civic === 'vocational' ? '#5b636b' : '#6e5a50', wall, 0.08);
      const m = (x0 + x1) / 2;
      b.box(m - 0.22, y1 - 0.42, m + 0.22, y1 + 0.04, 0, h + 0.75, wall);
      b.ellipse(...project(m, y1 + 0.05, h + 0.45), 5, 5, b.tint('#f6f1e4'));
      b.line([project(m, y1 + 0.05, h + 0.45), project(m, y1 + 0.05, h + 0.55)], b.tint('#26302c'), 1);
      b.hip(m - 0.22, y1 - 0.42, m + 0.22, y1 + 0.04, h + 0.75, 0.32, '#4f6f62', 0.05);
      door(k, m, y1 + 0.05, '#3f5a50', 0, 0.26, 0.46);
      // A painted game in the yard
      b.line([project(x0 + 0.2, s.y + s.d - 0.35), project(x0 + 0.95, s.y + s.d - 0.35)], b.tint('#f6f1e4'), 1.4);
      b.line([project(x0 + 0.2, s.y + s.d - 0.5), project(x0 + 0.95, s.y + s.d - 0.5)], b.tint('#e3a02c'), 1.4);
      break;
    }
    case 'university':
      block(1.5, '#d8c7a2', 2, 0.34);
      b.hip(x0, y0, x1, y1, 1.5, 0.4, '#7a4c3d', 0.08);
      columns(1.12, 6);
      flag((x0 + x1) / 2, (y0 + y1) / 2, 1.9);
      break;
    case 'council': {
      block(1.55, '#e8dcc1', 2, 0.34);
      flatRoof(1.55, '#cfc4a8');
      const [sx, sy] = project((x0 + x1) / 2, (y0 + y1) / 2, 1.55);
      b.box((x0 + x1) / 2 - 0.42, (y0 + y1) / 2 - 0.42, (x0 + x1) / 2 + 0.42, (y0 + y1) / 2 + 0.42, 1.55, 1.8, '#efe7d5');
      b.ctx.beginPath();
      b.ctx.ellipse(sx, sy - 8.5, 17, 20, 0, Math.PI, 0);
      b.ctx.ellipse(sx, sy - 8.5, 17, 7, 0, 0, Math.PI);
      b.ctx.fillStyle = b.tint('#5fa08a', 0.95);
      b.ctx.fill();
      b.ctx.beginPath();
      b.ctx.ellipse(sx - 5, sy - 13, 6, 11, 0.3, 0, Math.PI * 2);
      b.ctx.fillStyle = b.tint('#86c2ab', 0.95);
      b.ctx.fill();
      flag((x0 + x1) / 2, (y0 + y1) / 2, 2.4);
      columns(1.2, 6);
      break;
    }
    case 'bank':
      block(1.35, '#cfc6b3', 2, 0.36);
      flatRoof(1.35);
      columns(1.1, 4);
      break;
    case 'hospital': {
      const h = 2.3;
      block(h, '#edf0ea', 4, 0.32);
      flatRoof(h);
      b.flat(x0 + 0.7, y0 + 0.35, x0 + 1.7, y0 + 1.35, '#5f7f8c', h);
      const [sx, sy] = project(x0 + 1.2, y0 + 0.85, h);
      b.ellipse(sx, sy, 13, 6.5, b.tint('#e8eae2'));
      b.ellipse(sx, sy, 10.5, 5, b.tint('#5f7f8c'));
      b.poly([project(x0 + 0.24, y1 + 0.01, 1.72), project(x0 + 0.62, y1 + 0.01, 1.72), project(x0 + 0.62, y1 + 0.01, 2.1), project(x0 + 0.24, y1 + 0.01, 2.1)], b.tint('#f8f8f2'));
      const g = b.dark > 0.3 ? '#4fd08f' : b.tint('#2f9a68');
      b.poly([project(x0 + 0.38, y1 + 0.02, 1.76), project(x0 + 0.48, y1 + 0.02, 1.76), project(x0 + 0.48, y1 + 0.02, 2.06), project(x0 + 0.38, y1 + 0.02, 2.06)], g);
      b.poly([project(x0 + 0.28, y1 + 0.02, 1.86), project(x0 + 0.58, y1 + 0.02, 1.86), project(x0 + 0.58, y1 + 0.02, 1.96), project(x0 + 0.28, y1 + 0.02, 1.96)], g);
      b.box(x0 + 0.9, y1, x1 - 0.5, y1 + 0.45, 0.5, 0.58, '#2f9a68');
      break;
    }
    case 'clinic':
      block(0.95, '#edf0ea', 1, 0.42);
      flatRoof(0.95);
      plate('Clinic', 0.82, '#2f9a68');
      break;
    case 'police':
      block(1.3, '#8fa3b5', 2, 0.38);
      flatRoof(1.3);
      plate('Police', 1.22, '#24425f');
      b.ellipse(...project((x0 + x1) / 2, y1 + 0.1, 0.62), 3.4, 3.4, b.dark > 0.2 ? '#7fb6ff' : b.tint('#3f78b8'));
      break;
    case 'market':
      market(k);
      break;
    case 'cinema': {
      block(1.5, '#8f3a4c', 1, 5);
      flatRoof(1.5, '#7c5560');
      plate('Lumen Cinema', 0.98, '#e3a02c', '#3a1a22');
      const m = (x0 + x1) / 2;
      b.box(m - 0.14, y1 - 0.05, m + 0.14, y1 + 0.12, 1.05, 2.5, '#e3a02c');
      for (let i = 0; i < 6; i++) b.ellipse(...project(m, y1 + 0.13, 1.2 + i * 0.22), 1.5, 1.5, (Math.floor(b.t * 3) + i) % 3 ? '#fff0c0' : '#c8452f');
      door(k, m, y1, '#3a1a22', 0, 0.6, 0.5);
      break;
    }
    case 'station': {
      b.flat(s.x, y0 - 0.05, s.x + s.w, y0 + 0.5, '#8d8373');
      for (let i = 0; i < 14; i++) b.flat(s.x + 0.05 + i * 0.21, y0, s.x + 0.12 + i * 0.21, y0 + 0.45, '#5f5347');
      for (const v of [0.12, 0.33]) b.line([project(s.x, y0 + v), project(s.x + s.w, y0 + v)], b.tint('#c4c8c4'), 1.3);
      b.box(x0, y0 + 0.62, x1, y1, 0, 0.75, '#b9674a');
      windows(k, x0, y0 + 0.62, x1, y1, 0, 1, { gap: 0.42, door: true });
      door(k, x0 + 1.05, y1, '#33434a');
      b.gable(x0, y0 + 0.62, x1, y1, 0.75, 0.46, '#4f6f62', '#b9674a', 0.18);
      b.box(x1 - 0.4, y1 - 0.3, x1 - 0.1, y1, 0, 1.55, '#b9674a');
      b.ellipse(...project(x1 - 0.25, y1 + 0.01, 1.3), 4.6, 4.6, b.tint('#f6f1e4'));
      b.hip(x1 - 0.4, y1 - 0.3, x1 - 0.1, y1, 1.55, 0.3, '#4f6f62', 0.06);
      break;
    }
    case 'library':
      block(1.1, '#a5604a', 1, 0.34);
      b.hip(x0, y0, x1, y1, 1.1, 0.5, '#5b636b', 0.1);
      columns(0.86, 4);
      break;
    default:
      block(1.1, k.wall, 2);
      flatRoof(1.1);
  }
  if (s.civic !== 'market') {
    tree(b, s.x + 0.25, s.y + s.d - 0.2, s.id * 3, 0.7);
    tree(b, s.x + s.w - 0.3, s.y + s.d - 0.2, s.id * 3 + 1, 0.7);
  }
}

function market({ b, s, r }: Site): void {
  const goods = ['#d9632f', '#8fb04a', '#e3b04c', '#b9405a', '#7a5a9a', '#d9c79a'];
  for (let row = 0; row < 3; row++) for (let i = 0; i < 3; i++) {
    const x = s.x + 0.2 + i * 0.95;
    const y = s.y + 0.25 + row * 0.92;
    b.box(x + 0.05, y + 0.15, x + 0.7, y + 0.42, 0, 0.2, '#a87d4a', '#c79c62');
    for (let j = 0; j < 4; j++) {
      const [sx, sy] = project(x + 0.13 + j * 0.16, y + 0.29, 0.23);
      b.ellipse(sx, sy, 3, 2, b.tint(goods[Math.floor(r(200 + row * 12 + i * 4 + j) * goods.length)]));
    }
    for (const [u, v] of [[0.02, 0.5], [0.73, 0.5]]) b.line([project(x + u, y + v), project(x + u, y + v, 0.55)], b.tint('#7b6a55'), 1.2);
    const hue = AWNINGS[Math.floor(r(180 + row * 3 + i) * AWNINGS.length)];
    for (let j = 0; j < 5; j++) b.poly([project(x + j * 0.15, y, 0.74), project(x + (j + 1) * 0.15, y, 0.74), project(x + (j + 1) * 0.15, y + 0.56, 0.54), project(x + j * 0.15, y + 0.56, 0.54)], b.tint(j % 2 ? '#f6efdf' : hue));
  }
}
