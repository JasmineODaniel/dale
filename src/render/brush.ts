import type { Season } from '../sim/core/time';

/** Half the width and half the height of one ground tile, and the height of one unit, in pixels. */
export const HW = 32;
export const HH = 16;
export const HZ = 34;

export type P2 = [number, number];
export const project = (x: number, y: number, z = 0): P2 => [(x - y) * HW, (x + y) * HH - z * HZ];
export const unproject = (sx: number, sy: number): P2 => [(sx / HW + sy / HH) / 2, (sy / HH - sx / HW) / 2];

type Rgb = [number, number, number];
const parsed = new Map<string, Rgb>();
export function rgb(hex: string): Rgb {
  let c = parsed.get(hex);
  if (!c) {
    const n = parseInt(hex.slice(1), 16);
    parsed.set(hex, (c = [n >> 16, (n >> 8) & 255, n & 255]));
  }
  return c;
}

/** The colour of the light through the day: blue nights, pink mornings, amber evenings. */
const LIGHT: [number, Rgb][] = [
  [0, [0.3, 0.36, 0.58]], [5, [0.34, 0.4, 0.6]], [6.4, [0.88, 0.76, 0.78]], [8, [1, 0.97, 0.92]], [12, [1, 1, 1]], [16.5, [1, 0.97, 0.9]],
  [18.8, [1, 0.8, 0.64]], [20.2, [0.62, 0.54, 0.68]], [21.5, [0.36, 0.4, 0.6]], [24, [0.3, 0.36, 0.58]],
];
export function lightAt(hour: number): Rgb {
  const h = ((hour % 24) + 24) % 24;
  const i = LIGHT.findIndex(([t]) => t > h);
  const [t0, a] = LIGHT[i - 1];
  const [t1, b] = LIGHT[i];
  const k = (h - t0) / (t1 - t0);
  return [0, 1, 2].map((n) => a[n] + (b[n] - a[n]) * k) as Rgb;
}

/** Paints solid shapes in isometric space, tinting everything by the light of the hour. */
export class Brush {
  ctx!: CanvasRenderingContext2D;
  season: Season = 'summer';
  /** 0 in daylight, 1 in the middle of the night. */
  dark = 0;
  hour = 12;
  /** Seconds of animation time. */
  t = 0;
  private light: Rgb = [1, 1, 1];
  private cache = new Map<string, string>();
  private bucket = -1;

  setHour(hour: number): void {
    this.hour = hour;
    const b = Math.floor(hour * 12);
    if (b === this.bucket) return;
    this.bucket = b;
    this.light = lightAt(b / 12);
    this.dark = Math.max(0, Math.min(1, (0.8 - this.light[0]) / 0.45));
    this.cache.clear();
  }

  tint(hex: string, mul = 1): string {
    const key = hex + mul;
    let out = this.cache.get(key);
    if (!out) {
      const c = rgb(hex);
      out = `rgb(${c.map((v, i) => Math.min(255, Math.round(v * mul * this.light[i]))).join(',')})`;
      this.cache.set(key, out);
    }
    return out;
  }

