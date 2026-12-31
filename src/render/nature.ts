import { Brush, project } from './brush';
import { LEAVES } from './palette';
import { noise } from '../sim/core/rng';

/** A tree whose shape and colour come from its seed, and whose leaves follow the season. */
export function tree(b: Brush, x: number, y: number, seed: number, size = 1): void {
  const [sx, sy] = project(x, y);
  const r = noise(seed, 1);
  const h = (15 + r * 11) * size;
  b.ellipse(sx + 3, sy + 1, 9 * size, 4 * size, `rgba(30,45,40,${0.2 * (1 - b.dark * 0.7)})`);
  b.line([[sx, sy], [sx, sy - h * 0.6]], b.tint('#6d5240'), 2.2 * size);
  const conifer = noise(seed, 2) < 0.22;
  if (conifer) {
    for (let i = 0; i < 3; i++) {
      const w = (9 - i * 2.4) * size;
      const y0 = sy - h * 0.25 - i * 7 * size;
      b.poly([[sx - w, y0], [sx + w, y0], [sx, y0 - 13 * size]], b.tint(b.season === 'winter' ? '#5c7a68' : '#3f6f4d', 0.88 + i * 0.1));
    }
    return;
  }
  if (b.season === 'winter' && noise(seed, 3) < 0.7) {
    const c = b.tint('#74604f');
    for (const [dx, dy] of [[-6, -14], [5, -16], [-2, -20], [8, -9], [-8, -8]]) b.line([[sx, sy - h * 0.45], [sx + dx * size, sy - h * 0.45 + dy * size]], c, 1.2 * size);
    return;
  }
  const leaves = LEAVES[b.season];
  const hex = leaves[Math.floor(noise(seed, 4) * leaves.length)];
  const sway = Math.sin(b.t * 0.9 + seed) * 0.7;
  const cy = sy - h * 0.85;
  const w = (8.5 + r * 3) * size;
  b.ellipse(sx + sway, cy + 3 * size, w, w * 0.84, b.tint(hex, 0.8));
  b.ellipse(sx - 2 * size + sway, cy - 1 * size, w * 0.82, w * 0.7, b.tint(hex, 1));
  b.ellipse(sx - 4 * size + sway, cy - 4 * size, w * 0.42, w * 0.34, b.tint(hex, 1.16));
}

export function bush(b: Brush, x: number, y: number, seed: number): void {
  const [sx, sy] = project(x, y);
  const hex = b.season === 'winter' ? '#7c917f' : noise(seed, 5) < 0.2 ? '#d98ba0' : '#5f9355';
  b.ellipse(sx, sy - 2, 5, 3.8, b.tint(hex, 0.82));
  b.ellipse(sx - 1, sy - 3.4, 3.8, 2.7, b.tint(hex, 1.04));
}

/** A low boundary along part of a lot. Fences for some, hedges for others. */
export function hedge(b: Brush, x0: number, y0: number, x1: number, y1: number, hex: string, h = 0.13): void {
  if (Math.abs(x1 - x0) > Math.abs(y1 - y0)) b.box(x0, y0 - 0.05, x1, y0 + 0.05, 0, h, hex);
  else b.box(x0 - 0.05, y0, x0 + 0.05, y1, 0, h, hex);
}

export function lamp(b: Brush, x: number, y: number): void {
  const [sx, sy] = project(x, y);
  b.line([[sx, sy], [sx, sy - 25]], b.tint('#48514f'), 1.4);
  b.ellipse(sx, sy - 26, 2.4, 2, b.dark > 0.3 ? '#ffe6ac' : b.tint('#dfe4de'));
}
export function lampLight(b: Brush, x: number, y: number): void {
  const [sx, sy] = project(x, y);
  b.glow(sx, sy - 24, 15, 'rgba(255,214,140,.9)', b.dark * 0.55);
  b.glow(sx, sy, 44, 'rgba(255,200,120,.55)', b.dark * 0.5);
}
