import type { Case, GameState, Person } from '../core/types';
import { chance, gauss, pick, rint, rnd } from '../core/rng';
import { clamp, nice } from '../core/util';
import { ageOf, districtOf, familyOf, homeOf, otherIn, settlementOf } from '../core/query';
import { feed, news, tell } from '../core/log';
import { charge } from './finance';
import { catchCondition } from './health';

export function openCase(g: GameState, kind: Case['kind'], victim: Person, o: Partial<Case> = {}): Case {
  const c: Case = { id: g.cases.length, kind, victim: victim.id, opened: g.week, progress: 0, ransom: 0, police: true, investigator: false, appeal: false, status: 'open', outcome: null, ...o };
  g.cases.push(c);
  return c;
}

/** Everyone who would drop everything for this person: household and close family. */
export function nearest(g: GameState, p: Person): Person[] {
  const out = new Map<number, Person>();
  for (const q of familyOf(g, homeOf(g, p))) if (q.id !== p.id) out.set(q.id, q);
  for (const id of p.rels) {
    const r = g.relations[id];
    const q = g.people[otherIn(r, p.id)];
    if (q.alive && r.bond === 'kin' && r.warmth > 30) out.set(q.id, q);
  }
  return [...out.values()];
}

export function kidnap(g: GameState, victim: Person): Case {
  const h = homeOf(g, victim);
  const means = Math.max(h.fund, h.income * 26, ...familyOf(g, h).map((p) => (p.player !== null ? p.cash + p.savings : 0)));
  victim.missing = true;
  const c = openCase(g, 'kidnapping', victim, { ransom: nice(clamp(means * 0.55, 2500, 900000)), police: false });
  for (const q of nearest(g, victim)) {
    q.health.stress = clamp(q.health.stress + 34);
    q.health.mind = clamp(q.health.mind - 14);
  }
  tell(g, victim, 'You have been taken by strangers.', 'has been kidnapped.', 'big');
  news(g, `${victim.first} ${victim.last}, ${ageOf(g, victim)}, has been missing from ${districtOf(g, victim).name} since this week. Police are asking for witnesses.`, 'bad');
  return c;
}

/** Weekly movement on open cases. */
export function investigate(g: GameState): void {
  for (const c of g.cases) {
    if (c.status !== 'open') continue;
    const v = g.people[c.victim];
    const weeks = g.week - c.opened;
    const station = g.institutions.find((i) => i.kind === 'police' && i.settlement === settlementOf(g, v).id);
    const force = station ? station.quality : 34;
    c.progress += (c.police ? force * 0.12 : 1) + (c.investigator ? 9 : 0) + (c.appeal ? rnd(g) * 7 : 0) + gauss(g, 0, 3);
    if (c.kind !== 'kidnapping') {
      if (c.progress > 100) {
        c.status = 'solved';
        c.outcome = 'An arrest was made.';
        tell(g, v, `The police have made an arrest in your ${c.kind} case.`, null, 'good');
      } else if (weeks > 24) c.status = 'cold';
      continue;
    }
    // Families without a player at home choose for themselves in the first weeks.
    if (weeks === 1 && !nearest(g, v).some((q) => q.player !== null)) {
      const head = g.people[homeOf(g, v).head];
      c.police = chance(g, 0.75);
      if (homeOf(g, v).fund > c.ransom && chance(g, 0.5)) {
        charge(g, head, c.ransom, 'Ransom');
        settleRansom(g, c);
        continue;
      }
    }
    if (c.progress >= 78) endKidnapping(g, c, chance(g, 0.9) ? 'rescued' : 'harmed');
    else if (weeks > 10 && chance(g, 0.07)) endKidnapping(g, c, chance(g, 0.35) ? 'escaped' : 'lost');
  }
}

