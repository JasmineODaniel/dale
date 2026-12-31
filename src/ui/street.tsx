import { useEffect, useRef, useState } from 'react';
import { store, useStore } from '../app/store';
import { IsoRenderer } from '../render/iso';
import { buildScene, type Scene, type Target } from '../render/scene';
import { fullName } from '../sim/core/query';
import type { GameState, Id } from '../sim/core/types';
import { addressOf } from '../sim/systems/property';
import { occupation } from './panels/home';

/** Seconds a whole day on the street lasts. Nights pass three times as fast. */
const DAY = 110;

/** The window onto the street. It owns the frame loop that also runs the game's clock. */
export function Street({ backdrop }: { backdrop?: { g: GameState; district: Id } }) {
  const s = useStore();
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<IsoRenderer | null>(null);
  const hour = useRef(8.2);
  const day = useRef(0);
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);
  const g = backdrop?.g ?? s.game!;
  const district = backdrop?.district ?? s.district;
  const last = useRef<{ scene: Scene; day: number; district: Id; seat: Id } | null>(null);

  useEffect(() => {
    const el = canvas.current!;
    const r = (view.current = new IsoRenderer(el));
    const size = (): void => r.resize(el.clientWidth, el.clientHeight, Math.min(2, window.devicePixelRatio || 1));
    size();
    r.camera.zoom = el.clientWidth < 700 ? 0.95 : 1.35;
    const watch = new ResizeObserver(size);
    watch.observe(el);
    let raf = 0;
    let before = performance.now();
    let live = true;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const loop = (now: number): void => {
      if (!live) return;
      const ms = Math.min(250, now - before);
      before = now;
      const moving = !!backdrop || (store.speed > 0 && !store.waiting());
      if (moving && !calm) {
        const night = hour.current > 22.5 || hour.current < 5.5;
        hour.current += (ms / 1000 / DAY) * 24 * (night ? 3 : 1);
        if (hour.current >= 24) {
          hour.current -= 24;
          day.current++;
          if (!backdrop) store.changed();
        }
      }
      if (!backdrop) store.advance(ms);
      r.frame(hour.current, moving ? ms : 0.001);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      live = false;
      cancelAnimationFrame(raf);
      watch.disconnect();
    };
    // The loop reads everything else through the store.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Buildings follow the simulation every week. Routes change once a street day, so nobody jumps.
  useEffect(() => {
    const seat = backdrop ? null : s.seat;
    const scene = buildScene(g, district, seat);
    const was = last.current;
    if (was && was.day === day.current && was.district === district && was.seat === (seat ?? -1)) scene.walkers = was.scene.walkers;
    last.current = { scene, day: day.current, district, seat: seat ?? -1 };
    view.current!.setScene(scene);
  }, [g, g.week, district, s.seat, day.current, backdrop, backdrop ? 0 : s.me.household, s.snapshot()]);

  useEffect(() => {
    if (backdrop || !s.focus) return;
    const p = g.properties[s.focus.property];
    if (p.district === district) view.current!.focus(p.x + p.w / 2, p.y + p.d / 2);
  }, [s.focus, backdrop, g, district]);

  const drag = useRef<{ x: number; y: number; moved: boolean; pinch: number }>({ x: 0, y: 0, moved: false, pinch: 0 });
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const at = (e: React.PointerEvent | React.WheelEvent): [number, number] => {
    const r = canvas.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const label = (t: Target): string => {
    if (!t) return '';
    if (t.type === 'person') return `${fullName(g.people[t.id])}, ${occupation(g.people[t.id]).toLowerCase()}`;
    const p = g.properties[t.id];
    if (p.institution !== null) return g.institutions[p.institution].name;
    if (p.business !== null) return g.businesses[p.business].name;
    return p.kind === 'land' && p.owner === -1 ? `${g.districts[p.district].name} Park` : addressOf(g, p);
  };
  if (backdrop) return <canvas ref={canvas} className="street" aria-hidden="true" />;
  return (
    <>
      <canvas ref={canvas} className="street" tabIndex={0} aria-label={`${g.districts[district].name}. Drag to move, scroll to zoom, press a building or a person to look closer. Arrow keys move the view.`}
        onPointerDown={(e) => {
          canvas.current!.setPointerCapture(e.pointerId);
          const [x, y] = at(e);
          touches.current.set(e.pointerId, { x, y });
          drag.current = { x, y, moved: touches.current.size > 1, pinch: 0 };
        }}
        onPointerMove={(e) => {
          const [x, y] = at(e);
          const r = view.current!;
          if (!touches.current.size) {
            const t = r.pick(x, y);
            r.setHover(t);
            setTip(t ? { x, y, text: label(t) } : null);
            canvas.current!.style.cursor = t ? 'pointer' : 'grab';
            return;
          }
          if (!touches.current.has(e.pointerId)) return;
          touches.current.set(e.pointerId, { x, y });
          const d = drag.current;
          if (touches.current.size === 2) {
            const [p, q] = [...touches.current.values()];
            const span = Math.hypot(p.x - q.x, p.y - q.y);
            if (d.pinch) r.zoomAt((p.x + q.x) / 2, (p.y + q.y) / 2, span / d.pinch);
            d.pinch = span;
            d.moved = true;
            return;
          }
          if (!d.moved && Math.hypot(x - d.x, y - d.y) < 6) return;
          d.moved = true;
          r.pan(x - d.x, y - d.y);
          d.x = x;
          d.y = y;
          setTip(null);
        }}
        onPointerUp={(e) => {
          touches.current.delete(e.pointerId);
          if (drag.current.moved) return;
          const [x, y] = at(e);
          const t = view.current!.pick(x, y);
          setTip(null);
          if (t) store.show({ type: t.type === 'person' ? 'person' : 'property', id: t.id });
        }}
        onPointerCancel={(e) => touches.current.delete(e.pointerId)}
        onPointerLeave={() => { setTip(null); view.current!.setHover(null); }}
        onWheel={(e) => { const [x, y] = at(e); view.current!.zoomAt(x, y, Math.exp(-e.deltaY * 0.0014)); setTip(null); }}
        onKeyDown={(e) => {
          const step = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key];
          const r = view.current!;
          if (step) r.pan(step[0], step[1]);
          else if (e.key === '+' || e.key === '=') r.zoomAt(canvas.current!.clientWidth / 2, canvas.current!.clientHeight / 2, 1.2);
          else if (e.key === '-') r.zoomAt(canvas.current!.clientWidth / 2, canvas.current!.clientHeight / 2, 1 / 1.2);
          else return;
          e.preventDefault();
        }} />
      <div className="zoom">
        <button type="button" aria-label="Zoom in" onClick={() => view.current!.zoomAt(canvas.current!.clientWidth / 2, canvas.current!.clientHeight / 2, 1.3)}>+</button>
        <button type="button" aria-label="Zoom out" onClick={() => view.current!.zoomAt(canvas.current!.clientWidth / 2, canvas.current!.clientHeight / 2, 1 / 1.3)}>−</button>
        <button type="button" aria-label="Back to my home" title="Back to my home" onClick={() => { store.goHome(); store.changed(); }}><svg viewBox="0 0 20 20" width="17" height="17"><path d="M2.5 10L10 3l7.5 7M5 8.5V17h10V8.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" /></svg></button>
      </div>
      {tip && <div className="tip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>}
    </>
  );
}
