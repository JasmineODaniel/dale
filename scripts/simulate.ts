/** Run the country without a player and print how it is doing. Usage: npm run sim -- [seed] [years] */
import { createWorld, tick } from '../src/sim/engine';
import { ageOf, classOf } from '../src/sim/core/query';
import { CLASSES } from '../src/sim/core/types';

const seed = process.argv[2] ?? 'dale';
const years = Number(process.argv[3] ?? 30);
const t0 = performance.now();
const g = createWorld(seed);
console.log(`generated in ${Math.round(performance.now() - t0)} ms`);
const report = (): void => {
  const live = g.people.filter((p) => p.alive);
  const homes = g.households.filter((h) => !h.ended);
  const firms = g.businesses.filter((b) => b.closed === null && !b.state);
  const e = g.economy;
  const cls = CLASSES.map((c) => `${c[0]}${Math.round((homes.filter((h) => classOf(g, h) === c).length / homes.length) * 100)}`).join(' ');
  const avg = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  console.log([
    `y${Math.floor(g.week / 52)}`.padEnd(4), `pop ${live.length}`, `kids ${live.filter((p) => ageOf(g, p) < 18).length}`, `old ${live.filter((p) => ageOf(g, p) > 65).length}`, `hh ${homes.length}`,
    `shelter ${homes.filter((h) => h.property === null).length}`, `arrears ${homes.filter((h) => h.arrears > 2).length}`, `own ${Math.round(avg(homes.map((h) => (h.tenure === 'own' ? 100 : 0))))}%`,
    `firms ${firms.length}`, `staff ${firms.reduce((s, b) => s + b.staff.length, 0)}`, `red ${firms.filter((b) => b.cash < 0).length}`, `vac ${g.vacancies.length}`,
    `u ${e.unemployment.toFixed(1)}`, `inf ${e.inflation.toFixed(1)}`, `rate ${e.baseRate}`, `cyc ${e.cycle.toFixed(2)}`, `prop/cpi ${(e.propertyIndex / e.cpi).toFixed(2)}`,
    `fund ${Math.round(avg(homes.map((h) => h.fund)) / e.cpi)}`, `body ${avg(live.map((p) => p.health.body)).toFixed(0)}`, `mind ${avg(live.map((p) => p.health.mind)).toFixed(0)}`, `class ${cls}`,
  ].join('  '));
};
report();
for (let y = 0; y < years; y++) {
  for (let w = 0; w < 52; w++) tick(g);
  if (y < 3 || y % 5 === 4) report();
}
const died = g.people.filter((p) => !p.alive && p.died! > 0);
console.log('deaths', died.length, 'mean age', (died.reduce((s, p) => s + ageOf(g, p), 0) / died.length).toFixed(1));
const causes: Record<string, number> = {};
for (const p of died) causes[p.cause!] = (causes[p.cause!] ?? 0) + 1;
console.log(causes);
console.log('marriages', g.people.filter((p) => p.alive && p.spouse !== null).length / 2, 'exes', g.people.filter((p) => p.exes.length).length);
const ex = g.people.filter((p) => p.edu.records.some((r) => r.score !== null)).flatMap((p) => p.edu.records.filter((r) => r.score !== null).map((r) => r.score!));
console.log('exam mean', (ex.reduce((a, b) => a + b, 0) / ex.length).toFixed(1), 'fail', ((ex.filter((x) => x < 45).length / ex.length) * 100).toFixed(1) + '%');
console.log('markets', g.markets.filter((m) => m.settlement < 1).map((m) => `${m.sector}:${(m.demand / Math.max(1, m.supply)).toFixed(2)}@${m.price.toFixed(2)}`).join(' '));
console.log('save size', (JSON.stringify(g).length / 1e6).toFixed(1), 'MB', 'tick', ((performance.now() - t0) / (years * 52)).toFixed(1), 'ms');
const rich = g.households.filter((h) => !h.ended).sort((a, b) => b.fund - a.fund).slice(0, 4);
for (const h of rich) console.log('rich', h.name, Math.round(h.fund), 'income', Math.round(h.income), 'props', g.properties.filter((p) => h.members.includes(p.owner)).length, 'firms', g.businesses.filter((b) => b.closed === null && b.owners.some((o) => h.members.includes(o.owner))).map((b) => `${b.sector}:${Math.round(b.last.profit)}`).join(','), JSON.stringify(g.people[h.head].holdings));