/** Paying usually works. Usually. */
export function settleRansom(g: GameState, c: Case): void {
  const r = rnd(g);
  if (r < 0.72) endKidnapping(g, c, 'released');
  else if (r < 0.9) {
    c.ransom = nice(c.ransom * 0.6);
    for (const q of nearest(g, g.people[c.victim])) if (q.player !== null) feed(g, q.player, 'The money was taken and nobody was released. They are asking for more.', 'bad');
  } else endKidnapping(g, c, 'lost');
}

function endKidnapping(g: GameState, c: Case, how: 'rescued' | 'released' | 'escaped' | 'harmed' | 'lost'): void {
  const v = g.people[c.victim];
  c.status = how === 'lost' ? 'cold' : 'solved';
  if (how === 'lost') {
    c.outcome = 'Never found.';
    news(g, `Hopes fade in the search for ${v.first} ${v.last}.`, 'bad');
    for (const q of nearest(g, v)) {
      q.health.mind = clamp(q.health.mind - 18);
      if (q.player !== null) feed(g, q.player, `The search for ${v.first} has been called off. There has been no word for weeks.`, 'big');
    }
    if (v.player !== null) {
      // A player's own story does not end off stage: they get out, badly shaken.
      v.missing = false;
      v.health.body = clamp(v.health.body - 25);
      v.health.mind = clamp(v.health.mind - 25);
      c.outcome = 'Found alive by chance.';
      tell(g, v, 'A door was left unlocked. You walked until you found a road.', 'has been found alive.', 'big');
    }
    return;
  }
  v.missing = false;
  c.outcome = { rescued: 'Rescued by police.', released: 'Released after a ransom was paid.', escaped: 'Escaped.', harmed: 'Rescued, injured.' }[how];
  v.health.mind = clamp(v.health.mind - 20);
  if (how === 'harmed') {
    v.health.body = clamp(v.health.body - 22);
    catchCondition(g, v, 'fracture');
  }
  if (chance(g, 0.6)) catchCondition(g, v, 'depression', 40);
  for (const q of nearest(g, v)) {
    q.health.stress = clamp(q.health.stress - 25);
    q.health.mind = clamp(q.health.mind + 12);
  }
  tell(g, v, `You are home. ${c.outcome}`, `is home. ${c.outcome}`, 'big');
  news(g, `${v.first} ${v.last} is home safe${how === 'harmed' ? ', though injured' : ''}.`, 'good');
}

/** Burglary, fraud and worse, more often where streets are unsafe. */
export function crimeWeek(g: GameState): void {
  const pressure = 1 + (g.economy.unemployment - 7) * 0.05;
  if (chance(g, 0.34 * pressure)) {
    const h = pick(g, g.households);
    if (!h.ended && h.property !== null) {
      const d = districtOf(g, g.people[h.head]);
      if (rnd(g) * 100 > d.safety) {
        const head = g.people[h.head];
        const lost = nice(Math.min(rint(g, 150, 1400) * g.economy.cpi, Math.max(100, h.fund * 0.2 + 200)));
        const victim = familyOf(g, h).find((p) => p.player !== null && h.head === p.id) ?? head;
        charge(g, victim, lost, 'Burglary');
        openCase(g, 'burglary', victim);
        for (const p of familyOf(g, h)) {
          p.health.stress = clamp(p.health.stress + 8);
          if (p.player !== null) feed(g, p.player, 'Your home was burgled while everyone was out.', 'bad');
        }
        if (victim.player === null) tell(g, victim, '', 'was burgled.', 'bad');
      }
    }
  }
  // Rare. The rate is per resident, so most years pass without one near the player.
  if (chance(g, 0.006 * pressure)) {
    const kids = g.people.filter((p) => p.alive && !p.missing && p.player === null && ageOf(g, p) >= 5 && ageOf(g, p) < 17);
    const v = kids.length ? pick(g, kids) : null;
    if (v && rnd(g) * 130 > districtOf(g, v).safety) kidnap(g, v);
  }
}
