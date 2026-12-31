import { describe, expect, it } from 'vitest';
import { dispatch } from '../src/sim/player/commands';
import { ageOf, commutable, homeOf, relationOf, settlementOf } from '../src/sim/core/query';
import { PUBLIC } from '../src/sim/core/types';
import { barrier, scholarshipOdds, studyFactors, weeklyGain } from '../src/sim/systems/education';
import { capacityOf, fitFor } from '../src/sim/systems/staffing';
import { firmValue, incomeTax, openLoan, weeklyPayment, worthOf } from '../src/sim/systems/finance';
import { beginTreatment, catchCondition } from '../src/sim/systems/health';
import { CONDITION } from '../src/sim/data/conditions';
import { die, heirsOf } from '../src/sim/systems/lifecycle';
import { fairRent, isHome, valueOf } from '../src/sim/systems/valuation';
import { kidnap } from '../src/sim/systems/crime';
import { ROLE, ROLES } from '../src/sim/data/roles';
import { SECTORS } from '../src/sim/data/sectors';
import { interactions } from '../src/sim/player/actions/social';
import { play, run, world } from './helpers';

const adult = (_: unknown, a: number): boolean => a >= 28 && a < 45;

describe('education', () => {
  it('rewards a better school, a supportive home and good health', () => {
    const g = world();
    const { me } = play(g, (p, a) => a === 14 && p.edu.now?.stage === 'secondary');
    const base = weeklyGain(studyFactors(g, me));
    me.health.stress = 95;
    me.health.mind = 20;
    expect(weeklyGain(studyFactors(g, me))).toBeLessThan(base);
  });
  it('keeps people out of courses they have not qualified for', () => {
    const g = world();
    const { me } = play(g, (p, a) => a === 20 && p.edu.now === null);
    const uni = g.institutions.find((i) => i.kind === 'university')!;
    me.edu.level = 1;
    expect(barrier(g, me, uni, 'university', 'medicine')).toContain('secondary certificate');
    me.edu.level = 2;
    me.edu.leavingScore = 70;
    expect(barrier(g, me, uni, 'university', 'medicine')).toContain('marks');
    me.edu.leavingScore = 95;
    expect(barrier(g, me, uni, 'university', 'medicine')).toBeNull();
  });
  it('favours good marks and low income for scholarships', () => {
    const g = world();
    const { me } = play(g, (p, a) => a === 15 && p.edu.now !== null);
    me.edu.lastScore = 90;
    homeOf(g, me).income = 200;
    const poor = scholarshipOdds(g, me);
    homeOf(g, me).income = 9000;
    expect(poor).toBeGreaterThan(scholarshipOdds(g, me));
    me.edu.lastScore = 50;
    expect(scholarshipOdds(g, me)).toBe(0);
  });
  it('puts qualified people ahead for skilled jobs', () => {
    const g = world();
    const { me } = play(g, adult);
    const doctor = ROLE.doctor;
    me.skills.care = 60;
    me.edu.level = 2;
    const before = fitFor(g, me, doctor);
    me.edu.level = 4;
    me.edu.field = 'medicine';
    expect(fitFor(g, me, doctor)).toBeGreaterThan(before * 1.8);
  });
});

