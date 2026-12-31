export const clamp = (v: number, lo = 0, hi = 100): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const sum = (list: readonly number[]): number => list.reduce((a, b) => a + b, 0);
/** Logistic squash: 0.5 at zero, steeper for larger k. */
export const logistic = (x: number, k = 1): number => 1 / (1 + Math.exp(-k * x));
export const roundTo = (v: number, step: number): number => Math.round(v / step) * step;
/** Round a price to something a person would quote. */
export const nice = (v: number): number =>
  v < 100 ? Math.round(v) : v < 1000 ? roundTo(v, 5) : v < 20000 ? roundTo(v, 50) : roundTo(v, 500);
export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
export const listText = (xs: string[]): string =>
  xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
export function removeFrom<T>(list: T[], item: T): boolean {
  const i = list.indexOf(item);
  if (i < 0) return false;
  list.splice(i, 1);
  return true;
}
