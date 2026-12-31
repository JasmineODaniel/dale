import { useSyncExternalStore } from 'react';
import type { GameState, Id, Person, PlayerState } from '../sim/core/types';
import type { WorldConfig } from '../sim/core/config';
import { ageOf, districtOf } from '../sim/core/query';
import { createWorld, tick } from '../sim/engine';
import { openEvents } from '../sim/events/engine';
import { dispatch, type Command } from '../sim/player/commands';
import { findFamily, rollDice, takeOver } from '../sim/player/dice';
import { continueAs } from '../sim/player/succession';
import { timeUse } from '../sim/player/plan';
import type { Act, Result } from '../sim/player/actions/kit';
import { deserialise, serialise, summarise } from '../sim/save';
import { putSave, getSave } from './storage';

export type PanelId = 'week' | 'you' | 'home' | 'school' | 'work' | 'business' | 'property' | 'money' | 'health' | 'people' | 'map' | 'news' | 'menu';
export type Detail = { type: 'person' | 'property' | 'firm'; id: Id };
export type Screen = 'title' | 'birth' | 'play';
export interface Toast {
  key: number;
  text: string;
  tone: 'good' | 'bad' | 'plain' | 'big';
}

/** Seconds of real time each week lasts, by speed setting. */
export const PACE = [0, 7, 2.5, 0.7];
const AUTOSAVE_WEEKS = 26;

/**
 * Holds the running game and what the player is looking at. The simulation is only ever changed
 * here, by a tick or by a command.
 */
class Store {
  game: GameState | null = null;
  screen: Screen = 'title';
  /** Age of the child the dice found, before any change. */
  rolledAge = 0;
  /** The player whose turn it is at this screen. */
  seat: Id = 0;
  speed = 0;
  panel: PanelId | null = null;
  trail: Detail[] = [];
  /** Neighbourhood on show. */
  district: Id = 0;
  focus: { property: Id; stamp: number } | null = null;
  /** Events the player has put off until later. They still expire. */
  later = new Set<Id>();
  /** What came of the last choice, shown until dismissed. */
  outcome: { title: string; text: string } | null = null;
  toasts: Toast[] = [];
  private version = 0;
  private listeners = new Set<() => void>();
  private clock = 0;
  private savedWeek = 0;
  private saving = false;
  private toastKey = 0;

  subscribe = (f: () => void): (() => void) => {
    this.listeners.add(f);
    return () => this.listeners.delete(f);
  };
  snapshot = (): number => this.version;
  changed(): void {
    this.version++;
    for (const f of this.listeners) f();
  }

  get player(): PlayerState {
    return this.game!.players[this.seat];
  }
  get me(): Person {
    return this.game!.people[this.player.person];
  }
  get act(): Act {
    return { g: this.game!, pl: this.player, me: this.me };
  }

  /* ---------- Starting and loading ---------- */

  begin(seed: string, config: Partial<WorldConfig>): void {
    this.game = createWorld(seed, config);
    this.seat = 0;
    this.roll();
  }
  /** Roll the dice for the next player. Each roll finds a different child in the same country. */
  private roll(): void {
    const g = this.game!;
    const roll = rollDice(g);
    const p = findFamily(g, roll);
    const pl = takeOver(g, `Player ${g.players.length + 1}`, p, roll);
    this.seat = pl.id;
    this.rolledAge = ageOf(g, p);
    this.screen = 'birth';
    this.stopClock();
    this.changed();
  }
  addPlayer(): void {
    this.panel = null;
    this.trail = [];
    this.roll();
  }
  enter(): void {
    const pl = this.player;
    pl.hoursLeft = Math.max(0, timeUse(this.game!, pl).free);
    this.screen = 'play';
    this.trail = [];
    this.panel = 'week';
    this.later.clear();
    this.goHome();
    this.savedWeek = this.game!.week;
    this.changed();
  }
  adopt(g: GameState): void {
    this.game = g;
    this.seat = Math.max(0, g.players.findIndex((p) => !p.over));
    this.enter();
    this.panel = null;
    this.stopClock();
  }
  async load(slot: string): Promise<void> {
    const text = await getSave(slot);
    if (!text) throw new Error('That save is gone.');
    this.adopt(deserialise(text));
  }
  async save(slot: string): Promise<void> {
    const g = this.game;
    if (!g) return;
    await putSave(summarise(g, slot), serialise(g));
    this.savedWeek = g.week;
    if (slot !== 'auto') this.push('Saved.', 'good');
    this.changed();
  }
  private autosave(): void {
    if (!this.game || this.screen !== 'play' || this.saving) return;
    this.saving = true;
    void this.save('auto').catch((e: Error) => this.toast(`Autosave failed. ${e.message}`, 'bad')).finally(() => { this.saving = false; });
  }
  quit(): void {
    this.stopClock();
    this.autosave();
    this.game = null;
    this.screen = 'title';
    this.panel = null;
    this.trail = [];
    this.outcome = null;
    this.changed();
  }
  takeSeat(id: Id): void {
    this.seat = id;
    this.panel = null;
    this.trail = [];
    this.outcome = null;
    this.goHome();
    this.changed();
  }
  succeed(p: Person): void {
    continueAs(this.game!, this.player, p);
    this.enter();
  }
  /** Start another life in the same country, from a fresh roll. */
  reborn(): void {
    this.panel = null;
    this.roll();
  }

