/** Play many lives with simple rules, to check that players can get on and that nothing breaks. Usage: npm run play -- [lives] [steady|random|lazy] [first] */
import { createWorld, tick } from '../src/sim/engine';
import { dispatch } from '../src/sim/player/commands';
import { findFamily, readDice, rollDice, takeOver } from '../src/sim/player/dice';
import { openEvents, viewEvent } from '../src/sim/events/engine';
import { rnd } from '../src/sim/core/rng';
import { ageOf, classOf, commutable, homeOf, settlementOf } from '../src/sim/core/query';
import { worthOf } from '../src/sim/systems/finance';
import { nextStage, schoolsFor, barrier } from '../src/sim/systems/education';
import { ROLE } from '../src/sim/data/roles';
import { fitFor } from '../src/sim/systems/staffing';

const lives = Number(process.argv[2] ?? 6);
const style = process.argv[3] ?? 'steady';
const from = Number(process.argv[4] ?? 0);
const seen: Record<string, number> = {};
for (let n = from; n < from + lives; n++) {
  const g = createWorld(`life-${n}`);
  const roll = rollDice(g);
  const me = findFamily(g, roll);
  const pl = takeOver(g, 'bot', me, roll);
  const fate = readDice(roll);
  const start = `${fate.cls}->${classOf(g, homeOf(g, me))} age ${fate.age}->${ageOf(g, me)}`;
  const marks: string[] = [];
  const by = (age: number, text: string): void => void (marks.length < 40 && marks.push(`${age}:${text}`));
  let lastWorth = 0;
  const total: Record<string, number> = {};
  while (!pl.over && g.week < 52 * 90) {
    tick(g);
    for (const e of openEvents(g, pl)) {
      const v = viewEvent(g, pl, e);
      seen[e.def] = (seen[e.def] ?? 0) + 1;
      const open = v.choices.filter((c) => !c.blocked);
      if (!open.length) throw new Error(`No open choice in ${e.def}`);
      const pick = style === 'random' ? open[Math.floor(rnd(g) * open.length)] : open[0];
      const r = dispatch(g, 0, { type: 'choose', event: e.id, choice: pick.id });
      if (!r.ok) throw new Error(`${e.def}/${pick.id}: ${r.text}`);
    }
    for (const f of pl.flows) total[f.label] = (total[f.label] ?? 0) + f.amount / g.economy.cpi;
    if (pl.over) break;
    const age = ageOf(g, me);
    if (age >= 18 && age < 66 && !me.edu.now) (total.adult = (total.adult ?? 0) + 1), (total.working = (total.working ?? 0) + (me.job ? 1 : 0));
    if (style === 'lazy') continue;
    if (g.week % 4 === 0) {
      const top = me.rels.map((i) => g.relations[i]).map((r) => g.people[r.a === me.id ? r.b : r.a]).filter((q) => q.alive).slice(0, 3);
      for (const q of top) dispatch(g, 0, { type: 'interact', person: q.id, kind: 'chat' });
    }
    if (age >= 17 && !me.edu.now && !me.job && g.week % 3 === 0) {
      const stage = nextStage(g, me);
      let placed = false;
      if (stage === 'university' && me.edu.level === 2 && age < 24) {
        for (const f of ['computing', 'business', 'teaching'] as const) for (const s of schoolsFor(g, me, 'university')) if (!placed && !barrier(g, me, s, 'university', f)) placed = dispatch(g, 0, { type: 'school.apply', school: s.id, stage: 'university', field: f, how: 'loan' }).ok;
        if (placed) by(age, 'uni');
      }
      if (!placed && age >= 18) {
        const town = settlementOf(g, me).id;
        const v = g.vacancies.filter((x) => commutable(g, town, g.businesses[x.business].settlement) && fitFor(g, me, ROLE[x.role]) > 0.45).sort((a, b) => fitFor(g, me, ROLE[b.role]) * b.wage - fitFor(g, me, ROLE[a.role]) * a.wage).slice(0, 6);
        for (const x of v) if (dispatch(g, 0, { type: 'job.apply', vacancy: x.id, part: false }).ok) break;
      }
    }
    if (me.job && me.job.hours < 40 && !me.edu.now) dispatch(g, 0, { type: 'job.hours', full: true });
    if (me.job && g.week % 27 === 0) {
      const was = me.job.role;
      const said = dispatch(g, 0, { type: 'job.promotion' });
      if (process.env.WHY) console.log(age, was, Math.round(me.job.performance), Math.round(me.job.standing), said.text);
      if (me.job && me.job.role !== was) by(age, me.job.role);
      dispatch(g, 0, { type: 'job.raise' });
    }
    if (me.cash > 4000 && age >= 18) dispatch(g, 0, { type: 'bank.save', amount: me.cash - 2000 });
    if (g.week % 13 === 0 && age >= 23 && homeOf(g, me).head !== me.id && me.spouse === null && me.job) {
      const flat = g.properties.find((p) => ['apartments', 'terrace'].includes(p.kind) && !p.works && p.tenants.length < p.units && p.ask === null && p.rent < me.job!.wage * 0.3 && p.rent > 0);
      if (flat && dispatch(g, 0, { type: 'home.move', property: flat.id }).ok) by(age, `moved@${flat.rent}`);
    }
    if (g.week % 520 === 0) {
      const v = worthOf(g, me);
      const k = (x: number): number => Math.round(x / g.economy.cpi / 1000);
      lastWorth = Math.round(v.total / g.economy.cpi);
      by(age, `[cash ${k(v.cash)}k prop ${k(v.property)}k firms ${k(v.firms)}k shares ${k(v.shares)}k debt ${k(v.debt)}k ${Object.entries(pl.flows.reduce((o: Record<string, number>, f) => ({ ...o, [f.label]: Math.round(f.amount / g.economy.cpi) }), {})).filter(([, x]) => Math.abs(x) > 300).map(([a, b]) => `${a}=${b}`).join(',')}]`);
    }
  }
  if (lives === 1) console.log(Object.entries(total).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 24).map(([k, v]) => `${k}: ${Math.round(v / 1000)}k`).join(', '));
  const w = pl.worth.map((x) => x.value);
  console.log(`${n} ${start} | died ${ageOf(g, me)} of ${me.cause} | edu ${me.edu.level} score ${me.edu.leavingScore} | kids ${me.children.length} | peak ${Math.max(0, ...w)} last10y(real) ${lastWorth} | worked ${Math.round(((total.working ?? 0) / Math.max(1, total.adult ?? 1)) * 100)}% | ${marks.join(' ')}`);
}
console.log(Object.entries(seen).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${(v / lives).toFixed(1)}`).join(' '));
