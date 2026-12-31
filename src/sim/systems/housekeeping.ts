import type { GameState } from '../core/types';

/**
 * Keep the state from growing for ever. Relationships with the dead are dropped after two years,
 * once grief no longer depends on them, and finished loans and vacancies are cleared of references.
 */
export function compact(g: GameState): void {
  const gone = (id: number): boolean => !g.people[id].alive && g.week - (g.people[id].died ?? 0) > 104;
  const kept = g.relations.filter((r) => {
    if (gone(r.a) || gone(r.b)) return false;
    // Forgotten acquaintances: no family tie, no feeling either way, no contact for three years.
    return !(r.bond !== 'kin' && !r.dating && Math.abs(r.warmth) < 9 && g.week - r.last > 156);
  });
  for (const p of g.people) p.rels = [];
  kept.forEach((r, i) => {
    r.id = i;
    g.people[r.a].rels.push(i);
    g.people[r.b].rels.push(i);
  });
  g.relations = kept;
  for (const p of g.people) if (gone(p.id) && p.player === null) p.diary = p.diary.slice(-3);
  g.loans = g.loans.filter((l) => !l.closed);
  g.loans.forEach((l, i) => (l.id = i));
}
