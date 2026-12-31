import type { Id, Person, Relation } from '../../core/types';
import { chance, gauss } from '../../core/rng';
import { clamp, nice } from '../../core/util';
import { ageOf, commutable, homeOf, isFree, kinship, money, relationOf, settlementOf } from '../../core/query';
import { charge, earn, funds } from '../../systems/finance';
import { attracted, courtable, divorce, endDating, fertility, partnerOf, startDating, warm, wed } from '../../systems/relationships';
import { transfer } from '../../systems/household';
import { chemistry, ensureRelation } from '../../world/people';
import { ROLE } from '../../data/roles';
import { fitFor } from '../../systems/staffing';
import { runsHome } from '../../systems/household';
import { trigger } from '../../events/engine';
import { done, no, NO_TIME, useHours, type Act, type Result } from './kit';

export interface Interaction {
  id: string;
  label: string;
  hours: number;
  cost: number;
  blocked: string | null;
  run: (a: Act, q: Person, r: Relation) => string;
}

const act = (id: string, label: string, hours: number, cost: number, run: Interaction['run'], blocked: string | null = null): Interaction => ({ id, label, hours, cost, run, blocked });

/** How a conversation lands depends on both temperaments, on charm, and on the mood each is in. */
function reception(a: Act, q: Person): number {
  return chemistry(a.me, q) * 0.8 + (a.me.apt.charm - 50) / 90 + (q.health.mind - 60) / 160 - Math.max(0, q.health.stress - 60) / 120 + gauss(a.g, 0, 0.45);
}

/** Everything the player could do with this person right now, and why some of it is out of reach. */
export function interactions(a: Act, q: Person): Interaction[] {
  const { g, me } = a;
  const r = relationOf(g, me.id, q.id);
  const w = r?.warmth ?? 0;
  const age = ageOf(g, me);
  const theirs = ageOf(g, q);
  const cpi = g.economy.cpi;
  const kin = kinship(g, me, q);
  const far = !commutable(g, settlementOf(g, me).id, settlementOf(g, q).id);
  const out: Interaction[] = [];
  out.push(act('chat', far ? 'Call them' : 'Talk', 1, 0, (a, q, r) => {
    const x = reception(a, q);
    warm(r, 1.6 + x * 2.6);
    a.me.health.mind = clamp(a.me.health.mind + 0.6);
    return x > 0.5 ? `You and ${q.first} talked for longer than you meant to.` : x > -0.3 ? `You caught up with ${q.first}.` : `${q.first} seemed distracted. It was hard work.`;
  }));
  out.push(act('time', 'Spend an afternoon together', 5, age < 16 ? 3 * cpi : 22 * cpi, (a, q, r) => {
    const x = reception(a, q);
    warm(r, 5 + x * 5);
    a.me.health.stress = clamp(a.me.health.stress - 3);
    a.me.health.mind = clamp(a.me.health.mind + 1.5);
    if (r.dating || a.me.spouse === q.id) r.romance = clamp(r.romance + 3 + x * 2);
    return x > -0.2 ? `A good afternoon with ${q.first}.` : `You both checked the time a lot.`;
  }, far ? 'They live too far away for an afternoon' : null));
  const gift = nice(Math.max(8, Math.min(funds(g, me) * 0.03, 160)) * cpi);
  out.push(act('gift', `Give a present (${money(g, gift)})`, 1, gift, (a, q, r) => {
    warm(r, 5 + (100 - q.traits.ambition) / 40);
    return `${q.first} was pleased, and slightly suspicious.`;
  }));
  if (r && r.warmth < 25) out.push(act('sorry', 'Apologise', 2, 0, (a, q, r) => {
    const good = chance(a.g, clamp(0.5 + (q.traits.kindness - 50) / 120 + (a.me.apt.charm - 50) / 200, 0.1, 0.95));
    warm(r, good ? 13 : -3);
    if (good) r.estranged = false;
    return good ? `${q.first} was quiet, and then said that it was all right.` : `${q.first} was not ready to hear it.`;
  }));
  out.push(act('argue', 'Have it out with them', 1, 0, (a, q, r) => {
    r.warmth = clamp(r.warmth - 12 - Math.max(0, q.traits.nerve - 50) / 8, -100, 100);
    a.me.health.stress = clamp(a.me.health.stress - 5);
    q.health.stress = clamp(q.health.stress + 8);
    return 'You said what you had been thinking. It felt good for about a minute.';
  }));
  if (theirs >= 18 && age >= 16 && !me.job && !g.businesses.some((b) => b.closed === null && b.manager === me.id)) out.push(act('jobs', 'Ask about work', 1, 0, (a, q, r) => {
    const firm = q.job?.business ?? a.g.businesses.find((b) => b.closed === null && b.manager === q.id)?.id;
    const v = firm === undefined ? undefined : a.g.vacancies.find((x) => x.business === firm && fitFor(a.g, a.me, ROLE[x.role]) > 0.45);
    if (v && r.warmth > 18) {
      trigger(a.g, a.pl, 'interview', { vacancy: v.id, firm: v.business, role: v.role, round: 0, score: 0.1, part: a.me.edu.now ? 1 : 0 });
      return `${q.first} put in a word. ${a.g.businesses[v.business].name} will see you about a job.`;
    }
    warm(r, -0.5);
    return v ? `${q.first} was vague. You may not know ${q.sex === 'f' ? 'her' : 'him'} well enough yet.` : `${q.first} has not heard of anything that would suit you.`;
  }));
  if (age < 25 && kin && theirs >= 25 && q.household === me.household) out.push(act('allowance', 'Ask for money', 1, 0, (a, q, r) => {
    const h = homeOf(a.g, q);
    const v = Math.round(Math.min(h.fund * 0.03, 60 * a.g.economy.cpi * (age / 12)));
    if ((a.pl.cooldown.allowance ?? -99) > a.g.week - 6) { warm(r, -3); return `“Again?” said ${q.first}.`; }
    a.pl.cooldown.allowance = a.g.week;
    if (h.arrears > 0 || v < 3) { q.health.stress = clamp(q.health.stress + 3); return `${q.first} looked in a drawer, and then said not this week.`; }
    if (r.warmth < 15 || !chance(a.g, 0.35 + r.warmth / 160)) { warm(r, -1.5); return `${q.first} said no.`; }
    h.fund -= v;
    earn(a.g, a.me, v, 'From family', false);
    return `${q.first} gave you ${money(a.g, v)} and asked you not to mention it.`;
  }));
  if (age >= 18 && theirs >= 18 && !kin && !partnerOf(g, me) && courtable(g, me, q)) out.push(...courting(a, q, w));
  if (age >= 14 && age < 18 && !kin && !partnerOf(g, me) && courtable(g, me, q)) out.push(...courting(a, q, w));
  if (r?.dating) {
    if (age >= 20 && theirs >= 20) out.push(act('propose', 'Ask them to marry you', 2, 350 * cpi, (a, q, r) => {
      const p = clamp((r.romance - 40) / 45 + (r.warmth - 40) / 120, 0.02, 0.97);
      if (chance(a.g, p)) { wed(a.g, a.me, q); return `${q.first} said yes before you had finished asking.`; }
      warm(r, -8);
      return `${q.first} held your hand and said not yet.`;
    }));
    out.push(act('split', 'End the relationship', 1, 0, (a, q) => { endDating(a.g, a.me, q); return `It is over between you and ${q.first}.`; }));
  }
  if (me.spouse === q.id) {
    const mother = me.sex === 'f' ? me : q;
    if (me.sex !== q.sex && !mother.pregnant && ageOf(g, mother) >= 20) out.push(act('child', 'Try for a child', 1, 0, (a, q, r) => {
      if (q.goal !== 'family' && r.warmth < 30) return `${q.first} does not think this is the time.`;
      if (chance(a.g, fertility(ageOf(a.g, mother)) * 0.6)) { mother.pregnant = { due: a.g.week + 39, other: mother.id === a.me.id ? q.id : a.me.id }; return 'You are expecting a child.'; }
      return 'Not this month.';
    }, (a.pl.cooldown.child ?? -99) > g.week - 4 ? 'Give it a few weeks' : null));
    out.push(act('divorce', 'Ask for a divorce', 2, 0, (a, q) => { divorce(a.g, a.me, q); return `You and ${q.first} have divorced. Savings were split.`; }));
  }
  if (runsHome(g, me) && homeOf(g, me).property !== null && q.household !== me.household && age >= 18 && (kin || r?.dating || w > 60)) out.push(act('movein', 'Invite them to live with you', 2, 0, (a, q, r) => {
    const eager = r.warmth / 100 + (homeOf(a.g, q).arrears > 2 ? 0.5 : 0) + (homeOf(a.g, q).property === null ? 0.8 : 0) + (ageOf(a.g, q) > 70 ? 0.25 : 0) - (homeOf(a.g, q).tenure === 'own' ? 0.4 : 0);
    if (q.spouse !== null || eager < 0.62) return `${q.first} thanked you, and said no.`;
    transfer(a.g, q, homeOf(a.g, a.me));
    return `${q.first} arrived with two suitcases and a plant.`;
  }));
  return out.map((i) => ({ ...i, blocked: i.blocked ?? (i.cost > 0 && funds(g, me) < i.cost ? 'You cannot afford it' : a.pl.hoursLeft < i.hours ? 'Not enough free hours' : null) }));
}

