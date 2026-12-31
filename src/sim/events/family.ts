import type { Person } from '../core/types';
import { ageOf, familyOf, fullName, homeOf, kinship, money, otherIn, relationOf } from '../core/query';
import { clamp, nice } from '../core/util';
import { charge, funds, openLoan } from '../systems/finance';
import { attracted, courtable, divorce, fertility, partnerOf, startDating, wed } from '../systems/relationships';
import { CONDITION } from '../data/conditions';
import { beginTreatment, treatmentCost } from '../systems/health';
import { runsHome } from '../systems/household';
import { bond, He, he, him, his, kin, mind, num, odds, pct, roll, skill, someone, stress, who, type Ctx, type EventDef } from './kit';

const closest = (c: Ctx, test: (q: Person) => boolean): Person | null => {
  const l = c.me.rels.map((i) => c.g.relations[i]).filter((r) => test(c.g.people[otherIn(r, c.me.id)])).sort((a, b) => b.warmth - a.warmth)[0];
  return l ? c.g.people[otherIn(l, c.me.id)] : null;
};
const spouse = (c: Ctx): Person | null => (c.me.spouse !== null ? c.g.people[c.me.spouse] : null);
const kidsAtHome = (c: Ctx): Person[] => c.me.children.map((i) => c.g.people[i]).filter((q) => q.alive && !q.missing && q.household === c.me.household);

