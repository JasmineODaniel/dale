/**
 * Everything that names the world. Nothing else in the code base spells out the country's name,
 * its people or its money, so renaming Dale to Amor (or anything else) is a change to this record,
 * or to the field on the new-game screen.
 */
export interface WorldConfig {
  country: string;
  /** What people from the country are called. */
  demonym: string;
  currency: { name: string; plural: string; symbol: string };
  startYear: number;
  /** Approximate number of residents to generate. */
  population: number;
}

export const DEFAULT_CONFIG: WorldConfig = {
  country: 'Dale',
  demonym: 'Dalen',
  currency: { name: 'luma', plural: 'lumas', symbol: 'Ł' },
  startYear: 2030,
  population: 1400,
};

export function makeConfig(over: Partial<WorldConfig> = {}): WorldConfig {
  const cfg = { ...DEFAULT_CONFIG, ...over, currency: { ...DEFAULT_CONFIG.currency, ...over.currency } };
  cfg.country = cfg.country.trim() || DEFAULT_CONFIG.country;
  if (over.country && !over.demonym && cfg.country !== DEFAULT_CONFIG.country) cfg.demonym = demonymOf(cfg.country);
  return cfg;
}

function demonymOf(country: string): string {
  if (/a$/i.test(country)) return `${country}n`;
  if (/[eiouy]$/i.test(country)) return `${country.replace(/[eiouy]$/i, '')}ian`;
  return `${country}ian`;
}