describe('money', () => {
  it('taxes higher earners at a higher average rate', () => {
    const g = world();
    expect(incomeTax(g, 150)).toBe(0);
    expect(incomeTax(g, 3000) / 3000).toBeGreaterThan(incomeTax(g, 600) / 600);
  });
  it('sets repayments that clear a loan on time', () => {
    let owed = 10000;
    const pay = weeklyPayment(owed, 0.1, 156);
    for (let i = 0; i < 156; i++) owed = owed * (1 + 0.1 / 52) - pay;
    expect(owed).toBeCloseTo(0, 4);
  });
  it('repossesses a home when the mortgage goes unpaid', () => {
    const g = world();
    const { me } = play(g, (p, a) => adult(p, a) && homeOf(g, p).tenure === 'rent' && homeOf(g, p).members.length === 1);
    const p = g.properties.find((x) => isHome(x) && x.owner === -2 && x.tenants.length === 0)!;
    p.owner = me.id;
    openLoan(g, me, 'mortgage', valueOf(g, p) * 0.8, 1300, { property: p.id });
    me.job && dispatch(g, 0, { type: 'job.resign' });
    me.cash = me.savings = 0;
    const credit = me.credit;
    for (let i = 0; i < 20; i++) {
      me.cash = Math.min(me.cash, 0);
      run(g, 1);
    }
    expect(p.owner).not.toBe(me.id);
    expect(me.credit).toBeLessThan(credit);
  });
  it('never lets a player spend money they do not have', () => {
    const g = world();
    const { me } = play(g, adult);
    me.cash = 10;
    me.savings = 0;
    expect(dispatch(g, 0, { type: 'bank.save', amount: 500 }).ok).toBe(false);
    expect(dispatch(g, 0, { type: 'property.buy', property: g.properties.find((p) => p.kind === 'land' && p.owner === -2)!.id, offer: 50000, mortgage: false }).ok).toBe(false);
    expect(dispatch(g, 0, { type: 'bank.save', amount: Number.NaN }).ok).toBe(false);
    expect(me.cash).toBe(10);
  });
  it('conserves money and shares when trading on the exchange', () => {
    const g = world();
    const { me } = play(g, adult);
    me.cash = 20000;
    const b = g.businesses.find((x) => x.listed)!;
    expect(b.owners[0].owner).toBe(PUBLIC);
    const before = worthOf(g, me).total;
    expect(dispatch(g, 0, { type: 'bank.shares', firm: b.id, amount: 100 }).ok).toBe(true);
    expect(me.holdings[b.id]).toBe(100);
    expect(worthOf(g, me).total).toBeLessThanOrEqual(before);
    dispatch(g, 0, { type: 'bank.shares', firm: b.id, amount: -100 });
    expect(me.holdings[b.id]).toBeUndefined();
  });
});

describe('business', () => {
  const open = () => {
    const g = world();
    const { me, pl } = play(g, (p, a) => adult(p, a) && !g.businesses.some((b) => b.manager === p.id));
    me.cash = 90000;
    pl.hoursLeft = 40;
    const lot = g.properties.find((p) => p.kind === 'shop' && p.business === null && commutable(g, g.districts[p.district].settlement, settlementOf(g, me).id));
    const r = dispatch(g, 0, { type: 'firm.start', sector: 'food', property: lot?.id ?? null, name: 'Test Kitchen', extra: 10000 });
    expect(r.ok, r.text).toBe(true);
    return { g, me, pl, b: g.businesses[g.businesses.length - 1] };
  };
  it('opens, trades and keeps its money apart from the owner’s', () => {
    const { g, me, b } = open();
    const cash = me.cash;
    expect(b.cash).toBeGreaterThan(10000);
    run(g, 6);
    expect(b.last.revenue).toBeGreaterThan(0);
    expect(b.history.length).toBe(6);
    expect(Math.abs(me.cash + me.savings - cash)).toBeLessThan(6000);
  });
  it('loses customers when it overcharges', () => {
    const sold = (price: number): number => {
      const { g, b } = open();
      dispatch(g, 0, { type: 'firm.set', firm: b.id, key: 'price', value: price });
      run(g, 4);
      return b.last.sold / Math.max(1, capacityOf(g, b, 20));
    };
    expect(sold(1.7)).toBeLessThan(sold(0.9));
  });
  it('goes under when it cannot pay its way, and the owner’s credit suffers', () => {
    const { g, me, b } = open();
    const credit = me.credit;
    b.marketing = 5000;
    b.cash = 0;
    run(g, 14);
    expect(b.closed).not.toBeNull();
    expect(me.credit).toBeLessThan(credit);
  });
  it('hands over the firm when the owner sells the last of it', () => {
    const { g, b } = open();
    expect(firmValue(g, b.id)).toBeGreaterThan(0);
    expect(dispatch(g, 0, { type: 'firm.close', firm: b.id }).ok).toBe(true);
    expect(b.closed).toBe(g.week);
    expect(dispatch(g, 0, { type: 'firm.upgrade', firm: b.id }).ok).toBe(false);
  });
});

