import type { GameState, Person, PlayerState } from '../core/types';
import { ageOf, firmsOf, isFree, kinship, money, otherIn } from '../core/query';
import { worthOf } from '../systems/finance';
import { takeOver } from './dice';
import { timeUse } from './plan';

/** Family members a player may go on living as after their character dies. */
export function successors(g: GameState, pl: PlayerState): { p: Person; kin: string }[] {
  const dead = g.people[pl.person];
  const ids = new Set([...dead.children, ...dead.children.flatMap((c) => g.people[c].children), ...dead.rels.map((i) => otherIn(g.relations[i], dead.id))]);
  const out: { p: Person; kin: string }[] = [];
  for (const id of ids) {
    const p = g.people[id];
    const kin = kinship(g, dead, p);
    if (kin && isFree(p) && p.player === null && ageOf(g, p) >= 8 && ageOf(g, p) < 75) out.push({ p, kin });
  }
  const rank = (k: string): number => (['daughter', 'son'].includes(k) ? 0 : k.startsWith('grand') ? 1 : 2);
  return out.sort((a, b) => rank(a.kin) - rank(b.kin) || ageOf(g, b.p) - ageOf(g, a.p));
}

export function continueAs(g: GameState, pl: PlayerState, p: Person): PlayerState {
  g.people[pl.person].player = null;
  const next = takeOver(g, pl.name, p, null, pl);
  next.hoursLeft = Math.max(0, timeUse(g, next).free);
  return next;
}

export interface Reckoning {
  label: string;
  score: number;
  note: string;
}
/**
 * How a life went, on six separate scales. There is deliberately no total: a rich and lonely life
 * and a poor and loved one are different, not better or worse.
 */
export function reckon(g: GameState, p: Person): Reckoning[] {
  const cap = (v: number): number => Math.round(Math.max(0, Math.min(100, v)));
  const warm = p.rels.map((i) => ({ r: g.relations[i], o: g.people[otherIn(g.relations[i], p.id)] }));
  const loved = warm.filter((x) => x.r.warmth > 45).length;
  const feuds = warm.filter((x) => x.r.warmth < -20).length;
  const kids = p.children.length;
  const worth = p.alive ? worthOf(g, p).total : Math.max(0, ...g.players.filter((x) => x.lives.includes(p.id)).flatMap((x) => x.worth.slice(-3).map((w) => w.value)));
  const real = worth / g.economy.cpi;
  const years = Object.values(p.experience).reduce((s, x) => s + x, 0);
  const best = Math.max(...Object.values(p.skills));
  const age = ageOf(g, p);
  return [
    { label: 'Health', score: cap(p.alive ? (p.health.body + p.health.fitness) / 2 : age * 1.1), note: p.alive ? `${Math.round(p.health.body)} out of 100 in body` : `Lived to ${age}` },
    { label: 'Peace of mind', score: cap(p.health.mind), note: p.health.stress > 60 ? 'Carried a lot' : 'Slept well, mostly' },
    { label: 'People', score: cap(loved * 14 - feuds * 8 + (p.spouse !== null ? 8 : 0)), note: `${loved} ${loved === 1 ? 'person' : 'people'} close, ${feuds} at odds` },
    { label: 'Family', score: cap(kids * 18 + warm.filter((x) => x.r.bond === 'kin' && x.r.warmth > 30).length * 9), note: kids ? `${kids} ${kids === 1 ? 'child' : 'children'}` : 'No children' },
    { label: 'Learning and work', score: cap(p.edu.level * 12 + Math.min(30, years * 1.2) + best * 0.3), note: years >= 1 ? `${Math.round(years)} years of work` : 'Never held a job for long' },
    { label: 'Security', score: cap(real <= 0 ? 6 : Math.log10(real) * 17 - 18), note: `${firmsOf(g, p.id).length ? 'Owned a business. ' : ''}Net worth ${money(g, worth)}${g.economy.cpi > 1.15 ? `, or ${money(g, real)} in ${g.config.startYear} prices` : ''}` },
  ];
}
