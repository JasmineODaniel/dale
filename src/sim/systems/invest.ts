import type { Business, GameState, Person } from '../core/types';
import { earn, spend } from './finance';

/** Share of a listed company that ordinary people can hold between them. */
const FREE_FLOAT = 0.7;
const FEE = 0.006;

export const heldShares = (g: GameState, b: Business): number => g.people.reduce((s, p) => s + (p.alive ? p.holdings[b.id] ?? 0 : 0), 0);
export const sharesForSale = (g: GameState, b: Business): number => Math.max(0, b.shares * FREE_FLOAT - heldShares(g, b));

/** Buy up to `n` shares, limited by what is for sale. Returns how many were bought. */
export function buyShares(g: GameState, p: Person, b: Business, n: number): number {
  const take = Math.min(Math.floor(n), Math.floor(sharesForSale(g, b)));
  if (take <= 0 || b.sharePrice <= 0) return 0;
  if (!spend(g, p, take * b.sharePrice * (1 + FEE), 'Shares bought')) return 0;
  p.holdings[b.id] = (p.holdings[b.id] ?? 0) + take;
  // Large orders move the price against the buyer.
  b.sharePrice *= 1 + (take / b.shares) * 0.5;
  return take;
}

export function sellShares(g: GameState, p: Person, b: Business, n: number): number {
  const have = p.holdings[b.id] ?? 0;
  const give = Math.min(n, have);
  if (give <= 0) return 0;
  earn(g, p, give * b.sharePrice * (1 - FEE), 'Shares sold', false);
  b.sharePrice *= 1 - (give / b.shares) * 0.4;
  if (have - give < 0.01) delete p.holdings[b.id];
  else p.holdings[b.id] = have - give;
  return give;
}
