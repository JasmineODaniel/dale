import type { Id } from '../sim/core/types';
import { noise } from '../sim/core/rng';
import { BLOCK } from '../sim/world/land';
import { Brush, HH, HW, lightAt, project, unproject } from './brush';
import { drawLot } from './buildings';
import { car, person, placeAt } from './figures';
import { lamp, lampLight, tree } from './nature';
import { AWNINGS, GRASS } from './palette';
import type { Camera, Scene, SceneBuilding, Target, Walker, WorldRenderer } from './scene';

const MIN_ZOOM = 0.45;
const MAX_ZOOM = 3;
const CARS = { wealthy: 5, middle: 6, average: 6, low: 3, rural: 2, commercial: 10 } as const;

interface Item {
  /** Which band of streets and blocks it stands in. Bands on the same diagonal never overlap. */
  band: number;
  depth: number;
  draw: () => void;
}
const bandOf = (v: number): number => {
  const t = Math.floor(v);
  return Math.floor(t / BLOCK) * 2 + (t % BLOCK === 0 ? 0 : 1);
};

/** The 2D isometric view of a neighbourhood. */
export class IsoRenderer implements WorldRenderer {
  private b = new Brush();
  private scene: Scene | null = null;
  private lots: SceneBuilding[] = [];
  private hover: Target = null;
  private seen: { id: Id; x: number; y: number }[] = [];
  private w = 800;
  private h = 600;
  private dpr = 1;
  private goal: { x: number; y: number } | null = null;
  camera: Camera = { x: 0, y: 350, zoom: 1 };

  constructor(private canvas: HTMLCanvasElement) {
    this.b.ctx = canvas.getContext('2d')!;
  }