  /* ---------- Time ---------- */

  setSpeed(n: number): void {
    this.speed = n;
    this.clock = 0;
    this.changed();
  }
  stopClock(): void {
    this.speed = 0;
    this.clock = 0;
  }
  /** Called every frame with the milliseconds since the last one. */
  advance(ms: number): void {
    if (!this.game || this.screen !== 'play' || !this.speed || this.waiting()) return;
    this.clock += Math.min(ms, 250) / 1000;
    if (this.clock < PACE[this.speed]) return;
    this.clock = 0;
    this.week();
  }
  /** Is there something on screen that has to be answered first? */
  waiting(): boolean {
    return this.outcome !== null || this.pending() !== null || this.game!.players.every((p) => p.over);
  }
  pending(): { seat: Id; event: Id } | null {
    const g = this.game!;
    for (const pl of [this.player, ...g.players.filter((p) => p.id !== this.seat)]) {
      if (pl.over) continue;
      const e = openEvents(g, pl).find((x) => !this.later.has(x.id));
      if (e) return { seat: pl.id, event: e.id };
    }
    return null;
  }
  week(): void {
    const g = this.game!;
    const marks = g.players.map((p) => p.feed[p.feed.length - 1]);
    const wasOver = this.player.over;
    tick(g);
    const pl = this.player;
    const last = marks[this.seat];
    const fresh = pl.feed.slice(last ? pl.feed.lastIndexOf(last) + 1 : 0);
    for (const f of fresh.filter((x) => x.tone !== 'plain').slice(-3)) this.push(f.text, f.tone);
    const ask = this.pending();
    if (ask && ask.seat !== this.seat) this.takeSeat(ask.seat);
    if (pl.over && !wasOver) {
      this.stopClock();
      this.autosave();
      this.panel = null;
    } else if (g.week - this.savedWeek >= AUTOSAVE_WEEKS) {
      this.savedWeek = g.week;
      this.autosave();
    }
    this.changed();
  }

  /* ---------- Acting ---------- */

  /** Send a command to the simulation and show what came of it. */
  send(c: Command, quiet = false): Result {
    const r = dispatch(this.game!, this.seat, c);
    if (!quiet || !r.ok) this.push(r.text, r.ok ? 'plain' : 'bad');
    this.changed();
    return r;
  }
  choose(event: Id, title: string, choice: string): void {
    const r = dispatch(this.game!, this.seat, { type: 'choose', event, choice });
    this.outcome = { title, text: r.text };
    this.changed();
  }
  putOff(event: Id): void {
    this.later.add(event);
    this.changed();
  }
  bringBack(): void {
    this.later.clear();
    this.changed();
  }
  dismissOutcome(): void {
    this.outcome = null;
    this.changed();
  }
  toast(text: string, tone: Toast['tone'] = 'plain'): void {
    this.push(text, tone);
    this.changed();
  }
  private push(text: string, tone: Toast['tone']): void {
    const key = ++this.toastKey;
    this.toasts = [...this.toasts.slice(-3), { key, text, tone }];
    setTimeout(() => {
      this.toasts = this.toasts.filter((t) => t.key !== key);
      this.changed();
    }, Math.min(9000, 3200 + text.length * 35));
  }

  /* ---------- Looking ---------- */

  open(p: PanelId | null): void {
    this.panel = this.panel === p && !this.trail.length ? null : p;
    this.trail = [];
    this.changed();
  }
  show(d: Detail): void {
    const top = this.trail[this.trail.length - 1];
    if (top && top.type === d.type && top.id === d.id) return;
    this.trail = [...this.trail.slice(-8), d];
    this.changed();
  }
  back(): void {
    this.trail = this.trail.slice(0, -1);
    this.changed();
  }
  close(): void {
    this.panel = null;
    this.trail = [];
    this.changed();
  }
  visit(district: Id): void {
    this.district = district;
    this.changed();
  }
  lookAt(property: Id): void {
    this.district = this.game!.properties[property].district;
    this.focus = { property, stamp: performance.now() };
    this.changed();
  }
  goHome(): void {
    const home = this.game!.households[this.me.household].property;
    this.district = districtOf(this.game!, this.me).id;
    if (home !== null) this.focus = { property: home, stamp: performance.now() };
  }
}

export const store = new Store();
/** Re-render when the game or the view changes. */
export function useStore(): Store {
  useSyncExternalStore(store.subscribe, store.snapshot);
  return store;
}
