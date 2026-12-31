import type { GameState, Person } from '../core/types';
import { chance, pick } from '../core/rng';
import { clamp } from '../core/util';
import { ageOf, homeOf } from '../core/query';
import { ROLE } from '../data/roles';
import { leaveJob } from './employment';
import { BONDS } from './finance';
import { decideTreatment, healthStep } from './health';
import { buyShares, sellShares } from './invest';
import { familyHelp, leaveNest, loveLife, mingle } from './relationships';

/**
 * The lives of everyone nobody is playing. Each person is dealt with once a month, a quarter of the
 * country every week, so the cost of a tick stays flat.
 */
export function independentLives(g: GameState): void {
  const n = g.people.length;
  for (let i = g.week % 4; i < n; i += 4) {
    const p = g.people[i];
    if (!p.alive) continue;
    if (p.player === null) {
      healthStep(g, p, 4);
      if (!p.alive) continue;
      if (p.missing) continue;
      decideTreatment(g, p, homeOf(g, p));
      if (!p.alive) continue;
      mingle(g, p);
      if (ageOf(g, p) >= 17) {
        loveLife(g, p);
        leaveNest(g, p);
        familyHelp(g, p);
        ambitions(g, p);
      }
    }
  }
}

/** Work and money decisions that follow from what someone wants out of life. */
function ambitions(g: GameState, p: Person): void {
  const h = homeOf(g, p);
  const w = g.economy.wageIndex;
  if (p.job) {
    const r = ROLE[p.job.role];
    // Worn down for long enough, people walk away, sooner if they can afford to.
    if (p.health.stress > 78 && p.health.mind < 38 && chance(g, 0.04 + (h.fund > 8000 * w ? 0.05 : 0))) {
      leaveJob(g, p);
      p.diary.push({ week: g.week, text: `${p.first} walked out of a job as ${r.title.toLowerCase()}.`, tone: 'bad' });
    }
    if (p.traits.ambition > 60) p.skills[r.skill] = clamp(p.skills[r.skill] + 0.12);
  }
  p.health.insured = h.fund > 4000 * w && p.traits.discipline > 35;
  // Savers put some of what they do not need into shares and bonds, and sell when squeezed.
  if (h.head === p.id) {
    if (h.fund > 30000 * w && chance(g, 0.12)) {
      const amount = h.fund * 0.12;
      const listed = g.businesses.filter((b) => b.listed && b.closed === null);
      if (p.traits.nerve > 50 && listed.length) {
        const b = pick(g, listed);
        buyShares(g, p, b, amount / b.sharePrice);
      } else {
        h.fund -= amount;
        p.holdings[BONDS] = (p.holdings[BONDS] ?? 0) + amount;
      }
    } else if (h.fund < 800 * w || h.arrears > 0) {
      for (const [id, n] of Object.entries(p.holdings)) {
        const k = Number(id);
        if (k === BONDS) {
          h.fund += n;
          delete p.holdings[k];
        } else sellShares(g, p, g.businesses[k], n);
      }
    }
  }
}
