import { STATE, type GameState, type Id, type Property, type PropertyKind } from '../core/types';
import { nice } from '../core/util';

const BASE: Record<PropertyKind, number> = {
  cottage: 98000, terrace: 122000, house: 205000, villa: 400000, apartments: 78000, farm: 230000,
  shop: 150000, office: 240000, workshop: 150000, factory: 430000, land: 46000, civic: 600000,
};
export const PROPERTY_NAMES: Record<PropertyKind, string> = {
  cottage: 'Cottage', terrace: 'Terraced house', house: 'Detached house', villa: 'Villa', apartments: 'Apartment block', farm: 'Farm',
  shop: 'Shop', office: 'Office', workshop: 'Workshop', factory: 'Factory', land: 'Building plot', civic: 'Public building',
};
export const RESIDENTIAL: PropertyKind[] = ['cottage', 'terrace', 'house', 'villa', 'apartments'];
export const COMMERCIAL: PropertyKind[] = ['shop', 'office', 'workshop', 'factory', 'farm'];
export const isHome = (p: Property): boolean => RESIDENTIAL.includes(p.kind);

/** Market value of the whole building, from what it is, where it is, its upkeep and the economy. */
export function valueOf(g: GameState, p: Property): number {
  const d = g.districts[p.district];
  const area = p.kind === 'land' ? (p.w * p.d) / 6 : 1;
  const units = p.kind === 'apartments' ? p.units : 1;
  return BASE[p.kind] * area * units * d.priceIndex * (0.68 + p.level * 0.16) * (0.55 + p.condition / 200) * g.economy.propertyIndex;
}

/** Fair weekly rent for one unit. */
export function fairRent(g: GameState, p: Property): number {
  if (p.kind === 'land') return 0;
  const perUnit = valueOf(g, p) / (p.kind === 'apartments' ? p.units : 1);
  const rate = isHome(p) ? 0.056 : p.kind === 'farm' ? 0.045 : 0.058;
  return Math.max(12, Math.round((perUnit * rate) / 52 * streetPower(g, p)));
}

/**
 * Owning much of one street block gives a landlord pricing power there, in the spirit of a
 * completed colour set. Half the lots add 10 per cent, all of them 25.
 */
export function blockShare(g: GameState, p: Property, owner: Id = p.owner): number {
  if (owner < 0) return 0;
  const lots = g.districts[p.district].properties.map((i) => g.properties[i]).filter((q) => q.block === p.block && q.owner !== STATE);
  return lots.filter((q) => q.owner === owner).length / Math.max(1, lots.length);
}
function streetPower(g: GameState, p: Property): number {
  const s = blockShare(g, p);
  return s >= 1 ? 1.25 : s >= 0.5 ? 1.1 : 1;
}

export const askingPrice = (g: GameState, p: Property): number => nice(p.ask ?? valueOf(g, p) * 1.04);

/** What each kind of building can be turned into, with cost as a share of finished value. */
export interface Project {
  to: PropertyKind;
  units: number;
  level: number;
  label: string;
  cost: number;
  weeks: number;
}
export function projectsFor(g: GameState, p: Property): Project[] {
  const out: Project[] = [];
  const costOf = (to: PropertyKind, units: number, level: number): number => {
    const after = valueOf(g, { ...p, kind: to, units, level, condition: 100 });
    return nice(Math.max(4000, (after - valueOf(g, { ...p, kind: 'land' })) * 0.72));
  };
  const add = (to: PropertyKind, units: number, label: string, weeks: number): void => void out.push({ to, units, level: 2, label, cost: costOf(to, units, 2), weeks });
  if (p.kind === 'land') {
    add('terrace', 1, 'Build a terraced house', 16);
    add('house', 1, 'Build a detached house', 22);
    add('apartments', 4, 'Build a four-flat block', 34);
    add('shop', 1, 'Build a shop', 18);
    add('workshop', 1, 'Build a workshop', 16);
    add('office', 1, 'Build an office', 26);
    return out;
  }
  if (p.kind === 'civic') return out;
  if (p.level < 5) {
    const after = valueOf(g, { ...p, level: p.level + 1, condition: 100 });
    out.push({ to: p.kind, units: p.units, level: p.level + 1, label: 'Refurbish to a higher standard', cost: nice(Math.max(1500, (after - valueOf(g, p)) * 0.78)), weeks: 8 });
  }
  if (p.kind === 'apartments' && p.units < 10) {
    const after = valueOf(g, { ...p, units: p.units + 2 });
    out.push({ to: p.kind, units: p.units + 2, level: p.level, label: 'Add a floor (two flats)', cost: nice((after - valueOf(g, p)) * 0.76), weeks: 20 });
  }
  return out;
}
