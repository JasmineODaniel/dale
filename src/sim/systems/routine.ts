import type { GameState, Id, Person } from '../core/types';
import { noise } from '../core/rng';
import { ageOf, homeOf } from '../core/query';
import { inTerm } from '../core/time';

/** One journey in a person's day. Property ids say where; hours say when they set off. */
export interface Trip {
  from: Id;
  to: Id;
  at: number;
}

/**
 * Where somebody goes on an ordinary day this week. It follows from their real job, school and
 * temperament, so watching a street tells you something true about who lives there.
 */
export function dayOf(g: GameState, p: Person): Trip[] {
  const h = homeOf(g, p);
  if (!p.alive || p.missing || h.property === null) return [];
  const home = h.property;
  const r = (k: number): number => noise(p.id, g.week, k);
  const age = ageOf(g, p);
  if (age < 4) return [];
  const badly = p.health.conditions.some((c) => c.severity > 55);
  const trips: Trip[] = [];
  let main: Id | null = null;
  let out = 0;
  let back = 0;
  if (p.job && !badly) {
    main = g.businesses[p.job.business].property;
    out = 7.2 + r(1) * 1.6;
    back = p.job.hours < 20 ? out + 5 : 16.8 + r(2) * 1.8;
  } else if (p.edu.now && inTerm(g.week) && !badly) {
    main = g.institutions[p.edu.now.school].property;
    out = 7.7 + r(1) * 0.7;
    back = 14.8 + r(2) * 1.4;
  } else {
    const firm = g.businesses.find((b) => b.closed === null && b.manager === p.id && b.property !== null);
    if (firm) {
      main = firm.property;
      out = 8 + r(1);
      back = 17.5 + r(2) * 2;
    }
  }
  if (main !== null && main !== home) trips.push({ from: home, to: main, at: out }, { from: main, to: home, at: back });
  const places = g.districts[g.properties[home].district].properties.filter((i) => {
    const q = g.properties[i];
    return q.kind === 'shop' || q.kind === 'civic' || (q.kind === 'land' && q.owner === -1);
  });
  if (!places.length) return trips;
  const go = (at: number, stay: number, k: number): void => {
    const to = places[Math.floor(r(k) * places.length)];
    trips.push({ from: home, to, at }, { from: to, to: home, at: at + stay });
  };
  if (main === null && age >= 12 && r(3) < 0.75) go(9.5 + r(4) * 3.5, 1.6 + r(5) * 2, 6);
  if (age >= 14 && r(7) < 0.2 + p.traits.sociability / 220) go(Math.max(back + 1.2, 18.4) + r(8) * 1.2, 1.4 + r(9) * 1.4, 10);
  return trips;
}
