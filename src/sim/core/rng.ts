/** Seeded randomness. The generator's state lives in the game state, so saves resume exactly. */
export interface HasRng {
  rng: number;
}

/** Uniform number in [0, 1). mulberry32. */
export function rnd(g: HasRng): number {
  g.rng = (g.rng + 0x6d2b79f5) | 0;
  let t = g.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const chance = (g: HasRng, p: number): boolean => rnd(g) < p;

/** Integer in [a, b], inclusive. */
export const rint = (g: HasRng, a: number, b: number): number => a + Math.floor(rnd(g) * (b - a + 1));

export const range = (g: HasRng, a: number, b: number): number => a + rnd(g) * (b - a);

/** Normal variate; the sum of three uniforms is close enough and cheap. */
export const gauss = (g: HasRng, mean: number, sd: number): number =>
  mean + sd * (rnd(g) + rnd(g) + rnd(g) - 1.5) * 2;

export function pick<T>(g: HasRng, list: readonly T[]): T {
  return list[Math.floor(rnd(g) * list.length)];
}

export function pickWeighted<T>(g: HasRng, list: readonly T[], weight: (t: T) => number): T | undefined {
  let total = 0;
  const w = list.map((t) => {
    const v = Math.max(0, weight(t));
    total += v;
    return v;
  });
  if (total <= 0) return undefined;
  let r = rnd(g) * total;
  for (let i = 0; i < list.length; i++) {
    r -= w[i];
    if (r < 0) return list[i];
  }
  return list[list.length - 1];
}

export function shuffle<T>(g: HasRng, list: T[]): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rnd(g) * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h | 0;
}

/** Repeatable noise from integers, for details that should not consume the main sequence. */
export function noise(...n: number[]): number {
  let h = 374761393;
  for (const v of n) h = Math.imul(h ^ (v | 0), 668265263) ^ (h >>> 13);
  h = Math.imul(h ^ (h >>> 15), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