function courting(a: Act, q: Person, w: number): Interaction[] {
  const taken = partnerOf(a.g, q) !== null;
  return [
    act('flirt', 'Flirt', 1, 0, (a, q, r) => {
      if (!attracted(q, a.me)) { warm(r, -1); return `${q.first} was friendly about it, in a way that settled the question.`; }
      const x = reception(a, q);
      r.romance = clamp(r.romance + Math.max(-3, 5 + x * 7));
      warm(r, x * 2);
      return x > 0 ? `${q.first} looked at the floor, and smiled at it.` : 'That came out differently in your head.';
    }),
    act('askout', 'Ask them out', 3, 25 * a.g.economy.cpi, (a, q, r) => {
      if (taken || !attracted(q, a.me)) { warm(r, -4); return taken ? `${q.first} is with someone.` : `${q.first} said, kindly, that it was not going to happen.`; }
      if (chance(a.g, clamp(0.12 + r.romance / 75 + r.warmth / 160, 0.03, 0.95))) { startDating(a.g, a.me, q); return `You and ${q.first} are together.`; }
      warm(r, -5);
      return `${q.first} said ${q.sex === 'f' ? 'she' : 'he'} was busy, without saying when.`;
    }, w < 5 ? 'You barely know each other' : null),
  ];
}

export function interact(a: Act, other: Id, kind: string): Result {
  const q = a.g.people[other];
  if (!q || !isFree(q) || q.id === a.me.id) return no('They cannot be reached.');
  const i = interactions(a, q).find((x) => x.id === kind);
  if (!i) return no('That is not possible with this person.');
  if (i.blocked) return no(i.blocked);
  if (!useHours(a, i.hours)) return no(NO_TIME);
  if (i.cost) charge(a.g, a.me, i.cost, kind === 'gift' ? 'Gifts' : 'Going out');
  if (kind === 'child') a.pl.cooldown.child = a.g.week;
  const r = ensureRelation(a.g, a.me.id, q.id, 'friend');
  r.last = a.g.week;
  return done(i.run(a, q, r));
}
