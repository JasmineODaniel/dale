import type { Business } from '../core/types';
import { ageOf, firmsOf, fullName, money, stakeOf } from '../core/query';
import { clamp, nice } from '../core/util';
import { rint, rnd } from '../core/rng';
import { charge, earn, firmValue, funds } from '../systems/finance';
import { addContract, contractOffer, unitCost } from '../systems/business';
import { hire, leaveJob } from '../systems/employment';
import { rolesIn } from '../systems/staffing';
import { catchCondition } from '../systems/health';
import { addressOf, convey } from '../systems/property';
import { fairRent, valueOf } from '../systems/valuation';
import { ROLE } from '../data/roles';
import { SECTORS } from '../data/sectors';
import { ensureRelation } from '../world/people';
import { bond, He, his, mind, num, odds, pct, roll, skill, someone, stress, who, type Ctx, type EventDef } from './kit';

const firm = (c: Ctx): Business => c.g.businesses[c.me.job!.business];
const myFirms = (c: Ctx): Business[] => firmsOf(c.g, c.me.id).filter((b) => b.manager === c.me.id);
const biz = (c: Ctx, id: number): Business => c.g.businesses[id];
const perform = (c: Ctx, d: number, s = 0): void => { if (c.me.job) { c.me.job.performance = clamp(c.me.job.performance + d); c.me.job.standing = clamp(c.me.job.standing + s); } };
const myProperties = (c: Ctx) => c.g.properties.filter((p) => p.owner === c.me.id);
const let_ = (c: Ctx) => myProperties(c).filter((p) => p.tenants.some((t) => !c.g.households[t].members.includes(c.me.id)));

