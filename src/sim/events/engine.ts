import type { GameState, LifeEvent, PlayerState } from '../core/types';
import { chance, shuffle } from '../core/rng';
import { ageOf } from '../core/query';
import { feed } from '../core/log';
import { nearest } from '../systems/crime';
import { CONDITION } from '../data/conditions';
import type { Choice, Ctx, EventDef } from './kit';
import { YOUTH } from './youth';
import { FAMILY } from './family';
import { WORK } from './work';
import { SPECIAL } from './special';

let table: Map<string, EventDef> | null = null;
/** Built on first use, because the event modules and this one refer to each other. */
export function events(): Map<string, EventDef> {
  table ??= new Map([...YOUTH, ...FAMILY, ...WORK, ...SPECIAL].map((d) => [d.id, d]));
  return table;
}

export const ctx = (g: GameState, pl: PlayerState): Ctx => {
  const me = g.people[pl.person];
  return { g, pl, me, age: ageOf(g, me) };
};

export function trigger(g: GameState, pl: PlayerState, def: string, data: LifeEvent['data']): LifeEvent {
  const e: LifeEvent = { id: g.nextId++, def, person: pl.person, week: g.week, data, resolved: false };
  pl.events.push(e);
  return e;
}

/** Weeks an event waits for an answer before life answers it. */
const PATIENCE = 6;
/** Shortest gap between two chance events, so a life is not one emergency after another. */
const BREATHER = 3;

export function eventWeek(g: GameState, pl: PlayerState): void {
  const c = ctx(g, pl);
  if (!c.me.alive || pl.over) return;
  pl.events = pl.events.filter((e) => stillStands(g, e));
  for (const e of [...pl.events]) if (g.week - e.week >= PATIENCE) {
    const open = events().get(e.def)!.choices(c, e).filter((x) => !x.blocked);
    const last = open[open.length - 1];
    if (last) {
      const text = resolveEvent(g, pl, e.id, last.id);
      if (text) feed(g, pl.id, `You left it too long to decide. ${text}`);
    } else pl.events = pl.events.filter((x) => x !== e);
    if (!c.me.alive) return;
  }
  if (c.me.missing) return;
  // Consequences of things already happening come first, and do not wait their turn.
  for (const x of c.me.health.conditions) {
    // A cold that will clear by itself is not a decision.
    if (x.treatment || (CONDITION[x.def].growth < 0 && x.severity < 42) || pl.events.some((e) => e.def === 'ill' && e.data.cond === x.def)) continue;
    const worse = x.refused && x.severity > 55 && g.week - (pl.cooldown[`ill:${x.def}`] ?? -99) > 12;
    if ((!x.refused && g.week - (pl.cooldown[`ill:${x.def}`] ?? -99) > 2) || worse) {
      pl.cooldown[`ill:${x.def}`] = g.week;
      trigger(g, pl, 'ill', { cond: x.def });
    }
  }
  for (const k of g.cases) {
    if (k.kind !== 'kidnapping' || k.status !== 'open' || k.victim === c.me.id || (g.week - k.opened) % 3 !== 0) continue;
    if (pl.events.some((e) => e.def === 'kidnap') || !nearest(g, g.people[k.victim]).some((q) => q.id === c.me.id)) continue;
    trigger(g, pl, 'kidnap', { case: k.id, who: k.victim, call: g.week - k.opened });
  }
  if (c.age === 18 && pl.cooldown.eighteen === undefined) {
    pl.cooldown.eighteen = g.week;
    trigger(g, pl, 'eighteen', {});
  }
  if (pl.events.length || g.week - (pl.cooldown['*'] ?? -99) < BREATHER) return;
  for (const d of shuffle(g, [...events().values()])) {
    if (g.week - (pl.cooldown[d.id] ?? -9999) < (d.rest ?? 26)) continue;
    const r = d.rate(c);
    if (r <= 0 || !chance(g, 1 - Math.exp(-r / 52))) continue;
    const data = d.make ? d.make(c) : {};
    if (!data) continue;
    pl.cooldown[d.id] = pl.cooldown['*'] = g.week;
    trigger(g, pl, d.id, data);
    return;
  }
}

/** Is everyone the event is about still here to have it happen to them? */
export function stillStands(g: GameState, e: LifeEvent): boolean {
  const need = events().get(e.def)?.needs;
  const p = g.people[e.person];
  if ((need === 'job' && !p.job) || (need === 'school' && !p.edu.now)) return false;
  if (typeof e.data.who === 'number' && !g.people[e.data.who].alive) return false;
  if (typeof e.data.firm === 'number' && g.businesses[e.data.firm].closed !== null) return false;
  if (e.def === 'kidnap') return g.cases[Number(e.data.case)].status === 'open';
  return true;
}

export interface EventView {
  id: number;
  title: string;
  text: string;
  mood: EventDef['mood'];
  choices: Choice[];
}
export function viewEvent(g: GameState, pl: PlayerState, e: LifeEvent): EventView {
  const d = events().get(e.def)!;
  const c = ctx(g, pl);
  return { id: e.id, title: d.title(c, e), text: d.text(c, e), mood: d.mood, choices: d.choices(c, e) };
}

/** Carry out a choice. Returns what happened, or null if it could not be made. */
export function resolveEvent(g: GameState, pl: PlayerState, id: number, choice: string): string | null {
  const e = pl.events.find((x) => x.id === id);
  if (!e || !stillStands(g, e)) return null;
  const c = ctx(g, pl);
  const pick = events().get(e.def)!.choices(c, e).find((x) => x.id === choice);
  if (!pick || pick.blocked) return null;
  pl.events = pl.events.filter((x) => x !== e);
  e.resolved = true;
  const text = pick.run(c, e);
  feed(g, pl.id, text, 'plain');
  return text;
}

/** Events waiting for an answer that still make sense. */
export const openEvents = (g: GameState, pl: PlayerState): LifeEvent[] => pl.events.filter((e) => stillStands(g, e));