  setScene(scene: Scene): void {
    const moved = this.scene?.district !== scene.district;
    this.scene = scene;
    this.b.season = scene.season;
    this.lots = [...scene.buildings].sort((p, q) => p.x + p.w / 2 + p.y + p.d / 2 - (q.x + q.w / 2 + q.y + q.d / 2));
    if (!moved) return;
    const home = scene.buildings.find((p) => p.home);
    const [x, y] = home ? project(home.x + home.w / 2, home.y + home.d / 2) : project(scene.size / 2, scene.size / 2);
    this.camera.x = x;
    this.camera.y = y;
    this.goal = null;
  }
  resize(w: number, h: number, dpr: number): void {
    if (w === this.w && h === this.h && dpr === this.dpr && this.canvas.width) return;
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
  }
  setHover(p: Target): void {
    this.hover = p;
  }
  focus(x: number, y: number): void {
    const [sx, sy] = project(x, y);
    this.goal = { x: sx, y: sy };
  }
  pan(dx: number, dy: number): void {
    this.goal = null;
    this.camera.x -= dx / this.camera.zoom;
    this.camera.y -= dy / this.camera.zoom;
    this.fence();
  }
  zoomAt(px: number, py: number, factor: number): void {
    const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.camera.zoom * factor));
    const [wx, wy] = this.toWorld(px, py);
    this.camera.zoom = z;
    this.camera.x = wx - (px - this.w / 2) / z;
    this.camera.y = wy - (py - this.h / 2) / z;
    this.goal = null;
    this.fence();
  }
  private fence(): void {
    const n = this.scene?.size ?? 22;
    this.camera.x = Math.max(-n * HW, Math.min(n * HW, this.camera.x));
    this.camera.y = Math.max(0, Math.min(n * HH * 2, this.camera.y));
  }
  private toWorld(px: number, py: number): [number, number] {
    const c = this.camera;
    return [(px - this.w / 2) / c.zoom + c.x, (py - this.h / 2) / c.zoom + c.y];
  }
  locate(id: Id): { x: number; y: number } | null {
    const p = this.scene?.buildings.find((q) => q.id === id);
    if (!p) return null;
    const [sx, sy] = project(p.x + p.w / 2, p.y + p.d / 2, 1.2);
    const c = this.camera;
    return { x: (sx - c.x) * c.zoom + this.w / 2, y: (sy - c.y) * c.zoom + this.h / 2 };
  }

  pick(px: number, py: number): Target {
    if (!this.scene) return null;
    const [wx, wy] = this.toWorld(px, py);
    let best: Target = null;
    let near = 11;
    for (const s of this.seen) {
      const d = Math.hypot(s.x - wx, s.y - 8 - wy);
      if (d < near) [near, best] = [d, { type: 'person', id: s.id }];
    }
    if (best) return best;
    // Roofs overhang the lots behind them, so look a little further down the screen first.
    for (const lift of [26, 12, 0]) {
      const [x, y] = unproject(wx, wy + lift);
      const hit = this.lots.find((p) => x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.d);
      if (hit && (lift === 0 || !['land', 'park', 'farm'].includes(hit.kind))) return { type: 'building', id: hit.id };
    }
    return null;
  }

  frame(hour: number, ms: number): void {
    const s = this.scene;
    const { b, camera } = this;
    const c = b.ctx;
    b.t += Math.min(100, ms) / 1000;
    b.setHour(hour);
    if (this.goal) {
      const k = 1 - Math.exp(-ms / 180);
      camera.x += (this.goal.x - camera.x) * k;
      camera.y += (this.goal.y - camera.y) * k;
      if (Math.hypot(this.goal.x - camera.x, this.goal.y - camera.y) < 1) this.goal = null;
    }
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.sky(hour);
    if (!s) return;
    const z = camera.zoom * this.dpr;
    c.setTransform(z, 0, 0, z, (this.w * this.dpr) / 2 - camera.x * z, (this.h * this.dpr) / 2 - camera.y * z);
    this.ground(s);
    const items: Item[] = [];
    const add = (x: number, y: number, draw: () => void): void => void items.push({ band: bandOf(x) + bandOf(y), depth: x + y, draw });
    for (const p of this.lots) {
      add(p.x + p.w / 2, p.y + p.d / 2, () => {
        if (this.hover?.type === 'building' && this.hover.id === p.id) this.outline(p);
        drawLot(b, p, s.tier);
      });
    }
    this.streetSide(s, add);
    this.seen = [];
    for (const w of s.walkers) this.walker(w, hour, add);
    this.traffic(s, hour, add);
    items.sort((p, q) => p.band - q.band || p.depth - q.depth);
    for (const i of items) i.draw();
    if (b.dark > 0) for (const [x, y] of this.lamps(s)) lampLight(b, x, y);
    for (const p of this.lots) if (p.home || p.mine) this.marker(p);
  }

  private sky(hour: number): void {
    const l = lightAt(hour);
    const c = this.b.ctx;
    const tone = (r: number, g: number, bl: number): string => `rgb(${Math.round(r * l[0])},${Math.round(g * l[1])},${Math.round(bl * l[2])})`;
    const grad = c.createLinearGradient(0, 0, 0, this.h);
    grad.addColorStop(0, tone(196, 224, 219));
    grad.addColorStop(1, tone(160, 196, 180));
    c.fillStyle = grad;
    c.fillRect(0, 0, this.w, this.h);
  }

  private ground(s: Scene): void {
    const { b } = this;
    const n = s.size;
    const edge = 0.55;
    // The neighbourhood is a slab of ground with a visible edge.
    b.left(-edge, n + edge, n + edge, -0.5, 0, '#a88c67', 0.9);
    b.right(n + edge, -edge, n + edge, -0.5, 0, '#a88c67', 0.7);
    b.flat(-edge, -edge, n + edge, n + edge, GRASS[b.season]);
    for (let i = 0; i < 40; i++) {
      const x = noise(s.district, i, 1) * n;
      const y = noise(s.district, i, 2) * n;
      b.ellipse(...project(x, y), 26, 11, b.tint(GRASS[b.season], i % 2 ? 1.04 : 0.96));
    }
    const dirt = s.tier === 'rural';
    const pave = dirt ? '#c9b48c' : s.tier === 'low' ? '#b9b2a4' : '#d9d3c4';
    const tar = dirt ? '#bfa67c' : s.tier === 'low' ? '#7f807c' : '#6f7675';
    for (let r = 0; r < n; r += BLOCK) {
      b.flat(-edge, r, n + edge, r + 1, pave);
      b.flat(r, -edge, r + 1, n + edge, pave);
    }
    for (let r = 0; r < n; r += BLOCK) {
      b.flat(-edge, r + 0.24, n + edge, r + 0.76, tar);
      b.flat(r + 0.24, -edge, r + 0.76, n + edge, tar);
    }
    if (dirt) return;
    for (let r = 0; r < n; r += BLOCK) for (let i = 0; i < n; i++) {
      if (i % BLOCK === 0) continue;
      b.flat(i + 0.25, r + 0.485, i + 0.75, r + 0.515, '#e9e2cc');
      b.flat(r + 0.485, i + 0.25, r + 0.515, i + 0.75, '#e9e2cc');
    }
    for (let r = 0; r < n; r += BLOCK) for (let q = 0; q < n; q += BLOCK) for (let k = 0; k < 4; k++) {
      if (q + 1 < n) b.flat(q + 1.05, r + 0.27 + k * 0.125, q + 1.22, r + 0.33 + k * 0.125, '#efe9d8');
      if (r + 1 < n) b.flat(q + 0.27 + k * 0.125, r + 1.05, q + 0.33 + k * 0.125, r + 1.22, '#efe9d8');
    }
  }

  private lamps(s: Scene): [number, number][] {
    if (s.tier === 'rural') return [];
    const out: [number, number][] = [];
    for (let r = 0; r < s.size; r += BLOCK) for (let i = 2; i < s.size; i += s.tier === 'low' ? 7 : 3) {
      if (i % BLOCK === 0) continue;
      out.push([i + 0.5, r + 0.1]);
    }
    return out;
  }
  private streetSide(s: Scene, add: (x: number, y: number, d: () => void) => void): void {
    const { b } = this;
    for (const [x, y] of this.lamps(s)) add(x, y, () => lamp(b, x, y));
    const every = { wealthy: 2, middle: 3, average: 4, low: 9, rural: 5, commercial: 4 }[s.tier];
    for (let r = 0; r < s.size; r += BLOCK) for (let i = 1; i < s.size; i++) {
      if (i % BLOCK === 0 || i % every !== 0) continue;
      const x = r + 0.93;
      const y = i + 0.2;
      add(r + 0.5, y, () => tree(b, x, y, s.district * 100 + r * 30 + i, 0.72));
    }
  }

  private walker(w: Walker, hour: number, add: (x: number, y: number, d: () => void) => void): void {
    const at = placeAt(w, hour);
    if (!at) return;
    const [x, y] = project(at.x, at.y);
    this.seen.push({ id: w.person, x, y });
    const hot = this.hover?.type === 'person' && this.hover.id === w.person;
    add(at.x, at.y, () => {
      if (hot) this.b.ellipse(x, y, 9, 4.5, 'rgba(255,255,255,.75)');
      person(this.b, at.x, at.y, at.dx, at.dy, w.look, { child: w.child, elder: w.elder, me: w.me, seed: w.person });
    });
  }

  private traffic(s: Scene, hour: number, add: (x: number, y: number, d: () => void) => void): void {
    const n = Math.round(CARS[s.tier] * (hour < 5.5 || hour > 23 ? 0.2 : (hour > 7 && hour < 9.5) || (hour > 16.5 && hour < 19) ? 1.5 : 1));
    const span = s.size + 3;
    for (let i = 0; i < n; i++) {
      const road = Math.floor(noise(s.district, i, 5) * 4) * BLOCK;
      const alongX = noise(s.district, i, 6) < 0.5;
      const forward = noise(s.district, i, 7) < 0.5;
      const v = (noise(s.district, i, 8) * span + this.b.t * (1.3 + noise(s.district, i, 9) * 0.7)) % span;
      const p = (forward ? v : span - v) - 1.5;
      if (p < -0.4 || p > s.size + 0.4) continue;
      const lane = road + (forward === alongX ? 0.62 : 0.38);
      const hex = [...AWNINGS, '#e8e4d8', '#4b5558'][Math.floor(noise(s.district, i, 10) * 8)];
      const [x, y] = alongX ? [p, lane] : [lane, p];
      add(Math.max(0, x), Math.max(0, y), () => car(this.b, x, y, alongX, forward, hex));
    }
  }

  private outline(p: SceneBuilding): void {
    const { b } = this;
    b.line([project(p.x, p.y), project(p.x + p.w, p.y), project(p.x + p.w, p.y + p.d), project(p.x, p.y + p.d), project(p.x, p.y), project(p.x + p.w, p.y)], '#fff8e2', 3);
  }
  /** A pin over places that belong to the player. */
  private marker(p: SceneBuilding): void {
    const { b } = this;
    const [sx, sy] = project(p.x + p.w / 2, p.y + p.d / 2, p.kind === 'apartments' || p.kind === 'office' ? 3.2 : 2.3);
    const c = b.ctx;
    const y = sy + Math.sin(b.t * 2) * 1.5;
    c.beginPath();
    c.arc(sx, y - 9, 9, Math.PI * 0.8, Math.PI * 0.2);
    c.lineTo(sx, y + 7);
    c.closePath();
    c.fillStyle = p.home ? '#f0a51f' : '#1f5c49';
    c.fill();
    c.strokeStyle = '#fffaf0';
    c.lineWidth = 1.6;
    c.stroke();
    c.fillStyle = p.home ? '#3a2606' : '#fffaf0';
    c.beginPath();
    c.moveTo(sx - 4.4, y - 9);
    c.lineTo(sx, y - 13.4);
    c.lineTo(sx + 4.4, y - 9);
    c.lineTo(sx + 3, y - 9);
    c.lineTo(sx + 3, y - 5.4);
    c.lineTo(sx - 3, y - 5.4);
    c.lineTo(sx - 3, y - 9);
    c.fill();
  }
}
