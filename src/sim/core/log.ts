import type { GameState, Person, Tone } from './types';
import { kinship, relationOf } from './query';

const NPC_DIARY = 14;
const FEED = 400;

/**
 * Record something that happened to a person. `you` is written to the person themselves, `they`
 * completes a sentence that starts with their first name and reaches players who are close to them.
 */
export function tell(g: GameState, p: Person, you: string, they: string | null, tone: Tone = 'plain'): void {
  const mine = p.player !== null;
  p.diary.push({ week: g.week, text: mine || !they ? you : `${p.first} ${they}`, tone });
  if (!mine && p.diary.length > NPC_DIARY) p.diary.splice(0, p.diary.length - NPC_DIARY);
  if (mine) feed(g, p.player!, you, tone);
  if (!they) return;
  for (const pl of g.players) {
    if (pl.person === p.id || pl.over) continue;
    const me = g.people[pl.person];
    const kin = kinship(g, me, p);
    const r = relationOf(g, me.id, p.id);
    if (!kin && !(r && (r.warmth > 40 || r.dating))) continue;
    if (tone === 'plain' && me.household !== p.household && !(r && r.warmth > 60)) continue;
    feed(g, pl.id, `${p.first}${kin ? `, your ${kin},` : ''} ${they}`, tone, p.id);
  }
}

export function feed(g: GameState, player: number, text: string, tone: Tone = 'plain', about?: number): void {
  const list = g.players[player].feed;
  list.push({ week: g.week, text, tone, about });
  if (list.length > FEED) list.splice(0, list.length - FEED);
}

export function news(g: GameState, text: string, tone: Tone = 'plain'): void {
  g.news.push({ week: g.week, text, tone });
  if (g.news.length > 160) g.news.splice(0, g.news.length - 160);
}