describe('property', () => {
  it('raises rents for an owner who completes a block', () => {
    const g = world();
    const p = g.properties.find((x) => x.kind === 'terrace')!;
    const alone = fairRent(g, { ...p, owner: -2 });
    const { me } = play(g, adult);
    for (const i of g.districts[p.district].properties) if (g.properties[i].block === p.block && g.properties[i].owner !== -1) g.properties[i].owner = me.id;
    expect(fairRent(g, p)).toBeGreaterThan(alone * 1.2);
  });
  it('builds on land over time and then lets it', () => {
    const g = world();
    const { me } = play(g, adult);
    me.cash = 900000;
    const plot = g.properties.find((p) => p.kind === 'land' && p.owner === -2 && g.districts[p.district].tier === 'average')!;
    plot.owner = me.id;
    expect(dispatch(g, 0, { type: 'property.develop', property: plot.id, project: 0 }).ok).toBe(true);
    expect(plot.works).not.toBeNull();
    run(g, 17);
    expect(plot.kind).toBe('terrace');
    dispatch(g, 0, { type: 'property.rent', property: plot.id, rent: 20 });
    run(g, 60);
    expect(plot.tenants.length).toBe(1);
  });
});

describe('health', () => {
  it('gets worse without treatment and usually better with it', () => {
    const outcome = (treat: boolean): number => {
      let ill = 0;
      for (let i = 0; i < 8; i++) {
        const g = world();
        g.rng += i * 7919;
        const { me, pl } = play(g, (p, a) => a >= 25 + i && a < 45);
        me.cash = 50000;
        me.health.conditions = [];
        const c = catchCondition(g, me, 'chest', 40);
        c.refused = true;
        pl.cooldown['ill:chest'] = 1e6;
        if (treat) beginTreatment(g, me, c, CONDITION.chest.treatments[0], me, false);
        run(g, 8);
        const now = me.health.conditions.find((x) => x.def === 'chest');
        ill += now ? now.severity : 0;
      }
      return ill / 8;
    };
    expect(outcome(false)).toBeGreaterThan(45);
    expect(outcome(true)).toBeLessThan(25);
  });
});

describe('family and crisis', () => {
  it('passes an estate to a spouse first, then to children', () => {
    const g = world();
    const p = g.people.find((x) => x.alive && x.spouse !== null && x.children.some((c) => g.people[c].alive))!;
    expect(heirsOf(g, p)[0].id).toBe(p.spouse);
    const s = g.people[p.spouse!];
    die(g, s, 'a test');
    expect(p.spouse).toBeNull();
    expect(p.children).toContain(heirsOf(g, p)[0].id);
  });
  it('brings a kidnapping to the family, and always to some kind of end', () => {
    const g = world();
    const { pl } = play(g, (p, a) => adult(p, a) && g.households[p.household].head === p.id && p.children.some((c) => g.people[c].alive && g.people[c].household === p.household && ageOf(g, g.people[c]) < 16));
    const child = g.people[g.people[pl.person].children.find((c) => g.people[c].alive && ageOf(g, g.people[c]) < 16)!];
    const k = kidnap(g, child);
    expect(child.missing).toBe(true);
    run(g, 3);
    expect(pl.events.some((e) => e.def === 'kidnap') || k.status !== 'open').toBe(true);
    run(g, 120);
    expect(k.status).not.toBe('open');
  });
  it('charges time for company and only offers what makes sense', () => {
    const g = world();
    const { me, pl } = play(g, (p, a) => a === 14 && p.parents.some((i) => g.people[i].alive));
    const mum = g.people[me.parents.find((i) => g.people[i].alive)!];
    const list = interactions({ g, pl, me }, mum).map((i) => i.id);
    expect(list).toContain('chat');
    for (const never of ['flirt', 'askout', 'propose']) expect(list).not.toContain(never);
    const hours = pl.hoursLeft;
    expect(dispatch(g, 0, { type: 'interact', person: mum.id, kind: 'chat' }).ok).toBe(true);
    expect(pl.hoursLeft).toBe(hours - 1);
    expect(relationOf(g, me.id, mum.id)!.last).toBe(g.week);
  });
  it('never pairs teenagers with adults', () => {
    const g = world();
    const { me, pl } = play(g, (_p, a) => a === 17);
    for (const q of g.people) {
      if (!q.alive || q.id === me.id || ageOf(g, q) < 18) continue;
      expect(interactions({ g, pl, me }, q).some((i) => i.id === 'askout' || i.id === 'flirt')).toBe(false);
    }
  });
});

describe('data', () => {
  it('has a way into every career track, and a workplace for every role', () => {
    for (const t of new Set(ROLES.map((r) => r.track))) expect(ROLES.some((r) => r.track === t && r.rung === 0), t).toBe(true);
    for (const r of ROLES) expect(r.sectors.every((s) => SECTORS[s]) && (!r.sectors.includes('public') || !!r.at?.length), r.id).toBe(true);
  });
});
