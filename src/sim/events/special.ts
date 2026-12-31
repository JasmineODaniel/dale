import { money, RETIRE_AGE } from '../core/query';
import { clamp, nice } from '../core/util';
import { gauss } from '../core/rng';
import { charge, funds } from '../systems/finance';
import { appeal, article, hire, leaveJob } from '../systems/employment';
import { settleRansom } from '../systems/crime';
import { beginTreatment, treatmentCost, treatmentOdds } from '../systems/health';
import { FULL_TIME, PART_TIME } from '../systems/staffing';
import { CONDITION } from '../data/conditions';
import { ROLE } from '../data/roles';
import { mind, num, odds, pct, roll, stress, type Choice, type Ctx, type EventDef } from './kit';
import { trigger } from './engine';

const never = (): number => 0;

/** Events set off by something the player did or something in the world, never at random. */
export const SPECIAL: EventDef[] = [
  {
    id: 'interview', mood: 'chance', rate: never,
    title: (c, e) => `Interview at ${c.g.businesses[num(e, 'firm')].name}`,
    text: (c, e) => {
      const r = ROLE[String(e.data.role)];
      return num(e, 'round') === 0
        ? `The post is ${r.title.toLowerCase()}. Two people sit across from you. The first one asks: “Why should it be you?”`
        : `The second one has been reading your application the whole time. “${c.me.record > 0 ? 'There is something on your record. Do you want to talk about it?' : c.me.edu.level < r.edu ? 'You do not have the qualification we asked for.' : (c.me.experience[r.track] ?? 0) < r.years ? 'You are light on experience for this.' : 'Tell me about something that went wrong.'}”`;
    },
    choices: (c, e) => {
      const r = ROLE[String(e.data.role)];
      const first = num(e, 'round') === 0;
      const next = (c: Ctx, gain: number, text: string): string => {
        const score = num(e, 'score') + gain;
        if (first) {
          trigger(c.g, c.pl, 'interview', { ...e.data, round: 1, score });
          return text;
        }
        const v = c.g.vacancies.find((x) => x.id === num(e, 'vacancy'));
        if (!v) return `${text} A week later you heard that the post had been withdrawn.`;
        // The other candidates are real enough: how strong they are depends on how many people want work.
        const field = 0.66 + (c.g.economy.unemployment - 6) * 0.008 + r.rung * 0.05 + gauss(c.g, 0, 0.09);
        if (appeal(c.g, c.me, v) + score > field) {
          trigger(c.g, c.pl, 'joboffer', { firm: v.business, role: v.role, vacancy: v.id, wage: num(e, 'part') ? Math.round(v.wage * 0.36) : v.wage, part: num(e, 'part'), pushed: 0 });
          return `${text} They rang the next morning.`;
        }
        mind(c.me, -4);
        return `${text} The email began with “Unfortunately”.`;
      };
      const skillP = odds(0.5, c.me.skills[r.skill] - r.need + 55, 0.9);
      const charmP = odds(0.45, c.me.apt.charm, 1);
      const out: Choice[] = [
        { id: 'work', label: first ? 'Talk through work you have actually done' : 'Explain what you learned from it', hint: pct(skillP), run: (c) => (roll(c, skillP) ? next(c, 0.1, 'They wrote something down and underlined it.') : next(c, -0.04, 'You lost the thread halfway through.')) },
        { id: 'charm', label: first ? 'Make them like you' : 'Turn it into a good story', hint: pct(charmP), run: (c) => (roll(c, charmP) ? next(c, 0.12, 'Somebody laughed, and it was a real laugh.') : next(c, -0.07, 'The joke sat on the table between you.')) },
        { id: 'plain', label: 'Answer simply and honestly', hint: 'Steady', run: (c) => next(c, 0.03 + c.me.traits.honesty / 2500, 'They nodded.') },
        { id: 'boast', label: 'Exaggerate a little', hint: 'Impressive until somebody checks', run: (c) => { c.me.traits.honesty = clamp(c.me.traits.honesty - 2); return roll(c, 0.55) ? next(c, 0.15, 'They looked impressed.') : next(c, -0.2, 'It turned out one of them had worked there too.'); } },
      ];
      return out;
    },
  },
  {
    id: 'joboffer', mood: 'chance', rate: never,
    title: (c, e) => `${c.g.businesses[num(e, 'firm')].name} would like you to start on Monday`,
    text: (c, e) => `${ROLE[String(e.data.role)].title}, ${num(e, 'part') ? `${PART_TIME} hours` : 'full time'}, ${money(c.g, num(e, 'wage'))} a week before tax.${c.me.job ? ` You earn ${money(c.g, c.me.job.wage)} now.` : ''}`,
    choices: (c, e) => {
      const p = odds(0.52, (c.me.apt.charm + c.me.skills.business + 20) / 2, 0.9) - (c.g.economy.unemployment - 6) * 0.015;
      const out: Choice[] = [
        { id: 'accept', label: 'Accept', run: (c) => { const r = ROLE[String(e.data.role)]; hire(c.g, c.me, c.g.businesses[num(e, 'firm')], r, num(e, 'wage'), num(e, 'part') ? PART_TIME : FULL_TIME); mind(c.me, 6); return `You start on Monday as ${article(r.title)}.`; } },
      ];
      if (!num(e, 'pushed')) out.push(...[0.08, 0.18].map((up) => ({ id: `ask${up}`, label: `Ask for ${money(c.g, nice(num(e, 'wage') * (1 + up)))}`, hint: pct(up > 0.1 ? p - 0.28 : p), run: (c: Ctx) => {
        const chance = up > 0.1 ? p - 0.28 : p;
        if (roll(c, chance)) { trigger(c.g, c.pl, 'joboffer', { ...e.data, wage: nice(num(e, 'wage') * (1 + up)), pushed: 1 }); return 'There was a pause. “We can do that.”'; }
        if (up > 0.1 && roll(c, 0.4)) return 'They went quiet for two days, and then offered it to somebody else.';
        trigger(c.g, c.pl, 'joboffer', { ...e.data, pushed: 1 });
        return '“That is the top of what we can offer.”';
      } })));
      out.push({ id: 'no', label: 'Turn it down', run: () => 'You thanked them for their time.' });
      return out;
    },
  },
  {
    id: 'ill', mood: 'trouble', rate: never,
    title: (c, e) => (c.me.health.conditions.find((x) => x.def === e.data.cond)?.diagnosed ? `Treating your ${CONDITION[String(e.data.cond)].name.toLowerCase()}` : 'Something is wrong'),
    text: (c, e) => {
      const d = CONDITION[String(e.data.cond)];
      const x = c.me.health.conditions.find((y) => y.def === d.id);
      if (!x) return 'It seems to have passed by itself.';
      return x.diagnosed ? `The doctor explained it twice. It is ${d.name.toLowerCase()}, and it is ${x.severity > 65 ? 'serious' : x.severity > 40 ? 'not something to leave' : 'at an early stage'}. ${c.age < 18 ? 'Your family will meet the cost.' : c.me.health.insured ? 'Your insurance covers most of the cost.' : 'You are not insured.'}` : `You have ${d.symptom}. It has not gone away.`;
    },
    choices: (c, e) => {
      const d = CONDITION[String(e.data.cond)];
      const x = c.me.health.conditions.find((y) => y.def === d.id);
      if (!x) return [{ id: 'ok', label: 'Carry on', run: () => 'You feel like yourself again.' }];
      const payer = c.age < 18 ? c.g.people[c.g.households[c.me.household].head] : c.me;
      if (!x.diagnosed) {
        const fee = Math.round((c.me.health.insured ? 12 : 55) * c.g.economy.cpi);
        return [
          { id: 'doctor', label: funds(c.g, payer) < fee ? 'Queue at the free clinic' : `See a doctor (${money(c.g, fee)})`, run: (c) => { charge(c.g, payer, funds(c.g, payer) < fee ? 0 : fee, 'Medical bills'); x.diagnosed = true; trigger(c.g, c.pl, 'ill', { cond: d.id }); return `They ran some tests. You have ${d.name.toLowerCase()}.`; } },
          { id: 'wait', label: 'Wait and see if it passes', hint: 'Some things do. Some things do not.', run: (c) => { x.refused = true; stress(c.me, 4); return 'You bought something from the chemist and went to bed early.'; } },
        ];
      }
      const list: Choice[] = d.treatments.flatMap((t) => {
        const make = (priv: boolean): Choice => {
          const cost = treatmentCost(c.g, c.me, t, priv);
          const p = treatmentOdds(c.g, c.me, x, t, priv);
          return { id: `${t.id}${priv ? 'p' : ''}`, label: `${t.name}${t.hospital ? (priv ? ', private' : ', public hospital') : ''} (${cost ? `${money(c.g, cost)}${t.kind === 'managed' ? ' a week' : ''}` : 'free'})`, hint: `${Math.round(p * 100)}% chance it works${t.weeks ? `, about ${t.weeks + (priv || t.weeks < 4 ? 0 : 2)} weeks` : ''}${t.complication > 0.03 ? ', with a risk of complications' : ''}${funds(c.g, payer) < cost && !priv ? '. You pay what you can, and wait longer' : ''}`, blocked: funds(c.g, payer) < cost && (priv || t.kind === 'managed') ? 'There is no money for it' : null, run: (c) => { beginTreatment(c.g, c.me, x, t, payer, priv); return !c.me.alive ? 'You did not wake up.' : t.kind === 'managed' ? 'You will take these every day from now on.' : 'It has begun.'; } };
        };
        return t.hospital && funds(c.g, payer) > treatmentCost(c.g, c.me, t, true) ? [make(false), make(true)] : [make(false)];
      });
      list.push({ id: 'refuse', label: 'Refuse treatment', hint: d.growth > 0 ? 'It is likely to get worse' : 'It may clear by itself', run: (c) => { x.refused = true; for (const i of c.me.rels) { const r = c.g.relations[i]; const o = c.g.people[r.a === c.me.id ? r.b : r.a]; if (o.household === c.me.household) o.health.stress = clamp(o.health.stress + 8); } return 'You signed a form to say that you understood.'; } });
      return list;
    },
  },
  {
    id: 'kidnap', mood: 'trouble', rate: never,
    title: (c, e) => (num(e, 'call') === 0 ? `${c.g.people[num(e, 'who')].first} did not come home` : 'The phone rings again'),
    text: (c, e) => {
      const k = c.g.cases[num(e, 'case')];
      const v = c.g.people[k.victim];
      return num(e, 'call') === 0
        ? `At nine in the evening a voice you do not know said ${v.first}’s name, a figure, and the word “police” with “no” in front of it. They want ${money(c.g, k.ransom)}.`
        : `${v.first} has been gone ${c.g.week - k.opened} weeks. ${k.police ? `The police say they are ${k.progress > 55 ? 'close' : k.progress > 28 ? 'following a lead' : 'doing everything they can'}.` : 'The police still do not know.'} The voice wants ${money(c.g, k.ransom)}, and sounds less patient.`;
    },
    choices: (c, e) => {
      const k = c.g.cases[num(e, 'case')];
      const pi = nice(5200 * c.g.economy.cpi);
      const adult = c.age >= 18;
      const out: Choice[] = [];
      if (!k.police) out.push({ id: 'police', label: 'Go to the police', hint: 'They usually find people. It takes weeks.', run: () => { k.police = true; k.progress += 12; return 'Two detectives sat in your kitchen until morning. They have done this before, which helps a little.'; } });
      if (adult) out.push({ id: 'pay', label: `Pay the ransom (${money(c.g, k.ransom)})`, hint: 'About seven in ten come home. Some callers just ask again.', blocked: funds(c.g, c.me) < k.ransom ? 'You do not have that much' : null, run: (c) => { charge(c.g, c.me, k.ransom, 'Ransom'); settleRansom(c.g, k); return 'You left the bag where they told you, and walked away without turning round.'; } });
      if (adult && !k.investigator) out.push({ id: 'pi', label: `Hire a private investigator (${money(c.g, pi)})`, blocked: funds(c.g, c.me) < pi ? 'You cannot afford it' : null, run: (c) => { charge(c.g, c.me, pi, 'Private investigator'); k.investigator = true; return 'She asked for a photograph, a list of names, and no questions.'; } });
      if (!k.appeal) out.push({ id: 'appeal', label: 'Make a public appeal', hint: 'More eyes, and more noise', run: (c) => { k.appeal = true; stress(c.me, 6); return 'You read the statement twice, because the first time you could not finish it.'; } });
      out.push({ id: 'wait', label: k.police ? 'Trust the search' : 'Tell nobody yet, and wait', run: (c) => { stress(c.me, 9); return 'Nobody in the house slept.'; } });
      return out;
    },
  },
  {
    id: 'retire', needs: 'job', mood: 'chance', rate: (c) => (c.age >= RETIRE_AGE && c.me.job ? 1 : 0), rest: 80,
    title: () => 'You could stop now',
    text: (c) => `You are old enough for the state pension, ${money(c.g, c.g.economy.pension * c.g.economy.wageIndex)} a week. Nobody at work is pushing you. They have started asking what you will do with your time.`,
    choices: () => [
      { id: 'retire', label: 'Retire', run: (c) => { leaveJob(c.g, c.me); c.me.retired = true; stress(c.me, -20); return 'There was a cake, a card and a clock. You own four clocks.'; } },
      { id: 'stay', label: 'Keep working', run: (c) => { mind(c.me, 2); return 'You bought new shoes for it.'; } },
    ],
  },
  {
    id: 'eighteen', mood: 'chance', rate: never,
    title: () => 'You are eighteen',
    text: (c) => `Pocket money stops. You can sign a lease, borrow money, vote and be sued. ${c.me.edu.now ? 'You are still in school, and there is no rush.' : 'What happens next is mostly up to you.'}`,
    choices: () => [
      { id: 'board', label: 'Offer to pay board at home', hint: 'Keeps the peace. Change it any time on the Home page.', run: (c) => { c.pl.keep = Math.round(45 * c.g.economy.cpi); return 'It was accepted with a nod that meant more than it looked.'; } },
      { id: 'free', label: 'Say nothing about money', run: () => 'Nobody mentioned it. Yet.' },
    ],
  },
];
