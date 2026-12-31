import type { PropertyKind, SectorId, SkillId } from '../core/types';

export interface SectorDef {
  id: SectorId;
  name: string;
  /** What the firm sells, as a noun for one unit. */
  unit: string;
  /** Local firms compete for customers in their own settlement; the rest sell to the whole country. */
  local: boolean;
  unitPrice: number;
  /** Units one trained worker can produce or serve in a week. */
  output: number;
  /** Materials as a share of the unit price. */
  inputs: number;
  /** Stock is bought ahead and can run out. */
  stocked: boolean;
  premises: PropertyKind[];
  /** Cost to open the doors, before premises. */
  setup: number;
  elasticity: number;
  /** How hard the business cycle hits demand. */
  cyclical: number;
  skill: SkillId;
  firms: number;
  size: [number, number];
  /** Can it be started from home by a teenager or someone with no premises? */
  home: boolean;
}

const s = (id: SectorId, name: string, unit: string, local: boolean, unitPrice: number, output: number, inputs: number, stocked: boolean, premises: PropertyKind[], setup: number, elasticity: number, cyclical: number, skill: SkillId, firms: number, size: [number, number], home = false): SectorDef =>
  ({ id, name, unit, local, unitPrice, output: output * 0.84, inputs, stocked, premises, setup, elasticity, cyclical, skill, firms, size, home });

export const SECTORS: Record<SectorId, SectorDef> = {
  farming: s('farming', 'Farming', 'crates', false, 32, 42, 0.32, false, ['farm'], 24000, 0.6, 0.1, 'craft', 11, [2, 7]),
  food: s('food', 'Food and cafés', 'meals', true, 11, 125, 0.34, true, ['shop'], 9000, 1.3, 0.5, 'craft', 20, [2, 5], true),
  retail: s('retail', 'Shops', 'baskets', true, 26, 66, 0.44, true, ['shop'], 11000, 1.1, 0.4, 'business', 20, [2, 6], true),
  care: s('care', 'Personal services', 'appointments', true, 24, 52, 0.12, false, ['shop'], 5000, 1.2, 0.5, 'care', 11, [1, 4], true),
  repair: s('repair', 'Repairs and trades', 'jobs', true, 95, 15, 0.22, false, ['workshop', 'shop'], 7000, 0.8, 0.2, 'craft', 12, [1, 4], true),
  construction: s('construction', 'Construction', 'work days', false, 215, 8.6, 0.36, false, ['workshop', 'office'], 26000, 1, 1.4, 'craft', 9, [4, 9]),
  manufacturing: s('manufacturing', 'Manufacturing', 'pallets', false, 190, 11, 0.4, true, ['factory'], 60000, 1, 1.1, 'technical', 9, [6, 14]),
  transport: s('transport', 'Transport', 'loads', false, 74, 21, 0.28, false, ['workshop', 'office'], 22000, 0.9, 0.9, 'technical', 8, [3, 9]),
  technology: s('technology', 'Technology', 'project days', false, 410, 6.4, 0.12, false, ['office'], 15000, 1.1, 0.9, 'technical', 9, [3, 9], true),
  finance: s('finance', 'Finance', 'client files', false, 330, 8, 0.1, false, ['office'], 45000, 0.8, 1.2, 'numeracy', 7, [4, 9]),
  media: s('media', 'Media', 'commissions', false, 290, 7, 0.14, false, ['office'], 12000, 1.4, 1, 'creative', 6, [2, 6], true),
  energy: s('energy', 'Energy', 'megawatt hours', false, 140, 17, 0.4, false, ['factory', 'office'], 90000, 0.4, 0.3, 'technical', 3, [5, 9]),
  clinics: s('clinics', 'Private health', 'visits', true, 62, 27, 0.18, false, ['shop', 'office'], 30000, 0.7, 0.2, 'care', 8, [2, 5]),
  law: s('law', 'Law', 'case days', false, 380, 7, 0.06, false, ['office'], 20000, 0.7, 0.4, 'language', 5, [2, 6]),
  public: s('public', 'Public service', 'services', true, 1, 1, 0, false, ['civic'], 0, 0, 0, 'leadership', 0, [0, 0]),
};
export const PRIVATE_SECTORS = (Object.keys(SECTORS) as SectorId[]).filter((k) => k !== 'public');
