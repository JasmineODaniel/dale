import { STATE, type Id } from '../../core/types';
import { chance } from '../../core/rng';
import { clamp, nice } from '../../core/util';
import { ageOf, commutable, districtOfHousehold, familyOf, homeOf, money } from '../../core/query';
import { charge, creditLimit, funds, openLoan } from '../../systems/finance';
import { addressOf, convey, DEPOSIT, offerOdds } from '../../systems/property';
import { freeUnits, newHome, runsHome, settleIn } from '../../systems/household';
import { fairRent, isHome, projectsFor, valueOf } from '../../systems/valuation';
import { bond } from '../../events/kit';
import { ctx } from '../../events/engine';
import { done, no, NO_TIME, useHours, type Act, type Result } from './kit';

export function buyProperty(a: Act, id: Id, offer: number, mortgage: boolean): Result {
  const { g, me } = a;
  const p = g.properties[id];
  if (ageOf(g, me) < 18) return no('You have to be 18 to own property.');
  if (!p || p.kind === 'civic' || p.owner === STATE) return no('The state is not selling that.');
  if (p.owner === me.id) return no('You already own it.');
  if (p.works) return no('It is a building site. Wait until the work is finished.');
  const deposit = mortgage ? offer * DEPOSIT : offer;
  const fees = offer * 0.02;
  if (offer <= 0 || funds(g, me) < deposit + fees) return no(`You need ${money(g, deposit + fees)} in hand, including fees.`);
  if (mortgage && creditLimit(g, me, 'mortgage') < offer - deposit) return no(`The bank would lend you ${money(g, creditLimit(g, me, 'mortgage'))}, and you need ${money(g, offer - deposit)}.`);
  if (!useHours(a, 3)) return no(NO_TIME);
  if ((a.pl.cooldown[`offer:${id}`] ?? -99) > g.week - 3) return no('They have only just heard from you. Give it a few weeks.');
  if (!chance(g, offerOdds(g, me, p, offer))) {
    a.pl.cooldown[`offer:${id}`] = g.week;
    return done(`Your offer of ${money(g, offer)} was turned down.`);
  }
  charge(g, me, deposit + fees, 'Property bought');
  convey(g, p, me.id, offer);
  if (mortgage) openLoan(g, me, 'mortgage', offer - deposit, 1300, { property: id });
  return done(`${addressOf(g, p)} is yours for ${money(g, offer)}.${mortgage ? ` You owe the bank ${money(g, offer - deposit)}.` : ''}`);
}

export function listProperty(a: Act, id: Id, ask: number | null): Result {
  const p = a.g.properties[id];
  if (p?.owner !== a.me.id) return no('You do not own that.');
  p.ask = ask === null ? null : Math.max(1000, nice(ask));
  return done(p.ask === null ? 'You took it off the market.' : `It is on the market for ${money(a.g, p.ask)}.`);
}

export function setRent(a: Act, id: Id, rent: number): Result {
  const p = a.g.properties[id];
  if (p?.owner !== a.me.id) return no('You do not own that.');
  p.rent = Math.max(0, Math.round(rent));
  const fair = fairRent(a.g, p);
  return done(`Rent set at ${money(a.g, p.rent)} a week. ${p.rent > fair * 1.1 ? 'That is above what the street will bear.' : p.rent < fair * 0.85 ? 'That is a bargain, and tenants will stay.' : 'That is about right for the street.'}`);
}

export function renovate(a: Act, id: Id): Result {
  const p = a.g.properties[id];
  if (p?.owner !== a.me.id || p.kind === 'land') return no('You do not own a building there.');
  const cost = repairCost(a, id);
  if (p.condition > 96) return no('It is in excellent repair already.');
  if (funds(a.g, a.me) < cost) return no(`You need ${money(a.g, cost)}.`);
  charge(a.g, a.me, cost, 'Repairs');
  p.condition = 100;
  return done('Painted, plumbed and rewired.');
}
export const repairCost = (a: Act, id: Id): number => {
  const p = a.g.properties[id];
  return nice(Math.max(100, valueOf(a.g, p) * ((100 - p.condition) / 100) * 0.16));
};

export function develop(a: Act, id: Id, index: number): Result {
  const { g, me } = a;
  const p = g.properties[id];
  if (p?.owner !== me.id) return no('You do not own that.');
  if (p.works) return no('Work is already under way.');
  const plan = projectsFor(g, p)[index];
  if (!plan) return no('That cannot be built here.');
  if (p.tenants.length && plan.to !== p.kind) return no('Somebody lives there.');
  if (funds(g, me) < plan.cost) return no(`You need ${money(g, plan.cost)}.`);
  charge(g, me, plan.cost, 'Building work');
  p.works = { weeks: plan.weeks, to: plan.to, units: plan.units, level: plan.level };
  return done(`Work has started. It should take about ${plan.weeks} weeks.`);
}

/** Move somewhere else: into your own property, or a rental. Leaves the family home if you live in one. */
export function moveHome(a: Act, id: Id): Result {
  const { g, me } = a;
  const p = g.properties[id];
  const age = ageOf(g, me);
  if (age < 18) return no('You have to be 18 to live on your own.');
  if (!p || !isHome(p)) return no('Nobody can live there.');
  if (freeUnits(g, id) < 1) return no('It is occupied.');
  const own = p.owner === me.id;
  const rent = p.rent || fairRent(g, p);
  if (!own && p.owner >= 0 && p.ask !== null) return no('It is for sale, not to let.');
  const up = own ? 0 : rent * 4;
  if (funds(g, me) < up) return no(`You need four weeks’ rent up front: ${money(g, up)}.`);
  let h = homeOf(g, me);
  const was = districtOfHousehold(g, h);
  if (!runsHome(g, me)) {
    h = newHome(g, me, true);
    for (const q of familyOf(g, homeOf(g, me))) if (q.id !== me.id) bond(ctx(g, a.pl), q.id, -2);
    a.pl.keep = 0;
  }
  if (up) charge(g, me, up, 'Deposit on a home');
  settleIn(g, h, id, own ? 'own' : 'rent');
  const now = g.districts[p.district];
  let note = '';
  for (const q of familyOf(g, h)) {
    if (q.job && !commutable(g, g.businesses[q.job.business].settlement, now.settlement)) {
      g.businesses[q.job.business].staff = g.businesses[q.job.business].staff.filter((x) => x !== q.id);
      q.job = null;
      note += q.id === me.id ? ' It is too far to keep your job.' : ` ${q.first} had to give up a job.`;
    }
  }
  if (now.settlement !== was.settlement) me.health.stress = clamp(me.health.stress + 6);
  return done(`You have moved to ${now.name}.${note}`);
}

export function setLifestyle(a: Act, level: number): Result {
  if (!runsHome(a.g, a.me)) return no('It is not your household to run.');
  homeOf(a.g, a.me).lifestyle = clamp(level, 0.62, 5);
  return done('You have changed how the household lives.');
}

export function setKeep(a: Act, amount: number): Result {
  if (runsHome(a.g, a.me)) return no('You run your own household.');
  a.pl.keep = Math.max(0, Math.round(amount));
  return done(a.pl.keep ? `You will pay ${money(a.g, a.pl.keep)} a week towards the house.` : 'You have stopped paying board.');
}
