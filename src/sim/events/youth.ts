import { ageOf, homeOf, money, siblingsOf } from '../core/query';
import { clamp } from '../core/util';
import { weekOfYear, inTerm } from '../core/time';
import { charge, earn, funds } from '../systems/finance';
import { expel } from '../systems/education';
import { hire } from '../systems/employment';
import { PART_TIME, marketWage } from '../systems/staffing';
import { ensureRelation } from '../world/people';
import { ROLE } from '../data/roles';
import { adultsAtHome, bond, He, he, him, his, kin, mind, num, odds, pct, roll, skill, someone, stress, who, type Ctx, type EventDef } from './kit';

const atSchool = (c: Ctx): boolean => c.me.edu.now !== null && c.me.edu.now.stage !== 'university' && inTerm(c.g.week);

export const YOUTH: EventDef[] = [
  {
    id: 'bully', mood: 'trouble', rest: 60,
    rate: (c) => (atSchool(c) && c.age < 18 ? 0.45 * (1.4 - c.me.apt.charm / 100) : 0),
    make: (c) => {
      const q = someone(c, (x, _w, b) => Math.abs(ageOf(c.g, x) - c.age) < 4 && b !== 'kin') ?? null;
      return q ? { who: q.id } : null;
    },
    title: () => 'Someone has decided you are the target',
    text: (c, e) => `${who(c, e).first} has spent a week taking your things and doing impressions of you at lunch. People have started to laugh along.`,
    choices: (c) => {
      const stand = odds(0.45, (c.me.traits.nerve + c.me.apt.body) / 2, 0.8);
      const talk = odds(0.4, c.me.apt.charm, 0.9);
      return [
        { id: 'stand', label: 'Stand up to them in front of everyone', hint: pct(stand), run: (c, e) => {
          if (roll(c, stand)) { mind(c.me, 7); bond(c, num(e, 'who'), -12); c.me.traits.nerve = clamp(c.me.traits.nerve + 3); return 'Your voice shook, but you said it. It stopped that day.'; }
          mind(c.me, -7); stress(c.me, 10); c.me.health.body = clamp(c.me.health.body - 5); return 'It turned into a fight and you lost it. The laughing got worse for a while.';
        } },
        { id: 'talk', label: 'Find out what is going on with them', hint: pct(talk), run: (c, e) => {
          if (roll(c, talk)) { bond(c, num(e, 'who'), 26); mind(c.me, 4); return `Things are bad at home for ${who(c, e).first}. You are not exactly friends, but something changed.`; }
          mind(c.me, -5); return 'That gave them new material.';
        } },
        { id: 'tell', label: 'Tell a teacher', hint: 'Safe, and not free', run: (c, e) => { bond(c, num(e, 'who'), -10); mind(c.me, 1); if (c.me.edu.now) c.me.edu.now.behaviour = clamp(c.me.edu.now.behaviour + 4); return 'It was dealt with quietly. A few people call you a snitch.'; } },
        { id: 'ignore', label: 'Say nothing and avoid them', run: (c) => { mind(c.me, -6); stress(c.me, 8); return 'You learned the long way round every corridor.'; } },
      ];
    },
  },
  {
    id: 'cheat', needs: 'school', mood: 'trouble', rest: 40,
    rate: (c) => (c.me.edu.now && c.me.edu.now.stage !== 'primary' && weekOfYear(c.g.week) >= 38 && weekOfYear(c.g.week) <= 42 ? 5 : 0),
    title: () => 'A copy of the exam paper',
    text: (c) => `Someone in your year is selling photographs of this year’s paper for ${money(c.g, 25 * c.g.economy.cpi)}. On what you know today you would expect about ${Math.round(c.me.edu.now!.knowledge + 2)} marks.`,
    choices: (c) => [
      { id: 'buy', label: 'Buy it', hint: 'Around one in four gets caught', blocked: funds(c.g, c.me) < 25 * c.g.economy.cpi ? 'You cannot afford it' : null, run: (c) => {
        charge(c.g, c.me, 25 * c.g.economy.cpi, 'Other');
        c.me.traits.honesty = clamp(c.me.traits.honesty - 5);
        if (roll(c, 0.27)) { c.me.edu.now!.knowledge = Math.min(c.me.edu.now!.knowledge, 20); c.me.edu.now!.behaviour = clamp(c.me.edu.now!.behaviour - 35); mind(c.me, -10); for (const q of adultsAtHome(c)) bond(c, q.id, -9); return 'The numbers on the photographs were traced. Your paper will be marked near zero, and your family knows.'; }
        c.me.edu.now!.knowledge = clamp(c.me.edu.now!.knowledge + 17); stress(c.me, 6); return 'It was real. You know what is coming, and you know how you know.';
      } },
      { id: 'cram', label: 'Say no and study through the week', run: (c) => { c.me.edu.now!.knowledge = clamp(c.me.edu.now!.knowledge + 3); stress(c.me, 5); return 'Five long evenings. Some of it stuck.'; } },
      { id: 'report', label: 'Report the seller', run: (c) => { c.me.edu.now!.behaviour = clamp(c.me.edu.now!.behaviour + 10); mind(c.me, -2); c.me.traits.honesty = clamp(c.me.traits.honesty + 3); return 'The school changed the paper. Nobody knows it was you, though a few people wonder.'; } },
    ],
  },
  {
    id: 'party', mood: 'people', rest: 26,
    rate: (c) => (c.age >= 14 && c.age < 25 && c.me.edu.now ? 0.9 : 0),
    make: (c) => { const q = someone(c, (x, w, b) => b !== 'kin' && w > 5 && Math.abs(ageOf(c.g, x) - c.age) < 5); return q ? { who: q.id } : null; },
    title: (c, e) => `${who(c, e).first} is having people over`,
    text: (c, e) => `Everyone is going. It is the night before a test, and it is not the kind of evening that ends early.`,
    choices: () => [
      { id: 'go', label: 'Go, and stay late', run: (c, e) => { bond(c, num(e, 'who'), 12); mind(c.me, 6); stress(c.me, -8); if (c.me.edu.now) c.me.edu.now.knowledge = clamp(c.me.edu.now.knowledge - 3); if (roll(c, 0.08)) { c.me.health.body = clamp(c.me.health.body - 10); return 'A very good night until somebody drove home who should not have. You walked away with bruises.'; } return 'You laughed until your face hurt. The test was a blur.'; } },
      { id: 'brief', label: 'Show your face and leave by ten', run: (c, e) => { bond(c, num(e, 'who'), 5); mind(c.me, 2); return 'You left just as it got good, but you were there.'; } },
      { id: 'no', label: 'Stay in and revise', run: (c, e) => { bond(c, num(e, 'who'), -3); if (c.me.edu.now) c.me.edu.now.knowledge = clamp(c.me.edu.now.knowledge + 2); return 'You watched it happen on your phone between chapters.'; } },
    ],
  },
  {
    id: 'homemoney', mood: 'trouble', rest: 50,
    rate: (c) => (c.age >= 12 && c.age < 20 && homeOf(c.g, c.me).arrears > 1 && adultsAtHome(c).length ? 3 : 0),
    make: (c) => ({ who: adultsAtHome(c)[0].id }),
    title: () => 'A conversation you were not meant to hear',
    text: (c, e) => `Through the kitchen wall you hear ${who(c, e).first}, your ${kin(c, who(c, e))}, on the phone about the bills. ${He(who(c, e))} is asking for more time.`,
    choices: (c) => [
      { id: 'give', label: `Hand over what you have (${money(c.g, funds(c.g, c.me))})`, blocked: funds(c.g, c.me) < 5 ? 'You have nothing to give' : null, run: (c, e) => { const v = funds(c.g, c.me); charge(c.g, c.me, v, 'Given to family'); homeOf(c.g, c.me).fund += v; homeOf(c.g, c.me).arrears = Math.max(0, homeOf(c.g, c.me).arrears - 1); bond(c, num(e, 'who'), 14); return `${He(who(c, e))} did not want to take it, and then took it.`; } },
      { id: 'work', label: 'Offer to pick up odd jobs', hint: 'Adds 8 hours of paid work to your week', run: (c, e) => { c.pl.plan.hours.sidework += 8; bond(c, num(e, 'who'), 9); stress(c.me, 6); return 'You start on Saturday. It is not much, but it is regular.'; } },
      { id: 'quiet', label: 'Pretend you heard nothing', run: (c) => { stress(c.me, 7); return 'You turned the pillow over and lay there.'; } },
    ],
  },
  {
    id: 'mentor', needs: 'school', mood: 'chance', rest: 150,
    rate: (c) => (atSchool(c) && c.me.edu.lastScore >= 74 ? 0.7 : 0),
    title: () => 'A teacher has put your name forward',
    text: (c) => `There is a national competition for ${c.me.skills.numeracy > c.me.skills.language ? 'young mathematicians' : 'young writers'}. It means six weeks of extra work. Winners’ names are remembered by admissions offices.`,
    choices: (c) => { const p = odds(0.3, (c.me.apt.mind + c.me.traits.discipline) / 2, 1.1); return [
      { id: 'enter', label: 'Enter', hint: pct(p), run: (c) => { stress(c.me, 10); skill(c.me, c.me.skills.numeracy > c.me.skills.language ? 'numeracy' : 'language', 4); if (roll(c, p)) { c.me.edu.lastScore = clamp(c.me.edu.lastScore + 5); c.me.edu.leavingScore = clamp(c.me.edu.leavingScore + 4); const prize = 400 * c.g.economy.cpi; earn(c.g, c.me, prize, 'Prize money', false); mind(c.me, 9); return `You won your round, ${money(c.g, prize)} and a certificate your family framed at once.`; } mind(c.me, -2); return 'You did not place. The judge’s notes were kind and useful.'; } },
      { id: 'decline', label: 'Thank them and say no', run: () => 'You kept your evenings.' },
    ]; },
  },
  {
    id: 'truant', needs: 'school', mood: 'trouble', rest: 30,
    rate: (c) => (c.age < 16 && c.me.edu.now && inTerm(c.g.week) && c.pl.plan.attendance < 65 ? 6 : 0),
    title: () => 'The school has written home',
    text: (c) => `You have been in class ${c.pl.plan.attendance}% of the time. Under 16, that is a matter for the council, and your family has to answer for it.`,
    choices: () => [
      { id: 'return', label: 'Go back properly', hint: 'Sets attendance to 95%', run: (c) => { c.pl.plan.attendance = 95; for (const q of adultsAtHome(c)) bond(c, q.id, -3); return 'Your first morning back felt longer than the whole month.'; } },
      { id: 'argue', label: 'Argue that school is pointless', run: (c) => { for (const q of adultsAtHome(c)) { bond(c, q.id, -10); stress(q, 8); } const fine = 120 * c.g.economy.cpi; homeOf(c.g, c.me).fund -= fine; return `The council fined your family ${money(c.g, fine)}. Nobody is speaking at dinner.`; } },
    ],
  },
  {
    id: 'saturday', mood: 'chance', rest: 40,
    rate: (c) => (c.age >= 16 && c.age < 22 && !c.me.job && c.me.edu.now ? 1.3 : 0),
    make: (c) => { const v = c.g.vacancies.filter((x) => { const r = ROLE[x.role]; const b = c.g.businesses[x.business]; return r.rung === 0 && r.edu <= 1 && !b.state && b.settlement === c.g.districts[c.g.properties[homeOf(c.g, c.me).property ?? 0].district].settlement; })[0]; return v ? { firm: v.business, role: v.role } : null; },
    title: (c, e) => `${c.g.businesses[num(e, 'firm')].name} needs weekend help`,
    text: (c, e) => `Fourteen hours a week as ${ROLE[String(e.data.role)].title.toLowerCase()}, for ${money(c.g, marketWage(c.g, ROLE[String(e.data.role)]) * 0.36)} a week.`,
    choices: () => [
      { id: 'take', label: 'Take it', hint: 'Money and experience, less time to study', run: (c, e) => { const r = ROLE[String(e.data.role)]; hire(c.g, c.me, c.g.businesses[num(e, 'firm')], r, Math.round(marketWage(c.g, r) * 0.36), PART_TIME); return 'You have a name badge. It is spelled almost right.'; } },
      { id: 'pass', label: 'Not now', run: () => 'You kept your weekends.' },
    ],
  },
  {
    id: 'dare', mood: 'trouble', rest: 90,
    rate: (c) => (c.age >= 13 && c.age < 19 ? 0.35 * (0.5 + c.me.traits.nerve / 100) : 0),
    make: (c) => { const q = someone(c, (x, w, b) => b !== 'kin' && w > 10 && Math.abs(ageOf(c.g, x) - c.age) < 4); return q ? { who: q.id } : null; },
    title: () => 'Something off a shelf',
    text: (c, e) => `${who(c, e).first} has a coat with deep pockets and wants you to distract the shopkeeper. Everyone does it, ${he(who(c, e))} says.`,
    choices: (c) => [
      { id: 'do', label: 'Go along with it', run: (c, e) => { bond(c, num(e, 'who'), 8); c.me.traits.honesty = clamp(c.me.traits.honesty - 4); if (roll(c, 0.35)) { c.me.record = Math.min(3, c.me.record + (c.age >= 16 ? 1 : 0)); for (const q of adultsAtHome(c)) bond(c, q.id, -12); mind(c.me, -8); return c.age >= 16 ? 'The door was locked before you reached it. You have a police caution, and it will show up when employers check.' : 'You were caught. You were young enough for a warning and a very long drive home.'; } return 'It worked. Your heart did not slow down for an hour.'; } },
      { id: 'refuse', label: 'Tell them no and leave', run: (c, e) => { bond(c, num(e, 'who'), -7); c.me.traits.honesty = clamp(c.me.traits.honesty + 2); return `${who(c, e).first} called you boring. ${He(who(c, e))} was caught the following week.`; } },
      { id: 'stop', label: 'Talk them out of it', hint: pct(odds(0.45, c.me.apt.charm, 0.9)), run: (c, e) => { if (roll(c, odds(0.45, c.me.apt.charm, 0.9))) { bond(c, num(e, 'who'), 6); return `You bought ${him(who(c, e))} the thing instead. It cost less than either of you expected.`; } bond(c, num(e, 'who'), -5); return `${He(who(c, e))} did it alone, and has not called you since.`; } },
    ],
  },
  {
    id: 'sibling', mood: 'people', rest: 45,
    rate: (c) => (siblingsOf(c.g, c.me).some((i) => c.g.people[i].alive && c.g.people[i].household === c.me.household) ? 0.55 : 0),
    make: (c) => { const s = siblingsOf(c.g, c.me).map((i) => c.g.people[i]).filter((q) => q.alive && q.household === c.me.household && ageOf(c.g, q) > 5); return s.length ? { who: s[0].id } : null; },
    title: (c, e) => `${who(c, e).first} wants your help`,
    text: (c, e) => { const s = who(c, e); return ageOf(c.g, s) < c.age ? `Your ${kin(c, s)} is falling behind at school and too proud to tell anyone but you.` : `Your ${kin(c, s)} has done something stupid with ${his(s)} money and wants you to cover for ${him(s)}.`; },
    choices: () => [
      { id: 'help', label: 'Give up some evenings to help', run: (c, e) => { const s = who(c, e); bond(c, s.id, 13); if (s.edu.now) s.edu.now.knowledge = clamp(s.edu.now.knowledge + 8); if (c.me.edu.now) c.me.edu.now.knowledge = clamp(c.me.edu.now.knowledge - 1.5); skill(c.me, 'care', 1.5); return `It took three evenings. ${s.first} will not say thank you, but left the last biscuit for you.`; } },
      { id: 'adult', label: 'Tell an adult', run: (c, e) => { bond(c, num(e, 'who'), -9); return 'It got sorted out properly, and you are not forgiven.'; } },
      { id: 'busy', label: 'Say you are too busy', run: (c, e) => { bond(c, num(e, 'who'), -6); return 'The door closed a little harder than it needed to.'; } },
    ],
  },
  {
    id: 'dropout', needs: 'school', mood: 'trouble', rest: 60,
    rate: (c) => (c.age >= 16 && c.me.edu.now?.stage === 'secondary' && (c.me.edu.repeats > 0 || c.me.health.stress > 68) ? 2 : 0),
    title: () => 'Is this worth finishing?',
    text: () => 'You are sixteen or over. Nobody can make you go. There is a queue of people who would be glad of your seat, and a queue of jobs that would not ask for a certificate.',
    choices: () => [
      { id: 'stay', label: 'Stay and finish', run: (c) => { mind(c.me, 2); stress(c.me, 3); return 'You went in on Monday. That was the whole decision.'; } },
      { id: 'leave', label: 'Leave school', hint: 'Most careers will be closed until you go back', run: (c) => { expel(c.g, c.me, 'You left school without finishing.', 'has dropped out of school.'); for (const q of adultsAtHome(c)) bond(c, q.id, -14); stress(c.me, -12); return 'It was a Tuesday. The street was very quiet at eleven in the morning.'; } },
    ],
  },
  {
    id: 'busker', mood: 'chance', rest: 120,
    rate: (c) => (c.age >= 13 && c.age < 28 && c.me.skills.creative > 22 ? 0.3 : 0),
    title: () => 'An open stage',
    text: () => 'There is a slot on Friday for anyone with something to perform. The room is small. The person who books the bigger room will be in it.',
    choices: (c) => { const p = odds(0.35, c.me.skills.creative + 20, 0.9); return [
      { id: 'play', label: 'Take the slot', hint: pct(p), run: (c) => { skill(c.me, 'creative', 3); if (roll(c, p)) { mind(c.me, 9); earn(c.g, c.me, 90 * c.g.economy.cpi, 'Performing'); return 'They asked for one more. You did not have one more, so you did the first one again.'; } mind(c.me, -3); return 'It was mostly silence. One person clapped and meant it.'; } },
      { id: 'watch', label: 'Go and watch', run: (c) => { mind(c.me, 3); return 'You left with ideas.'; } },
      { id: 'home', label: 'Stay at home', run: () => 'You wondered about it for a week.' },
    ]; },
  },
  {
    id: 'newfriend', mood: 'people', rest: 40,
    rate: (c) => (atSchool(c) ? 0.6 : 0),
    make: (c) => { const e = c.me.edu.now!; const list = c.g.people.filter((q) => q.alive && q.player === null && q.id !== c.me.id && q.edu.now?.school === e.school && Math.abs(ageOf(c.g, q) - c.age) < 2 && q.household !== c.me.household && !q.rels.some((i) => c.me.rels.includes(i))); return list.length ? { who: list[Math.floor(list.length / 2)].id } : null; },
    title: () => 'The empty seat next to you',
    text: (c, e) => `${who(c, e).first} ${who(c, e).last} sits alone at lunch and is good at ${who(c, e).skills.technical > who(c, e).skills.creative ? 'fixing things' : 'drawing'}. Today the only free seat is next to you.`,
    choices: () => [
      { id: 'talk', label: 'Start a conversation', run: (c, e) => { const r = ensureRelation(c.g, c.me.id, num(e, 'who'), 'classmate', 20); r.warmth = clamp(r.warmth + 12, -100, 100); r.last = c.g.week; mind(c.me, 3); return `It turns out ${who(c, e).first} is funny.`; } },
      { id: 'nod', label: 'Nod and eat', run: (c, e) => { ensureRelation(c.g, c.me.id, num(e, 'who'), 'classmate', 6); return 'You both ate very quietly.'; } },
    ],
  },
];
