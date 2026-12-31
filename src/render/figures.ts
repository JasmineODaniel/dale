import type { Look } from '../sim/core/types';
import { noise } from '../sim/core/rng';
import { Brush, project } from './brush';
import { GREY_HAIR, HAIR, LEGS, OUTFIT, SKIN } from './palette';
import type { Walker } from './scene';

/** Tiles a person covers in one hour of the street clock. */
const PACE = 13;

/** Where a walker is at this hour, or null when they are indoors or elsewhere. */
export function placeAt(w: Walker, hour: number): { x: number; y: number; dx: number; dy: number } | null {
  for (const t of w.trips) {
    const pace = PACE * (w.elder ? 0.62 : w.child ? 0.9 : 0.85 + noise(w.person, 1) * 0.3);
    const at = (hour - t.at) * pace;
    if (at < 0 || at >= t.path.length - 1) continue;
    const i = Math.floor(at);
    const k = at - i;
    const [ax, ay] = t.path[i];
    const [bx, by] = t.path[i + 1];
    // Everyone keeps to the pavement, on the side that suits them.
    const side = noise(w.person, 2) < 0.5 ? 0.14 : 0.86;
    const wobble = (noise(w.person, 3) - 0.5) * 0.12;
    return { x: ax + (bx - ax) * k + side + wobble, y: ay + (by - ay) * k + side + wobble, dx: bx - ax, dy: by - ay };
  }
  return null;
}

export function person(b: Brush, x: number, y: number, dx: number, dy: number, look: Look, o: { child?: boolean; elder?: boolean; me?: boolean; seed: number }): void {
  const [sx, sy] = project(x, y);
  const k = (o.child ? 0.72 : 1) * (0.94 + look.height * 0.0006);
  const step = Math.sin(b.t * 9 + o.seed) * 2.2 * k;
  const bob = Math.abs(Math.cos(b.t * 9 + o.seed)) * 0.8;
  const wide = 2.6 + Math.min(1, look.build / 100) * 1.2;
  b.ellipse(sx, sy, 4.4 * k, 2 * k, `rgba(20,34,30,${0.26 * (1 - b.dark * 0.6)})`);
  if (o.me) {
    const c = b.ctx;
    c.beginPath();
    c.ellipse(sx, sy, 8, 4, 0, 0, Math.PI * 2);
    c.strokeStyle = '#f0a51f';
    c.lineWidth = 2;
    c.stroke();
  }
  const leg = b.tint(LEGS[look.outfit % LEGS.length]);
  b.line([[sx - 1.2 * k, sy - 6 * k], [sx - 1.2 * k + step, sy]], leg, 2 * k);
  b.line([[sx + 1.2 * k, sy - 6 * k], [sx + 1.2 * k - step, sy]], leg, 2 * k);
  const top = sy - 13 * k - bob;
  const coat = OUTFIT[look.outfit % OUTFIT.length];
  const c = b.ctx;
  c.fillStyle = b.tint(coat);
  c.beginPath();
  c.roundRect(sx - wide * k, top, wide * 2 * k, 8 * k, 2);
  c.fill();
  const skin = b.tint(SKIN[look.skin]);
  b.line([[sx - wide * k, top + 2 * k], [sx - wide * k - step * 0.5, top + 7 * k]], b.tint(coat, 0.82), 1.7 * k);
  b.line([[sx + wide * k, top + 2 * k], [sx + wide * k + step * 0.5, top + 7 * k]], b.tint(coat, 0.82), 1.7 * k);
  const hair = b.tint(o.elder ? GREY_HAIR : HAIR[look.hair]);
  const hy = top - 2.6 * k;
  const back = dx < 0 || dy < 0;
  if (look.style >= 3) b.ellipse(sx, hy + 1.6 * k, 3.5 * k, 3.7 * k, hair);
  b.ellipse(sx, hy, 2.8 * k, 3.1 * k, back ? hair : skin);
  if (!back) {
    c.beginPath();
    c.ellipse(sx, hy - 0.5 * k, 3 * k, 2.8 * k, 0, Math.PI, 0);
    c.fillStyle = hair;
    c.fill();
  }
  if (o.elder) b.line([[sx + (wide + 1.6) * k, top + 6 * k], [sx + (wide + 2) * k, sy]], b.tint('#6b4f38'), 1);
  if (o.me) {
    const lift = Math.sin(b.t * 3) * 1.6;
    b.poly([[sx - 4.5, hy - 14 + lift], [sx + 4.5, hy - 14 + lift], [sx, hy - 7.5 + lift]], '#f0a51f');
  }
}

/** Passing traffic, for the look of the street. Nobody in particular is driving. */
export function car(b: Brush, x: number, y: number, alongX: boolean, forward: boolean, hex: string): void {
  const [l, w] = [0.34, 0.15];
  const [hx, hy] = alongX ? [l, w] : [w, l];
  const [sx, sy] = project(x, y);
  b.ellipse(sx, sy + 1, 15, 7, `rgba(20,34,30,${0.2 * (1 - b.dark * 0.6)})`);
  b.box(x - hx, y - hy, x + hx, y + hy, 0.05, 0.2, hex);
  const k = 0.62;
  b.box(x - hx * k, y - hy * 0.86, x + hx * k, y + hy * 0.86, 0.2, 0.34, '#41565e', hex);
  if (b.dark > 0.3) {
    const s = forward ? 1 : -1;
    const [lx, ly] = alongX ? [x + hx * s, y] : [x, y + hy * s];
    b.glow(...project(lx + (alongX ? 0.3 * s : 0), ly + (alongX ? 0 : 0.3 * s)), 18, 'rgba(255,236,180,.9)', b.dark * 0.7);
  }
}