export const WORK: EventDef[] = [
  {
    id: 'credit', needs: 'job', mood: 'trouble', rest: 50,
    rate: (c) => (c.me.job && firm(c).staff.length > 1 ? 0.6 : 0),
    make: (c) => { const o = firm(c).staff.find((i) => i !== c.me.id); if (o === undefined) return null; ensureRelation(c.g, c.me.id, o, 'colleague'); return { who: o }; },
    title: () => 'Your work, somebody else’s name',
    text: (c, e) => `${fullName(who(c, e))} presented your idea in the Monday meeting, word for word, including the joke.`,
    choices: (c, e) => { const p = odds(0.55, c.me.apt.charm, 0.6); return [
      { id: 'private', label: `Speak to ${who(c, e).first} alone`, hint: pct(p), run: (c, e) => { if (roll(c, p)) { bond(c, num(e, 'who'), 9); perform(c, 3, 4); return `${who(c, e).first} went red, and put it right in writing that afternoon.`; } bond(c, num(e, 'who'), -10); return `${who(c, e).first} said you must have misremembered.`; } },
      { id: 'boss', label: 'Take it to the manager', run: (c, e) => { bond(c, num(e, 'who'), -20); perform(c, 5, -3); return 'You got the credit, and a reputation for keeping receipts.'; } },
      { id: 'let', label: 'Let it go', run: (c) => { mind(c.me, -4); perform(c, -1, 2); return 'You were told you are easy to work with.'; } },
    ]; },
  },
  {
    id: 'overtime', needs: 'job', mood: 'trouble', rest: 30,
    rate: (c) => (c.me.job && c.me.job.hours > 20 ? 0.9 : 0),
    title: () => 'All hands for a month',
    text: (c) => `${firm(c).name} is behind on something that matters. They want evenings and weekends. There is a bonus of ${money(c.g, c.me.job!.wage * 1.6)} in it, and people will remember who stayed.`,
    choices: () => [
      { id: 'yes', label: 'Say yes', run: (c) => { earn(c.g, c.me, c.me.job!.wage * 1.6 * 0.75, 'Bonus', false); stress(c.me, 17); perform(c, 9, 7); for (const i of c.me.rels.slice(0, 40)) { const r = c.g.relations[i]; const o = r.a === c.me.id ? r.b : r.a; if (c.g.people[o].household === c.me.household) bond(c, o, -4); } return 'You saw the office at two in the morning. It has a hum.'; } },
      { id: 'some', label: 'Offer what you can manage', run: (c) => { stress(c.me, 6); perform(c, 3, 1); return 'It was accepted with a small pause.'; } },
      { id: 'no', label: 'Say no', run: (c) => { perform(c, -4, -7); return 'Nobody said anything. That was how you knew.'; } },
    ],
  },
  {
    id: 'shady', needs: 'job', mood: 'trouble', rest: 150,
    rate: (c) => (c.me.job && ROLE[c.me.job.role].rung >= 1 ? 0.3 : 0),
    title: () => 'Just sign it',
    text: (c) => `Your manager at ${firm(c).name} slides a report across the desk. The figures are not the figures. “It is one line,” they say. “Everyone above you has already signed.”`,
    choices: () => [
      { id: 'sign', label: 'Sign it', hint: 'It might never come up', run: (c) => { c.me.traits.honesty = clamp(c.me.traits.honesty - 7); perform(c, 6, 12); if (roll(c, 0.24)) { const f = c.me.job!.wage * 8; charge(c.g, c.me, f, 'Fine'); c.me.record = Math.min(3, c.me.record + 1); leaveJob(c.g, c.me); mind(c.me, -14); return `An auditor asked one question. Yours was the only signature anyone could find. You were dismissed, fined ${money(c.g, f)}, and it is on your record.`; } return 'You were thanked, warmly, by people who had never used your name before.'; } },
      { id: 'refuse', label: 'Refuse', run: (c) => { c.me.traits.honesty = clamp(c.me.traits.honesty + 3); perform(c, -3, -16); return 'Someone else signed. You are no longer invited to certain meetings.'; } },
      { id: 'report', label: 'Report it to the regulator', run: (c) => { const name = firm(c).name; firm(c).reputation = clamp(firm(c).reputation - 18); c.me.traits.honesty = clamp(c.me.traits.honesty + 5); if (roll(c, 0.5)) { leaveJob(c.g, c.me); stress(c.me, 15); return `${name} was investigated. Your job was “restructured” a week later.`; } perform(c, 8, 5); skill(c.me, 'leadership', 3); return 'Two directors resigned. The new one asked you to stay.'; } },
    ],
  },
  {
    id: 'headhunt', needs: 'job', mood: 'chance', rest: 60,
    rate: (c) => (c.me.job && c.me.job.performance > 62 && c.me.job.hours > 20 ? 0.8 : 0),
    make: (c) => { const r = ROLE[c.me.job!.role]; const list = c.g.businesses.filter((b) => b.closed === null && b.id !== c.me.job!.business && b.cash > 0 && rolesIn(c.g, b).some((x) => x.id === r.id)); if (!list.length) return null; return { firm: list[rint(c.g, 0, list.length - 1)].id, wage: nice(c.me.job!.wage * (1.12 + rnd(c.g) * 0.16)) }; },
    title: (c, e) => `${biz(c, num(e, 'firm')).name} would like a word`,
    text: (c, e) => `They want you for the same job at ${money(c.g, num(e, 'wage'))} a week. You earn ${money(c.g, c.me.job!.wage)} now.`,
    choices: (c) => { const p = odds(0.5, (c.me.apt.charm + c.me.job!.performance) / 2, 0.8); return [
      { id: 'move', label: 'Take the new job', run: (c, e) => { const id = c.me.job!.role; hire(c.g, c.me, biz(c, num(e, 'firm')), ROLE[id], num(e, 'wage')); return 'New door, new chair, new coffee to complain about.'; } },
      { id: 'use', label: 'Use it to ask for more where you are', hint: pct(p), run: (c, e) => { if (roll(c, p)) { c.me.job!.wage = num(e, 'wage'); c.me.job!.lastRaise = c.g.week; return `They matched it. ${money(c.g, num(e, 'wage'))} a week from Monday.`; } perform(c, 0, -14); return '“Perhaps you should take it, then.” You did not have an answer ready.'; } },
      { id: 'no', label: 'Decline politely', run: (c) => { perform(c, 0, 3); return 'You kept the number, just in case.'; } },
    ]; },
  },
  {
    id: 'workaccident', needs: 'job', mood: 'trouble', rest: 100,
    rate: (c) => (c.me.job ? ROLE[c.me.job.role].hazard * 0.22 : 0),
    title: () => 'It happened very quickly',
    text: (c) => `Something slipped at ${firm(c).name}. You are sitting down, and people keep asking you what day it is.`,
    choices: () => [
      { id: 'claim', label: 'Go to hospital and make a claim', run: (c) => { catchCondition(c.g, c.me, 'back', 38).diagnosed = true; const v = c.me.job!.wage * 5; earn(c.g, c.me, v, 'Compensation', false); perform(c, -4, -6); return `You were paid ${money(c.g, v)} in compensation. Your back will need looking after.`; } },
      { id: 'tough', label: 'Say you are fine and carry on', run: (c) => { catchCondition(c.g, c.me, 'back', 54); perform(c, 3, 8); return 'You finished the shift. You could not put your socks on the next morning.'; } },
    ],
  },
  {
    id: 'paycut', needs: 'job', mood: 'trouble', rest: 100,
    rate: (c) => (c.me.job && !firm(c).state && (firm(c).red > 0 || c.g.economy.cycle < -0.35) ? 1 : 0),
    title: (c) => `${firm(c).name} is in difficulty`,
    text: () => 'Everyone has been asked to take 15% less until things improve. The word “family” was used four times.',
    choices: () => [
      { id: 'accept', label: 'Accept the cut', run: (c) => { c.me.job!.wage = nice(c.me.job!.wage * 0.85); perform(c, 2, 11); return 'You will be remembered for it, if there is anyone left to remember.'; } },
      { id: 'refuse', label: 'Refuse', run: (c) => { if (roll(c, 0.4)) { const n = firm(c).name; earn(c.g, c.me, c.me.job!.wage * 3, 'Redundancy pay', false); leaveJob(c.g, c.me); return `${n} let you go with three weeks’ pay.`; } perform(c, 0, -12); return 'You kept your wage. Lunch is quieter now.'; } },
    ],
  },
  {
    id: 'cofounder', mood: 'chance', rest: 90,
    rate: (c) => (c.age >= 20 && c.age < 60 && funds(c.g, c.me) > 3000 * c.g.economy.cpi ? 0.4 : 0),
    make: (c) => { const q = someone(c, (x, w) => w > 15 && ageOf(c.g, x) >= 20 && x.player === null && c.g.businesses.some((b) => b.closed === null && !b.listed && !b.state && b.manager === x.id && stakeOf(b, x.id) > 0.5)); if (!q) return null; const b = c.g.businesses.find((x) => x.closed === null && !x.listed && !x.state && x.manager === q.id && stakeOf(x, q.id) > 0.5)!; const share = 0.25; return { who: q.id, firm: b.id, price: nice(Math.min(firmValue(c.g, b.id) * share, funds(c.g, c.me) * 0.8)), share: Math.min(share, (funds(c.g, c.me) * 0.8) / firmValue(c.g, b.id)) }; },
    title: (c, e) => `${who(c, e).first} is looking for a partner`,
    text: (c, e) => { const b = biz(c, num(e, 'firm')); const avg = b.history.length ? b.history.reduce((s, x) => s + x, 0) / b.history.length : 0; return `${b.name} (${SECTORS[b.sector].name.toLowerCase()}) has averaged ${money(c.g, avg)} a week lately. ${who(c, e).first} offers you ${Math.round(num(e, 'share') * 100)}% for ${money(c.g, num(e, 'price'))}. ${who(c, e).traits.honesty > 60 ? `${He(who(c, e))} opened the books without being asked.` : `${He(who(c, e))} says you do not need to look at the books.`}`; },
    choices: () => [
      { id: 'buy', label: 'Invest', run: (c, e) => { const b = biz(c, num(e, 'firm')); const v = num(e, 'price'); const s = num(e, 'share'); charge(c.g, c.me, v, 'Investment in a business'); b.cash += v; for (const o of b.owners) o.share *= 1 - s; const mine = b.owners.find((o) => o.owner === c.me.id); if (mine) mine.share += s; else b.owners.push({ owner: c.me.id, share: s }); bond(c, num(e, 'who'), 12); return `You own part of ${b.name}. Your share of the profit will arrive as it is paid out.`; } },
      { id: 'books', label: 'Ask to see the accounts first', run: (c, e) => { const q = who(c, e); skill(c.me, 'business', 2); return q.traits.honesty > 45 ? `The accounts are in order. ${q.first} is a little offended, but the offer will come round again.` : `Two sets of numbers, and they do not match. You wished ${q.first} luck.`; } },
      { id: 'no', label: 'Decline', run: (c, e) => { bond(c, num(e, 'who'), -2); return 'You kept your money and your Sundays.'; } },
    ],
  },
  {
    id: 'scam', mood: 'chance', rest: 120,
    rate: (c) => (c.age >= 18 && funds(c.g, c.me) > 2000 * c.g.economy.cpi ? 0.35 : 0),
    make: (c) => ({ amount: nice(Math.min(funds(c.g, c.me) * 0.4, 20000 * c.g.economy.cpi)), real: rnd(c.g) < 0.16 }),
    title: () => 'Guaranteed, they say',
    text: (c, e) => `A very well-dressed person is offering 4% a month on a cargo fund. The minimum is ${money(c.g, num(e, 'amount'))}. The bank pays about ${c.g.economy.baseRate}% a year.`,
    choices: () => [
      { id: 'in', label: 'Put the money in', run: (c, e) => { const v = num(e, 'amount'); charge(c.g, c.me, v, 'Investment'); if (e.data.real) { earn(c.g, c.me, v * 1.5, 'Investment returned', false); return `Against all sense, it paid. ${money(c.g, v * 1.5)} came back before the fund closed.`; } mind(c.me, -9); stress(c.me, 12); skill(c.me, 'business', 4); return 'The office was empty by Thursday. The carpet still showed where the desk had been.'; } },
      { id: 'check', label: 'Look them up in the companies register', run: (c, e) => { skill(c.me, 'business', 2); return e.data.real ? 'Registered, dull and apparently real. By the time you had checked, it had closed to new money.' : 'The company was registered nine days ago. To a car park.'; } },
      { id: 'no', label: 'Walk away', run: () => 'If it were guaranteed, they would not need you.' },
    ],
  },
  {
    id: 'wallet', mood: 'chance', rest: 200,
    rate: (c) => (c.age >= 8 ? 0.2 : 0),
    make: (c) => ({ amount: nice((60 + rnd(c.g) * 500) * c.g.economy.cpi) }),
    title: () => 'A wallet on the bus seat',
    text: (c, e) => `${money(c.g, num(e, 'amount'))} in notes, a library card and a photograph of somebody’s children.`,
    choices: () => [
      { id: 'return', label: 'Find the owner', run: (c, e) => { mind(c.me, 5); c.me.traits.honesty = clamp(c.me.traits.honesty + 3); if (roll(c, 0.4)) { earn(c.g, c.me, num(e, 'amount') * 0.2, 'Reward', false); return `They cried a little, and pressed ${money(c.g, num(e, 'amount') * 0.2)} into your hand.`; } return 'They counted it in front of you. Still, you slept well.'; } },
      { id: 'keep', label: 'Keep the cash', run: (c, e) => { earn(c.g, c.me, num(e, 'amount'), 'Found money', false); c.me.traits.honesty = clamp(c.me.traits.honesty - 5); mind(c.me, -2); return 'You posted the photograph back, which helped less than you had hoped.'; } },
    ],
  },
  // ---------- Running a firm ----------
  {
    id: 'contract', mood: 'chance', rest: 14,
    rate: (c) => (myFirms(c).some((b) => b.contracts.length < 3 && b.reputation > 30) ? 2.2 : 0),
    make: (c) => { const b = myFirms(c).find((x) => x.contracts.length < 3 && x.reputation > 30)!; const o = contractOffer(c.g, b); return { firm: b.id, client: o.client, units: o.units, price: o.price, weeks: o.weeks }; },
    title: (c, e) => `${biz(c, num(e, 'firm')).name} has been offered a contract`,
    text: (c, e) => { const b = biz(c, num(e, 'firm')); return `${String(e.data.client).replace(/^./, (x) => x.toUpperCase())} wants ${num(e, 'units')} ${SECTORS[b.sector].unit} a week for ${num(e, 'weeks')} weeks at ${money(c.g, num(e, 'price'))} each. Each one costs you about ${money(c.g, unitCost(c.g, b))} in materials. Miss three deliveries in a row and they walk.`; },
    choices: (c, e) => { const p = odds(0.48, (c.me.skills.business + c.me.apt.charm) / 2 + 10, 0.9); const deal = (c: Ctx, mult: number): void => addContract(c.g, biz(c, num(e, 'firm')), { client: String(e.data.client), units: num(e, 'units'), price: num(e, 'price') * mult, weeks: num(e, 'weeks') }); return [
      { id: 'accept', label: 'Accept', run: (c) => { deal(c, 1); return 'Signed. That is income you can plan around, as long as you can deliver.'; } },
      { id: 'haggle', label: 'Ask for 12% more', hint: pct(p), run: (c) => { skill(c.me, 'business', 1.2); if (roll(c, p)) { deal(c, 1.12); return 'They sighed, and signed.'; } if (roll(c, 0.5)) { deal(c, 1); return 'They held firm. You took the original price.'; } return 'They found somebody cheaper by the afternoon.'; } },
      { id: 'no', label: 'Turn it down', run: () => 'You kept your capacity for your own customers.' },
    ]; },
  },
  {
    id: 'staffraise', mood: 'people', rest: 40,
    rate: (c) => (myFirms(c).some((b) => b.staff.length > 0) ? 0.8 : 0),
    make: (c) => { const b = myFirms(c).find((x) => x.staff.length > 0)!; const best = [...b.staff].sort((x, y) => (c.g.people[y].job?.performance ?? 0) - (c.g.people[x].job?.performance ?? 0))[0]; ensureRelation(c.g, c.me.id, best, 'colleague'); return { firm: b.id, who: best }; },
    title: (c, e) => `${who(c, e).first} has had another offer`,
    text: (c, e) => `Your best worker at ${biz(c, num(e, 'firm')).name} earns ${money(c.g, who(c, e).job?.wage ?? 0)} a week, and wants 15% more to stay.`,
    choices: () => [
      { id: 'pay', label: 'Pay it', run: (c, e) => { const j = who(c, e).job; if (j) { j.wage = nice(j.wage * 1.15); j.performance = clamp(j.performance + 6); } bond(c, num(e, 'who'), 10); return `${who(c, e).first} stayed, and arrived early the next day.`; } },
      { id: 'talk', label: 'Offer responsibility instead', hint: 'Depends on how well you lead', run: (c, e) => { if (roll(c, odds(0.45, c.me.skills.leadership + 15, 0.9))) { bond(c, num(e, 'who'), 7); skill(c.me, 'leadership', 1); return 'A title, a key and your trust. It was enough.'; } leaveJob(c.g, who(c, e)); return `${who(c, e).first} smiled, and gave you a week’s notice.`; } },
      { id: 'no', label: 'Wish them well', run: (c, e) => { leaveJob(c.g, who(c, e)); return `${who(c, e).first} left on Friday with a box and the good stapler.`; } },
    ],
  },
  {
    id: 'betrayal', mood: 'trouble', rest: 200,
    rate: (c) => (firmsOf(c.g, c.me.id).some((b) => b.owners.some((o) => o.owner >= 0 && o.owner !== c.me.id && c.g.people[o.owner].alive && c.g.people[o.owner].traits.honesty < 42) && b.cash > 2000) ? 0.7 : 0),
    make: (c) => { const b = firmsOf(c.g, c.me.id).find((x) => x.owners.some((o) => o.owner >= 0 && o.owner !== c.me.id && c.g.people[o.owner].alive && c.g.people[o.owner].traits.honesty < 42) && x.cash > 2000)!; const o = b.owners.find((x) => x.owner >= 0 && x.owner !== c.me.id && c.g.people[x.owner].traits.honesty < 42)!; const v = Math.round(b.cash * (0.35 + rnd(c.g) * 0.4)); b.cash -= v; ensureRelation(c.g, c.me.id, o.owner, 'partner'); return { firm: b.id, who: o.owner, amount: v }; },
    title: (c, e) => `${money(c.g, num(e, 'amount'))} is missing`,
    text: (c, e) => `The transfers out of ${biz(c, num(e, 'firm')).name} go back months, always on a Friday, always to the same account. It belongs to your partner, ${fullName(who(c, e))}.`,
    choices: (c) => [
      { id: 'sue', label: `Take them to court (${money(c.g, 3000 * c.g.economy.cpi)})`, hint: pct(0.62), run: (c, e) => { charge(c.g, c.me, 3000 * c.g.economy.cpi, 'Legal fees'); bond(c, num(e, 'who'), -60); const b = biz(c, num(e, 'firm')); if (roll(c, 0.62)) { b.cash += num(e, 'amount') * 0.8; const o = b.owners.find((x) => x.owner === num(e, 'who')); const m = b.owners.find((x) => x.owner === c.me.id); if (o && m) { m.share += o.share; b.owners = b.owners.filter((x) => x !== o); b.manager = c.me.id; } who(c, e).record++; return `The judge read the dates aloud. You recovered most of it, and ${his(who(c, e))} share of the firm.`; } stress(c.me, 14); return 'It dragged on until everyone was poorer except the lawyers.'; } },
      { id: 'confront', label: 'Confront them privately', run: (c, e) => { const b = biz(c, num(e, 'firm')); bond(c, num(e, 'who'), -30); if (roll(c, 0.5)) { b.cash += num(e, 'amount') * 0.5; return `${He(who(c, e))} cried, and paid half of it back.`; } return `${He(who(c, e))} looked you in the eye and said it was a loan.`; } },
      { id: 'leave', label: 'Sell your share and get out', run: (c, e) => { const b = biz(c, num(e, 'firm')); const s = stakeOf(b, c.me.id); const v = firmValue(c.g, b.id) * s * 0.6; b.owners = b.owners.filter((o) => o.owner !== c.me.id); const o = b.owners.find((x) => x.owner === num(e, 'who')); if (o) o.share += s; if (b.manager === c.me.id) b.manager = num(e, 'who'); earn(c.g, c.me, v, 'Sale of a business stake', false); bond(c, num(e, 'who'), -40); return `You took ${money(c.g, v)} and never had to look at that account again.`; } },
    ],
  },
  {
    id: 'inspection', mood: 'trouble', rest: 80,
    rate: (c) => (myFirms(c).length ? 0.4 : 0),
    make: (c) => ({ firm: myFirms(c)[0].id }),
    title: (c, e) => `An inspector is standing in ${biz(c, num(e, 'firm')).name}`,
    text: () => 'Clipboard, torch, no small talk. There are two things you have been meaning to fix.',
    choices: (c) => { const fix = nice(900 * c.g.economy.cpi); return [
      { id: 'fix', label: `Fix everything now (${money(c.g, fix)})`, run: (c, e) => { const b = biz(c, num(e, 'firm')); b.cash -= fix; b.quality = clamp(b.quality + 6); b.reputation = clamp(b.reputation + 4); return 'You passed. The certificate is in the window.'; } },
      { id: 'hope', label: 'Hope they do not notice', hint: 'Even odds', run: (c, e) => { const b = biz(c, num(e, 'firm')); if (roll(c, 0.5)) { b.cash -= fix * 3; b.reputation = clamp(b.reputation - 12); return `They noticed. A fine of ${money(c.g, fix * 3)}, and a notice on the door for a week.`; } return 'They ticked the box. You will definitely fix it soon.'; } },
      { id: 'bribe', label: `Offer an envelope (${money(c.g, fix * 0.5)})`, run: (c, e) => { const b = biz(c, num(e, 'firm')); c.me.traits.honesty = clamp(c.me.traits.honesty - 8); b.cash -= fix * 0.5; if (roll(c, 0.4)) { c.me.record = Math.min(3, c.me.record + 1); b.reputation = clamp(b.reputation - 20); b.cash -= fix * 3; return 'The inspector wrote down the exact amount and the exact time. You have a conviction for bribery.'; } return 'The envelope vanished so smoothly that you wondered how often it happens.'; } },
    ]; },
  },
  {
    id: 'buyout', mood: 'chance', rest: 100,
    rate: (c) => (myFirms(c).some((b) => b.history.length > 20 && b.reputation > 48) ? 0.45 : 0),
    make: (c) => { const b = myFirms(c).find((x) => x.history.length > 20 && x.reputation > 48)!; return { firm: b.id, price: nice(firmValue(c.g, b.id) * (0.95 + rnd(c.g) * 0.5)) }; },
    title: (c, e) => `Someone wants to buy ${biz(c, num(e, 'firm')).name}`,
    text: (c, e) => `The offer is ${money(c.g, num(e, 'price'))} for all of it. Your share would come to ${money(c.g, num(e, 'price') * stakeOf(biz(c, num(e, 'firm')), c.me.id))}. They would keep the staff, probably.`,
    choices: () => [
      { id: 'sell', label: 'Sell', run: (c, e) => { const b = biz(c, num(e, 'firm')); for (const o of b.owners) if (o.owner >= 0) earn(c.g, c.g.people[o.owner], num(e, 'price') * o.share * 0.88, 'Sale of a business', false); b.owners = [{ owner: -2, share: 1 }]; b.manager = null; b.target = Math.max(1, b.staff.length); mind(c.me, 3); return `You handed over the keys, and drove past twice that week.`; } },
      { id: 'no', label: 'Keep it', run: (c) => { mind(c.me, 2); return 'It is worth something to somebody. That is good to know.'; } },
    ],
  },
  {
    id: 'viral', mood: 'chance', rest: 90,
    rate: (c) => (myFirms(c).length ? 0.35 : 0),
    make: (c) => ({ firm: myFirms(c)[0].id }),
    title: (c, e) => `${biz(c, num(e, 'firm')).name} is suddenly famous`,
    text: (c, e) => `Somebody well known mentioned ${biz(c, num(e, 'firm')).name}, and the phone has not stopped. It will last a week or two.`,
    choices: () => [
      { id: 'price', label: 'Put prices up while it lasts', run: (c, e) => { const b = biz(c, num(e, 'firm')); b.cash += Math.max(400, b.last.revenue * 0.5); b.reputation = clamp(b.reputation - 5); return 'It was a very good week. The reviews mention it.'; } },
      { id: 'serve', label: 'Serve everyone properly', run: (c, e) => { const b = biz(c, num(e, 'firm')); b.reputation = clamp(b.reputation + 13); stress(c.me, 8); return 'You ran out of everything except goodwill.'; } },
    ],
  },
  // ---------- Property ----------
  {
    id: 'tenantlate', mood: 'trouble', rest: 26,
    rate: (c) => (let_(c).length ? 0.5 + let_(c).length * 0.15 : 0),
    make: (c) => { const l = let_(c); const p = l[rint(c.g, 0, l.length - 1)]; const h = p.tenants.find((t) => !c.g.households[t].members.includes(c.me.id))!; return { prop: p.id, hh: h, due: Math.round(p.rent * 5) }; },
    title: (c, e) => `The ${c.g.households[num(e, 'hh')].name}s are five weeks behind`,
    text: (c, e) => `They rent ${addressOf(c.g, c.g.properties[num(e, 'prop')])}. ${c.g.households[num(e, 'hh')].members.length > 2 ? 'There are children in the house.' : 'They sound embarrassed.'} You are owed ${money(c.g, num(e, 'due'))}.`,
    choices: () => [
      { id: 'plan', label: 'Agree a payment plan', run: (c, e) => { mind(c.me, 1); if (roll(c, 0.7)) return 'They paid it off, a little each week.'; charge(c.g, c.me, num(e, 'due'), 'Unpaid rent'); return 'It never came. You have written it off.'; } },
      { id: 'evict', label: 'Give them notice', run: (c, e) => { const p = c.g.properties[num(e, 'prop')]; const h = c.g.households[num(e, 'hh')]; p.tenants = p.tenants.filter((t) => t !== h.id); if (h.property === p.id) { h.property = null; h.tenure = 'shelter'; } mind(c.me, -4); return 'They were gone by the end of the month. The house echoes.'; } },
      { id: 'forgive', label: 'Forget the debt', run: (c, e) => { charge(c.g, c.me, num(e, 'due'), 'Unpaid rent'); const h = c.g.households[num(e, 'hh')]; ensureRelation(c.g, c.me.id, h.head, 'neighbour'); bond(c, h.head, 30); mind(c.me, 4); return 'There was a cake on your step the next morning.'; } },
    ],
  },
  {
    id: 'repairs', mood: 'trouble', rest: 40,
    rate: (c) => (myProperties(c).some((p) => p.kind !== 'land') ? 0.35 + myProperties(c).filter((p) => p.condition < 60).length * 0.4 : 0),
    make: (c) => { const l = myProperties(c).filter((p) => p.kind !== 'land').sort((a, b) => a.condition - b.condition); return { prop: l[0].id, cost: nice(valueOf(c.g, l[0]) * (0.012 + rnd(c.g) * 0.02)) }; },
    title: () => 'Water is coming through the ceiling',
    text: (c, e) => `At ${addressOf(c.g, c.g.properties[num(e, 'prop')])}. The roofer drew air through his teeth and said ${money(c.g, num(e, 'cost'))}.`,
    choices: () => [
      { id: 'fix', label: 'Have it done properly', run: (c, e) => { charge(c.g, c.me, num(e, 'cost'), 'Repairs'); const p = c.g.properties[num(e, 'prop')]; p.condition = clamp(p.condition + 14); return 'Dry, and guaranteed for ten years.'; } },
      { id: 'patch', label: 'Patch it for a third of the price', run: (c, e) => { charge(c.g, c.me, num(e, 'cost') / 3, 'Repairs'); const p = c.g.properties[num(e, 'prop')]; p.condition = clamp(p.condition + (roll(c, 0.5) ? 2 : -12)); return 'It will hold until it rains sideways.'; } },
      { id: 'leave', label: 'Put a bucket under it', run: (c, e) => { const p = c.g.properties[num(e, 'prop')]; p.condition = clamp(p.condition - 22); return 'You now own a house and a bucket.'; } },
    ],
  },
  {
    id: 'propertyoffer', mood: 'chance', rest: 60,
    rate: (c) => (myProperties(c).some((p) => p.ask === null) ? 0.35 : 0),
    make: (c) => { const l = myProperties(c).filter((p) => p.ask === null && !p.works); if (!l.length) return null; const p = l[rint(c.g, 0, l.length - 1)]; return { prop: p.id, price: nice(valueOf(c.g, p) * (1.03 + rnd(c.g) * 0.22)) }; },
    title: () => 'An offer you did not ask for',
    text: (c, e) => { const p = c.g.properties[num(e, 'prop')]; return `The ${c.g.config.country} Land Trust will pay ${money(c.g, num(e, 'price'))} for ${addressOf(c.g, p)}. You would put its value at ${money(c.g, valueOf(c.g, p))}. It ${p.kind === 'land' ? 'earns nothing at the moment' : `could let for ${money(c.g, fairRent(c.g, p))} a week`}.`; },
    choices: () => [
      { id: 'sell', label: 'Sell', run: (c, e) => { convey(c.g, c.g.properties[num(e, 'prop')], -2, num(e, 'price')); return 'Signed, stamped, and strangely quick.'; } },
      { id: 'keep', label: 'Hold on to it', run: () => 'They left a card. They always leave a card.' },
    ],
  },
  {
    id: 'network', mood: 'chance', rest: 45,
    rate: (c) => (c.age >= 18 && c.age < 66 ? 0.7 : 0),
    title: () => 'Name badges and small sandwiches',
    text: () => 'An evening for people in business and public life. You know nobody. That is rather the point.',
    choices: (c) => [
      { id: 'go', label: `Buy a ticket (${money(c.g, 45 * c.g.economy.cpi)})`, blocked: funds(c.g, c.me) < 45 * c.g.economy.cpi ? 'You cannot afford it' : null, run: (c) => { charge(c.g, c.me, 45 * c.g.economy.cpi, 'Events'); const bosses = c.g.businesses.filter((b) => b.closed === null && b.manager !== null && b.manager !== c.me.id && c.g.people[b.manager].alive && c.g.people[b.manager].player === null); const n = c.me.apt.charm > 55 ? 2 : 1; const met: string[] = []; for (let i = 0; i < n && bosses.length; i++) { const b = bosses[rint(c.g, 0, bosses.length - 1)]; const r = ensureRelation(c.g, c.me.id, b.manager!, 'friend', 14); r.warmth = clamp(r.warmth + 10 + c.me.apt.charm / 12, -100, 100); r.last = c.g.week; met.push(`${fullName(c.g.people[b.manager!])}, who runs ${b.name}`); } return met.length ? `You met ${met.join(', and ')}.` : 'You met a great many sandwiches.'; } },
      { id: 'no', label: 'Stay in', run: () => 'You watched a film you had already seen.' },
    ],
  },
  {
    id: 'retrain', needs: 'job', mood: 'chance', rest: 120,
    rate: (c) => (c.age >= 22 && c.age < 60 && !c.me.edu.now && c.me.job ? 0.35 : 0),
    title: () => 'An evening course',
    text: () => 'Twelve weeks, two nights a week. The brochure has a photograph of people laughing at a spreadsheet.',
    choices: (c) => { const cost = nice(520 * c.g.economy.cpi); return [
      { id: 'job', label: `Study something for work (${money(c.g, cost)})`, blocked: funds(c.g, c.me) < cost ? 'You cannot afford it' : null, run: (c) => { charge(c.g, c.me, cost, 'Courses'); const k = ROLE[c.me.job!.role].skill; skill(c.me, k, 6); stress(c.me, 6); return 'You came away with a certificate and some opinions about your own workplace.'; } },
      { id: 'lead', label: `Learn to manage people (${money(c.g, cost)})`, blocked: funds(c.g, c.me) < cost ? 'You cannot afford it' : null, run: (c) => { charge(c.g, c.me, cost, 'Courses'); skill(c.me, 'leadership', 7); stress(c.me, 6); return 'It was mostly about listening. You listened.'; } },
      { id: 'no', label: 'Not this year', run: () => 'The brochure went into the drawer with the others.' },
    ]; },
  },
];