  poly(points: P2[], fill: string): void {
    const c = this.ctx;
    c.beginPath();
    c.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) c.lineTo(points[i][0], points[i][1]);
    c.closePath();
    c.fillStyle = fill;
    c.fill();
  }
  line(points: P2[], stroke: string, width = 1): void {
    const c = this.ctx;
    c.beginPath();
    c.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) c.lineTo(points[i][0], points[i][1]);
    c.strokeStyle = stroke;
    c.lineWidth = width;
    c.stroke();
  }
  /** A flat patch on the ground, or on a roof at height z. */
  flat(x0: number, y0: number, x1: number, y1: number, hex: string, z = 0, mul = 1): void {
    this.poly([project(x0, y0, z), project(x1, y0, z), project(x1, y1, z), project(x0, y1, z)], this.tint(hex, mul));
  }
  /** The wall facing the viewer's left: constant y, running along x. */
  left(x0: number, x1: number, y: number, z0: number, z1: number, hex: string, mul = 0.96): void {
    this.poly([project(x0, y, z0), project(x1, y, z0), project(x1, y, z1), project(x0, y, z1)], this.tint(hex, mul));
  }
  /** The wall facing the viewer's right: constant x, running along y. */
  right(x: number, y0: number, y1: number, z0: number, z1: number, hex: string, mul = 0.76): void {
    this.poly([project(x, y0, z0), project(x, y1, z0), project(x, y1, z1), project(x, y0, z1)], this.tint(hex, mul));
  }
  box(x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, hex: string, top = hex): void {
    this.left(x0, x1, y1, z0, z1, hex);
    this.right(x1, y0, y1, z0, z1, hex);
    this.flat(x0, y0, x1, y1, top, z1, 1.04);
  }
  /** Pitched roof with its ridge along x. */
  gable(x0: number, y0: number, x1: number, y1: number, z: number, rise: number, roof: string, wall: string, eave = 0.1): void {
    const m = (y0 + y1) / 2;
    this.poly([project(x1, y0, z), project(x1, y1, z), project(x1, m, z + rise)], this.tint(wall, 0.76));
    this.poly([project(x0 - eave, y0 - eave, z - 0.05), project(x1 + eave, y0 - eave, z - 0.05), project(x1 + eave, m, z + rise), project(x0 - eave, m, z + rise)], this.tint(roof, 0.72));
    this.poly([project(x0 - eave, y1 + eave, z - 0.05), project(x1 + eave, y1 + eave, z - 0.05), project(x1 + eave, m, z + rise), project(x0 - eave, m, z + rise)], this.tint(roof, 1));
    this.line([project(x0 - eave, m, z + rise), project(x1 + eave, m, z + rise)], this.tint(roof, 1.25), 1.4);
  }
  /** Four-sided roof that comes to a short ridge. */
  hip(x0: number, y0: number, x1: number, y1: number, z: number, rise: number, roof: string, eave = 0.1): void {
    const m = (y0 + y1) / 2;
    const r = Math.min((x1 - x0) / 2, (y1 - y0) / 2);
    const [a, b] = [x0 + r, x1 - r];
    const [X0, X1, Y0, Y1] = [x0 - eave, x1 + eave, y0 - eave, y1 + eave];
    this.poly([project(X0, Y0, z), project(X1, Y0, z), project(b, m, z + rise), project(a, m, z + rise)], this.tint(roof, 0.7));
    this.poly([project(X0, Y0, z), project(X0, Y1, z), project(a, m, z + rise)], this.tint(roof, 0.9));
    this.poly([project(X1, Y0, z), project(X1, Y1, z), project(b, m, z + rise)], this.tint(roof, 0.8));
    this.poly([project(X0, Y1, z), project(X1, Y1, z), project(b, m, z + rise), project(a, m, z + rise)], this.tint(roof, 1.02));
  }
  /** Soft-edged light on the ground or around a lamp. */
  glow(sx: number, sy: number, r: number, color: string, alpha: number): void {
    if (alpha <= 0.01) return;
    const c = this.ctx;
    const grad = c.createRadialGradient(sx, sy, 0, sx, sy, r);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'rgba(255,200,120,0)');
    c.globalAlpha = alpha;
    c.fillStyle = grad;
    c.fillRect(sx - r, sy - r, r * 2, r * 2);
    c.globalAlpha = 1;
  }
  ellipse(sx: number, sy: number, rx: number, ry: number, fill: string): void {
    const c = this.ctx;
    c.beginPath();
    c.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
    c.fillStyle = fill;
    c.fill();
  }
  shadow(x0: number, y0: number, x1: number, y1: number, reach: number): void {
    if (this.dark > 0.7) return;
    this.poly([project(x1, y0), project(x1 + reach, y0 - reach * 0.15), project(x1 + reach, y1 - reach * 0.15), project(x1, y1)], `rgba(30,45,40,${0.17 * (1 - this.dark)})`);
  }
}
