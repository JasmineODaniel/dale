import type { InstitutionKind, SectorId, Tier } from '../core/types';

export interface DistrictSeed {
  name: string;
  tier: Tier;
  civic: InstitutionKind[];
  /** Share of the country's households that start here. */
  weight: number;
}
export interface SettlementSeed {
  name: string;
  kind: 'city' | 'town' | 'village';
  x: number;
  y: number;
  blurb: string;
  specialty: SectorId;
  districts: DistrictSeed[];
}

/** An invented country: a western coast, a river plain, and hills in the north-east. */
export const GEOGRAPHY: SettlementSeed[] = [
  {
    name: 'Merrin', kind: 'city', x: 48, y: 46, specialty: 'finance',
    blurb: 'The capital. Ministries, banks and the longest queues in the country.',
    districts: [
      { name: 'Merrin Central', tier: 'commercial', civic: ['council', 'bank', 'university', 'cinema', 'library', 'station'], weight: 2 },
      { name: 'Highcourt', tier: 'wealthy', civic: ['primary', 'secondary', 'clinic'], weight: 5 },
      { name: 'Linden Park', tier: 'middle', civic: ['primary', 'secondary', 'library'], weight: 7 },
      { name: 'Copperfield', tier: 'average', civic: ['primary', 'secondary', 'hospital', 'market'], weight: 9 },
      { name: 'The Sidings', tier: 'low', civic: ['primary', 'secondary', 'police', 'vocational'], weight: 8 },
    ],
  },
  {
    name: 'Port Sable', kind: 'city', x: 17, y: 58, specialty: 'transport',
    blurb: 'Cranes, ferries and salt air. Fortunes arrive and leave by sea.',
    districts: [
      { name: 'Harbour Quarter', tier: 'commercial', civic: ['bank', 'market', 'cinema', 'station'], weight: 2 },
      { name: 'Gull Heights', tier: 'wealthy', civic: ['primary', 'secondary', 'clinic'], weight: 4 },
      { name: 'Fennick', tier: 'middle', civic: ['primary', 'library'], weight: 5 },
      { name: 'Saltmarket', tier: 'average', civic: ['primary', 'secondary', 'hospital', 'council'], weight: 8 },
      { name: 'Dockside', tier: 'low', civic: ['primary', 'police', 'vocational'], weight: 7 },
    ],
  },
  {
    name: 'Vantry', kind: 'city', x: 66, y: 74, specialty: 'technology',
    blurb: 'An old university town that woke up one morning full of start-ups.',
    districts: [
      { name: 'Vantry Exchange', tier: 'commercial', civic: ['university', 'bank', 'cinema', 'station'], weight: 2 },
      { name: 'Orchard Hill', tier: 'middle', civic: ['primary', 'secondary', 'clinic', 'library'], weight: 7 },
      { name: 'Millrace', tier: 'average', civic: ['primary', 'secondary', 'hospital', 'council'], weight: 8 },
      { name: 'Canal End', tier: 'low', civic: ['primary', 'police', 'market'], weight: 6 },
    ],
  },
  {
    name: 'Tolm', kind: 'town', x: 38, y: 21, specialty: 'manufacturing',
    blurb: 'A works town. When the foundry coughs, everyone feels it.',
    districts: [
      { name: 'Tolm Old Town', tier: 'average', civic: ['primary', 'secondary', 'clinic', 'council', 'bank'], weight: 6 },
      { name: 'Foundry Rows', tier: 'low', civic: ['primary', 'vocational', 'police', 'market'], weight: 5 },
    ],
  },
  {
    name: 'Quillan', kind: 'town', x: 33, y: 80, specialty: 'food',
    blurb: 'Market gardens, a famous Saturday market and very strong opinions about cheese.',
    districts: [
      { name: 'Quillan Green', tier: 'average', civic: ['primary', 'secondary', 'clinic', 'market', 'police'], weight: 6 },
      { name: 'Eastmeadow', tier: 'middle', civic: ['primary', 'library', 'bank'], weight: 4 },
    ],
  },
  {
    name: 'Hazelreach', kind: 'village', x: 60, y: 27, specialty: 'farming',
    blurb: 'Sheep, stone walls and one bus a day.',
    districts: [{ name: 'Hazelreach', tier: 'rural', civic: ['primary', 'clinic', 'market'], weight: 4 }],
  },
  {
    name: 'Brack Fen', kind: 'village', x: 15, y: 32, specialty: 'farming',
    blurb: 'Reed beds and flat fields. Floods some winters.',
    districts: [{ name: 'Brack Fen', tier: 'rural', civic: ['primary', 'clinic', 'market'], weight: 3 }],
  },
  {
    name: 'Upper Corrie', kind: 'village', x: 82, y: 38, specialty: 'energy',
    blurb: 'Hill country. The dam pays for everything here.',
    districts: [{ name: 'Upper Corrie', tier: 'rural', civic: ['primary', 'secondary', 'clinic'], weight: 3 }],
  },
];

export interface TierInfo {
  label: string;
  price: number;
  safety: number;
  development: number;
  school: number;
  /** Mix of homes to build, by weight. */
  homes: [('cottage' | 'terrace' | 'house' | 'villa' | 'apartments'), number][];
  shops: number;
  land: number;
}

export const TIERS: Record<Tier, TierInfo> = {
  wealthy: { label: 'Wealthy', price: 2.6, safety: 90, development: 90, school: 84, homes: [['villa', 8], ['house', 2]], shops: 2, land: 3 },
  middle: { label: 'Middle class', price: 1.45, safety: 78, development: 74, school: 70, homes: [['house', 8], ['terrace', 2], ['apartments', 1]], shops: 4, land: 5 },
  average: { label: 'Average income', price: 0.95, safety: 62, development: 56, school: 57, homes: [['terrace', 6], ['house', 3], ['apartments', 2]], shops: 5, land: 5 },
  low: { label: 'Low income', price: 0.58, safety: 40, development: 33, school: 42, homes: [['terrace', 5], ['apartments', 5]], shops: 5, land: 7 },
  rural: { label: 'Rural', price: 0.55, safety: 80, development: 36, school: 50, homes: [['cottage', 8], ['house', 2]], shops: 4, land: 8 },
  commercial: { label: 'Commercial', price: 1.7, safety: 60, development: 72, school: 60, homes: [['apartments', 1]], shops: 24, land: 4 },
};

/** Posts in each kind of public institution at the starting population. */
export const INSTITUTION_STAFF: Record<InstitutionKind, number> = {
  primary: 2, secondary: 4, vocational: 3, university: 6, hospital: 8, clinic: 2, police: 3, council: 4, bank: 2, market: 1, cinema: 1, station: 1, library: 1,
};