export const FAMILY: EventDef[] = [
  {
    id: 'romance', mood: 'people', rest: 22,
    rate: (c) => (c.age >= 14 && c.age < 75 && !partnerOf(c.g, c.me) ? 0.9 * (0.5 + c.me.apt.charm / 100) * (c.pl.plan.hours.friends > 3 ? 1.2 : 0.6) : 0),
    make: (c) => { const q = someone(c, (x, w) => w > 4 && x.player === null && courtable(c.g, c.me, x) && attracted(x, c.me) && !partnerOf(c.g, x)); return q ? { who: q.id } : null; },
    title: (c, e) => `${who(c, e).first} has been finding reasons to talk to you`,
    text: (c, e) => { const q = who(c, e); return `${fullName(q)}, ${ageOf(c.g, q)}, laughed too long at something you said that was not very funny. ${q.traits.ambition > 62 ? `${He(q)} has plans, and talks about them well.` : q.traits.kindness > 62 ? `${He(q)} notices when people are left out.` : `${He(q)} is easy to be quiet with.`}`; },
    choices: (c, e) => { const p = odds(0.72, c.me.apt.charm, 0.5); return [
      { id: 'ask', label: `Ask ${him(who(c, e))} out`, hint: pct(p), run: (c, e) => { const q = who(c, e); if (roll(c, p)) { startDating(c.g, c.me, q); bond(c, q.id, 15); mind(c.me, 8); return `You walked the long way home, twice.`; } mind(c.me, -5); bond(c, q.id, -4); return `${He(q)} was kind about it, which was worse.`; } },
      { id: 'friend', label: 'Keep it friendly', run: (c, e) => { bond(c, num(e, 'who'), 7); return 'You have a good friend, and one small unanswered question.'; } },
    ]; },
  },
  {
    id: 'proposal', mood: 'people', rest: 60,
    rate: (c) => { const q = partnerOf(c.g, c.me); if (!q || c.me.spouse !== null || c.age < 20 || ageOf(c.g, q) < 20) return 0; const r = relationOf(c.g, c.me.id, q.id)!; return r.romance > 58 && r.warmth > 45 ? 0.8 : 0; },
    make: (c) => ({ who: partnerOf(c.g, c.me)!.id }),
    title: (c, e) => `${who(c, e).first} asks you to marry ${him(who(c, e))}`,
    text: () => 'No restaurant, no violin. Just the washing-up, and then the question.',
    choices: (c, e) => [
      { id: 'yes', label: 'Say yes', run: (c, e) => { const cost = Math.min(funds(c.g, c.me) * 0.25, 4000 * c.g.economy.cpi); if (cost > 0) charge(c.g, c.me, cost, 'Wedding'); wed(c.g, c.me, who(c, e)); return `You were married within the month. The wedding cost ${money(c.g, cost)}.`; } },
      { id: 'later', label: 'Ask for more time', run: (c, e) => { bond(c, num(e, 'who'), -6); return `${He(who(c, e))} said of course, and washed the same plate for a while.`; } },
      { id: 'no', label: 'Say no', run: (c, e) => { bond(c, num(e, 'who'), -34); mind(c.me, -6); return `There was not much to say afterwards. ${who(c, e).first} left a key on the table.`; } },
    ],
  },
  {
    id: 'baby', mood: 'people', rest: 70,
    rate: (c) => { const s = spouse(c); if (!s || s.sex === c.me.sex || c.me.pregnant || s.pregnant) return 0; const m = c.me.sex === 'f' ? c.me : s; return ageOf(c.g, m) >= 20 ? fertility(ageOf(c.g, m)) * (kidsAtHome(c).length > 2 ? 0.15 : 0.6) : 0; },
    make: (c) => ({ who: spouse(c)!.id }),
    title: (c, e) => `${who(c, e).first} wants to talk about children`,
    text: (c, e) => `${kidsAtHome(c).length ? 'Another one' : 'A child'}. ${He(who(c, e))} has clearly been thinking about it for some time. A child adds roughly ${money(c.g, 45 * c.g.economy.cpi)} a week to the bills before school fees, and takes hours that have to come from somewhere.`,
    choices: () => [
      { id: 'yes', label: 'Try for a child', run: (c, e) => { const s = who(c, e); const m = c.me.sex === 'f' ? c.me : s; bond(c, s.id, 8); if (roll(c, fertility(ageOf(c.g, m)) * 0.85)) { m.pregnant = { due: c.g.week + 39, other: (m === s ? c.me : s).id }; return 'Two lines on a plastic stick. You both read the leaflet to be sure.'; } return 'It has not happened yet. You will both keep hoping.'; } },
      { id: 'wait', label: 'Not until there is more money', run: (c, e) => { bond(c, num(e, 'who'), -4); return 'It was a sensible conversation, and nobody enjoyed it.'; } },
      { id: 'never', label: 'Say you do not want children', run: (c, e) => { const s = who(c, e); bond(c, s.id, s.goal === 'family' ? -26 : -9); return s.goal === 'family' ? `${s.first} went for a walk that lasted four hours.` : `${s.first} nodded slowly. It is possible ${he(s)} was relieved.`; } },
    ],
  },
  {
    id: 'marriage_strain', mood: 'trouble', rest: 30,
    rate: (c) => { const s = spouse(c); return s && (relationOf(c.g, c.me.id, s.id)?.warmth ?? 50) < 22 ? 3 : 0; },
    make: (c) => ({ who: spouse(c)!.id }),
    title: (c, e) => `${who(c, e).first} is sleeping in the other room`,
    text: (c, e) => `You have become two people who share a fridge. ${He(who(c, e))} says you are never here, and when you are here, you are not here.`,
    choices: (c) => [
      { id: 'counsel', label: 'See a counsellor together', blocked: funds(c.g, c.me) < 480 * c.g.economy.cpi ? 'You cannot afford it' : null, hint: `${money(c.g, 480 * c.g.economy.cpi)}. ${pct(0.72)}`, run: (c, e) => { charge(c.g, c.me, 480 * c.g.economy.cpi, 'Counselling'); if (roll(c, 0.72)) { bond(c, num(e, 'who'), 28); return 'It was uncomfortable, and then it was useful.'; } bond(c, num(e, 'who'), -4); return 'You learned to argue in a calmer voice.'; } },
      { id: 'time', label: 'Clear your week and be at home', hint: 'Moves up to 8 hours into family time', run: (c, e) => { const h = c.pl.plan.hours; for (const k of ['business', 'sidework', 'leisure', 'friends'] as const) { const t = Math.min(h[k], 8 - Math.max(0, h.family - 8)); if (t > 0) { h[k] -= t; h.family += t; } if (h.family >= 16) break; } bond(c, num(e, 'who'), 15); return 'You cooked. It was not good. That was not the point.'; } },
      { id: 'divorce', label: 'Admit that it is over', run: (c, e) => { divorce(c.g, c.me, who(c, e)); return 'There were forms. There were a surprising number of forms.'; } },
      { id: 'ignore', label: 'Wait for it to pass', run: (c, e) => { bond(c, num(e, 'who'), -9); return 'It did not pass.'; } },
    ],
  },
  {
    id: 'loanask', mood: 'people', rest: 40,
    rate: (c) => (c.age >= 18 && funds(c.g, c.me) > 1500 * c.g.economy.cpi ? 0.55 : 0),
    make: (c) => { const q = someone(c, (x, w) => w > 12 && x.player === null && ageOf(c.g, x) >= 18 && x.household !== c.me.household && homeOf(c.g, x).fund < 9000 * c.g.economy.cpi); return q ? { who: q.id, amount: nice(Math.min(funds(c.g, c.me) * 0.25, 5000 * c.g.economy.cpi)) } : null; },
    title: (c, e) => `${who(c, e).first} asks for a loan`,
    text: (c, e) => `${fullName(who(c, e))}, your ${kin(c, who(c, e))}, needs ${money(c.g, num(e, 'amount'))}${homeOf(c.g, who(c, e)).arrears > 0 ? ' to stop an eviction' : ' to get through a bad patch'}. ${He(who(c, e))} did not enjoy asking.`,
    choices: (c, e) => [
      { id: 'lend', label: 'Lend it, repaid weekly over a year', hint: who(c, e).traits.honesty > 55 ? `${He(who(c, e))} keeps ${his(who(c, e))} word, as far as you know` : `You have seen ${him(who(c, e))} forget debts before`, run: (c, e) => { const q = who(c, e); const v = num(e, 'amount'); charge(c.g, c.me, v, 'Lent to someone'); homeOf(c.g, q).fund += v; bond(c, q.id, 8); const l = openLoan(c.g, q, 'family', v, 52, { lender: c.me.id }); if (roll(c, clamp((62 - q.traits.honesty) / 110, 0, 0.5))) l.missed = 13; return 'You shook hands on it, which felt odd.'; } },
      { id: 'gift', label: 'Give half and expect nothing back', run: (c, e) => { const v = num(e, 'amount') / 2; charge(c.g, c.me, v, 'Given to family'); homeOf(c.g, who(c, e)).fund += v; bond(c, num(e, 'who'), 17); mind(c.me, 3); return `${who(c, e).first} was quiet for a moment and then very loud about how grateful ${he(who(c, e))} was.`; } },
      { id: 'no', label: 'Say no', run: (c, e) => { bond(c, num(e, 'who'), -11); return `${who(c, e).first} said ${he(who(c, e))} understood.`; } },
    ],
  },
  {
    id: 'parentcare', mood: 'trouble', rest: 70,
    rate: (c) => (c.age >= 25 && c.me.parents.some((i) => c.g.people[i].alive && ageOf(c.g, c.g.people[i]) >= 68 && c.g.people[i].health.body < 66 && c.g.people[i].household !== c.me.household) ? 1.2 : 0),
    make: (c) => ({ who: c.me.parents.find((i) => c.g.people[i].alive && ageOf(c.g, c.g.people[i]) >= 68 && c.g.people[i].health.body < 66 && c.g.people[i].household !== c.me.household)! }),
    title: (c, e) => `Your ${kin(c, who(c, e))} cannot manage alone any more`,
    text: (c, e) => `${who(c, e).first} is ${ageOf(c.g, who(c, e))}. The neighbour found the stove on again. ${He(who(c, e))} insists that everything is fine.`,
    choices: (c) => [
      { id: 'home', label: 'Go round every week yourself', hint: 'Takes 6 hours a week from your plan', run: (c, e) => { c.pl.plan.hours.chores += 6; const q = who(c, e); q.health.body = clamp(q.health.body + 9); bond(c, q.id, 20); stress(c.me, 7); skill(c.me, 'care', 3); return 'You learned how your parent takes tea now, which is differently.'; } },
      { id: 'pay', label: `Pay for a carer (${money(c.g, 2600 * c.g.economy.cpi)})`, blocked: funds(c.g, c.me) < 2600 * c.g.economy.cpi ? 'You cannot afford it' : null, run: (c, e) => { charge(c.g, c.me, 2600 * c.g.economy.cpi, 'Care for a parent'); who(c, e).health.body = clamp(who(c, e).health.body + 11); bond(c, num(e, 'who'), 8); return 'The carer is called Odile, and is now spoken of more highly than you are.'; } },
      { id: 'leave', label: 'Take their word that they are fine', run: (c, e) => { const q = who(c, e); q.health.body = clamp(q.health.body - 9); bond(c, q.id, -7); stress(c.me, 6); return 'You check your phone more than you used to.'; } },
    ],
  },
  {
    id: 'reconcile', mood: 'people', rest: 50,
    rate: (c) => (c.me.rels.some((i) => { const r = c.g.relations[i]; return r.bond === 'kin' && r.warmth < -5 && c.g.people[otherIn(r, c.me.id)].alive; }) ? 1 : 0),
    make: (c) => { const q = someone(c, (_x, w, b) => b === 'kin' && w < -5); return q ? { who: q.id } : null; },
    title: (c, e) => `A message from ${who(c, e).first}`,
    text: (c, e) => `You and your ${kin(c, who(c, e))} have been avoiding each other. The message says only: “Are you well?”`,
    choices: (c) => { const p = odds(0.62, (c.me.traits.kindness + c.me.apt.charm) / 2, 0.6); return [
      { id: 'meet', label: 'Suggest meeting', hint: pct(p), run: (c, e) => { if (roll(c, p)) { bond(c, num(e, 'who'), 34); mind(c.me, 7); return 'You talked about the weather for twenty minutes and then about the actual thing for two hours.'; } bond(c, num(e, 'who'), -6); mind(c.me, -5); return 'It lasted eleven minutes. Neither of you finished your drink.'; } },
      { id: 'short', label: 'Reply politely', run: (c, e) => { bond(c, num(e, 'who'), 8); return '“Fine, thank you. You?” It is a start.'; } },
      { id: 'none', label: 'Do not reply', run: (c, e) => { bond(c, num(e, 'who'), -9); mind(c.me, -2); return 'You left it there, with its little blue tick.'; } },
    ]; },
  },
  {
    id: 'childschool', mood: 'trouble', rest: 40,
    rate: (c) => (kidsAtHome(c).some((k) => k.edu.now && k.edu.lastScore > 0 && k.edu.lastScore < 56) ? 1.2 : 0),
    make: (c) => ({ who: kidsAtHome(c).find((k) => k.edu.now && k.edu.lastScore > 0 && k.edu.lastScore < 56)!.id }),
    title: (c, e) => `${who(c, e).first}’s teacher wants to see you`,
    text: (c, e) => `${who(c, e).first} scored ${who(c, e).edu.lastScore} last year and is drifting. The teacher asks, carefully, how things are at home.`,
    choices: (c) => [
      { id: 'evenings', label: 'Sit down with them every evening', run: (c, e) => { const k = who(c, e); if (k.edu.now) k.edu.now.knowledge = clamp(k.edu.now.knowledge + 13); bond(c, k.id, 11); stress(c.me, 5); return `You are relearning fractions. ${k.first} finds this very funny.`; } },
      { id: 'tutor', label: `Hire a tutor (${money(c.g, 700 * c.g.economy.cpi)})`, blocked: funds(c.g, c.me) < 700 * c.g.economy.cpi ? 'You cannot afford it' : null, run: (c, e) => { charge(c.g, c.me, 700 * c.g.economy.cpi, 'Tutoring'); const k = who(c, e); if (k.edu.now) k.edu.now.knowledge = clamp(k.edu.now.knowledge + 18); return 'Marks are up. The tutor’s car is nicer than yours.'; } },
      { id: 'strict', label: 'Take away the phone', run: (c, e) => { const k = who(c, e); if (k.edu.now) k.edu.now.knowledge = clamp(k.edu.now.knowledge + 6); bond(c, k.id, -12); return 'A cold and studious silence fell over the house.'; } },
    ],
  },
  {
    id: 'childill', mood: 'trouble', rest: 8,
    rate: (c) => (runsHome(c.g, c.me) && kidsAtHome(c).some((k) => ageOf(c.g, k) < 18 && k.health.conditions.some((x) => !x.treatment && CONDITION[x.def].growth > 0)) ? 40 : 0),
    make: (c) => { const k = kidsAtHome(c).find((q) => ageOf(c.g, q) < 18 && q.health.conditions.some((x) => !x.treatment && CONDITION[x.def].growth > 0))!; return { who: k.id, cond: k.health.conditions.find((x) => !x.treatment && CONDITION[x.def].growth > 0)!.def }; },
    title: (c, e) => `${who(c, e).first} is ill`,
    text: (c, e) => `Your ${kin(c, who(c, e))} has ${CONDITION[String(e.data.cond)].symptom}. The doctor calls it ${CONDITION[String(e.data.cond)].name.toLowerCase()}.`,
    choices: (c, e) => { const k = who(c, e); const d = CONDITION[String(e.data.cond)]; return [
      ...d.treatments.slice(0, 2).map((t) => ({ id: t.id, label: `${t.name} (${money(c.g, treatmentCost(c.g, k, t, false))}${t.kind === 'managed' ? ' a week' : ''})`, hint: pct(t.success), run: (c: Ctx) => { const x = k.health.conditions.find((y) => y.def === d.id); if (x) beginTreatment(c.g, k, x, t, c.me, false); bond(c, k.id, 5); stress(c.me, 6); return k.alive ? `${k.first} is being looked after.` : `${k.first} did not survive the operation.`; } })),
      { id: 'wait', label: 'Wait and see', hint: 'It may get worse', run: (c: Ctx) => { bond(c, k.id, -4); stress(c.me, 9); return 'You sat up most of the night listening to the breathing.'; } },
    ]; },
  },
  {
    id: 'reunion', mood: 'people', rest: 80,
    rate: (c) => (c.age > 12 ? 0.45 : 0),
    make: (c) => { const q = closest(c, (x) => x.alive && !x.missing && x.household !== c.me.household && kinship(c.g, c.me, x) !== null); return q ? { who: q.id } : null; },
    title: () => 'The whole family in one room',
    text: (c, e) => `${who(c, e).first}, your ${kin(c, who(c, e))}, is hosting. There will be food, comparison, and at least one argument about the past.`,
    choices: (c) => [
      { id: 'go', label: 'Go, and bring something', hint: money(c.g, 40 * c.g.economy.cpi), run: (c) => { charge(c.g, c.me, Math.min(Math.max(0, funds(c.g, c.me)), 40 * c.g.economy.cpi), 'Gifts'); for (const i of c.me.rels) { const r = c.g.relations[i]; if (r.bond === 'kin') bond(c, otherIn(r, c.me.id), 5); } mind(c.me, 4); return 'You left with leftovers and three pieces of unasked-for advice.'; } },
      { id: 'skip', label: 'Send your apologies', run: (c, e) => { bond(c, num(e, 'who'), -7); return 'Your absence was, you hear, discussed.'; } },
    ],
  },
  {
    id: 'legacy', mood: 'people', rest: 400,
    rate: (c) => (c.age >= 66 ? 0.5 : 0),
    title: () => 'A box of photographs',
    text: () => 'Half of these faces you cannot name. The other half you could talk about until morning.',
    choices: () => [
      { id: 'share', label: 'Call the family together and tell them', run: (c) => { for (const i of c.me.rels) { const r = c.g.relations[i]; if (r.bond === 'kin') bond(c, otherIn(r, c.me.id), 9); } mind(c.me, 8); return 'Somebody recorded it. They will be glad of that one day.'; } },
      { id: 'alone', label: 'Go through them alone', run: (c) => { mind(c.me, 3); return 'You wrote names on the backs, where you could.'; } },
    ],
  },
  {
    id: 'pet', mood: 'people', rest: 300,
    rate: (c) => (runsHome(c.g, c.me) && familyOf(c.g, homeOf(c.g, c.me)).length > 1 ? 0.25 : 0),
    title: () => 'A dog has followed someone home',
    text: () => 'No collar. Excellent manners. Everyone is looking at you.',
    choices: (c) => [
      { id: 'keep', label: 'Keep it', hint: `About ${money(c.g, 600 * c.g.economy.cpi)} in the first year`, run: (c) => { charge(c.g, c.me, 600 * c.g.economy.cpi, 'The dog'); c.me.health.fitness = clamp(c.me.health.fitness + 4); mind(c.me, 7); for (const q of familyOf(c.g, homeOf(c.g, c.me))) if (q.id !== c.me.id) { mind(q, 5); bond(c, q.id, 4); } return 'It sleeps on the one chair it is not allowed on.'; } },
      { id: 'shelter', label: 'Take it to a shelter', run: () => 'It looked back once. You have decided not to think about that.' },
    ],
  },
  {
    id: 'openup', mood: 'people', rest: 35,
    rate: (c) => (c.age >= 13 ? 0.6 : 0),
    make: (c) => { const q = someone(c, (x, w) => w > 30 && x.health.mind < 50 && ageOf(c.g, x) >= 13); return q ? { who: q.id } : null; },
    title: (c, e) => `${who(c, e).first} is not doing well`,
    text: (c, e) => `${He(who(c, e))} says ${he(who(c, e))} is tired, in the way people say it when they mean something else.`,
    choices: () => [
      { id: 'sit', label: 'Drop everything and go over', run: (c, e) => { mind(who(c, e), 14); bond(c, num(e, 'who'), 16); stress(c.me, 4); skill(c.me, 'care', 1); return 'You did not fix anything. You stayed until it was light.'; } },
      { id: 'text', label: 'Send a kind message', run: (c, e) => { mind(who(c, e), 3); bond(c, num(e, 'who'), 3); return `${who(c, e).first} sent back a heart, and nothing else.`; } },
    ],
  },
];
