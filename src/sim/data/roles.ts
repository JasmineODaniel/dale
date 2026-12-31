import type { Aptitude, EduLevel, FieldId, InstitutionKind, SectorId, SkillId } from '../core/types';

export interface RoleDef {
  id: string;
  title: string;
  track: string;
  rung: number;
  /** Where the role exists: private sectors, or public institutions by kind. */
  sectors: SectorId[];
  at?: InstitutionKind[];
  edu: EduLevel;
  field?: FieldId[];
  skill: SkillId;
  need: number;
  apt: Aptitude;
  /** Years in the track expected before taking this rung. */
  years: number;
  wage: number;
  stress: number;
  hazard: number;
  /** Relative number of these roles in a firm. */
  mix: number;
}

type Opt = Partial<Pick<RoleDef, 'at' | 'field' | 'stress' | 'hazard' | 'mix'>>;
const r = (id: string, title: string, track: string, rung: number, sectors: SectorId[], edu: EduLevel, skill: SkillId, need: number, apt: Aptitude, years: number, wage: number, o: Opt = {}): RoleDef =>
  ({ id, title, track, rung, sectors, edu, skill, need, apt, years, wage, stress: 3, hazard: 0.1, mix: 1, ...o });

const P: SectorId[] = ['public'];
const SCHOOLS: InstitutionKind[] = ['primary', 'secondary', 'vocational', 'university'];

export const ROLES: RoleDef[] = [
  // Service and sales
  r('shop1', 'Shop assistant', 'sales', 0, ['retail', 'clinics'], 0, 'business', 0, 'charm', 0, 330, { mix: 5 }),
  r('shop2', 'Shift supervisor', 'sales', 1, ['retail'], 1, 'business', 22, 'charm', 2, 450, { mix: 2 }),
  r('shop3', 'Store manager', 'sales', 2, ['retail'], 2, 'leadership', 38, 'charm', 5, 690, { stress: 5 }),
  r('cook1', 'Kitchen hand', 'kitchen', 0, ['food'], 0, 'craft', 0, 'body', 0, 320, { mix: 4, hazard: 0.2 }),
  r('cook2', 'Cook', 'kitchen', 1, ['food'], 1, 'craft', 24, 'craft', 2, 470, { mix: 3, hazard: 0.2, stress: 4 }),
  r('cook3', 'Head chef', 'kitchen', 2, ['food'], 1, 'craft', 48, 'craft', 6, 780, { stress: 6 }),
  r('groom1', 'Salon junior', 'grooming', 0, ['care'], 0, 'care', 0, 'charm', 0, 310, { mix: 3 }),
  r('groom2', 'Stylist', 'grooming', 1, ['care'], 1, 'creative', 24, 'charm', 2, 470, { mix: 3 }),
  r('groom3', 'Salon manager', 'grooming', 2, ['care'], 1, 'leadership', 34, 'charm', 5, 640),
  // Trades and industry
  r('trade1', 'Trades apprentice', 'trades', 0, ['repair', 'construction', 'energy'], 1, 'craft', 0, 'craft', 0, 340, { mix: 4, hazard: 0.4 }),
  r('trade2', 'Qualified tradesperson', 'trades', 1, ['repair', 'construction', 'energy'], 3, 'craft', 30, 'craft', 2, 690, { mix: 4, hazard: 0.4, field: ['trades', 'engineering'] }),
  r('trade3', 'Site foreman', 'trades', 2, ['construction', 'repair'], 2, 'leadership', 40, 'craft', 7, 960, { hazard: 0.3, stress: 5 }),
  r('labour', 'Labourer', 'trades', 0, ['construction', 'farming'], 0, 'craft', 0, 'body', 0, 350, { mix: 4, hazard: 0.6 }),
  r('farm2', 'Farm manager', 'trades', 2, ['farming'], 1, 'business', 32, 'body', 6, 640, { hazard: 0.3 }),
  r('mach1', 'Machine operator', 'industry', 0, ['manufacturing'], 1, 'technical', 0, 'craft', 0, 420, { mix: 6, hazard: 0.4 }),
  r('mach2', 'Technician', 'industry', 1, ['manufacturing', 'energy'], 3, 'technical', 34, 'craft', 2, 700, { mix: 3, hazard: 0.3, field: ['trades', 'engineering'] }),
  r('mach3', 'Plant manager', 'industry', 2, ['manufacturing', 'energy'], 3, 'leadership', 48, 'mind', 8, 1250, { stress: 6 }),
  r('drive1', 'Driver', 'transport', 0, ['transport'], 0, 'technical', 0, 'body', 0, 460, { mix: 5, hazard: 0.4 }),
  r('drive2', 'Logistics coordinator', 'transport', 1, ['transport'], 2, 'numeracy', 32, 'mind', 3, 640, { mix: 2, stress: 5 }),
  r('drive3', 'Transport manager', 'transport', 2, ['transport'], 2, 'leadership', 46, 'mind', 7, 980, { stress: 5 }),
  // Offices
  r('office1', 'Office clerk', 'office', 0, ['finance', 'law', 'media', 'clinics', 'manufacturing', 'technology'], 2, 'language', 12, 'mind', 0, 420, { mix: 2 }),
  r('office2', 'Office manager', 'office', 1, ['finance', 'law', 'media', 'technology'], 2, 'leadership', 34, 'mind', 4, 700),
  r('acct1', 'Accounts assistant', 'finance', 0, ['finance'], 2, 'numeracy', 28, 'mind', 0, 480, { mix: 3 }),
  r('acct2', 'Accountant', 'finance', 1, ['finance'], 4, 'numeracy', 48, 'mind', 2, 940, { mix: 2, field: ['business', 'science', 'engineering'] }),
  r('acct3', 'Finance director', 'finance', 2, ['finance'], 4, 'leadership', 58, 'mind', 8, 2100, { stress: 7 }),
  r('dev1', 'Junior developer', 'computing', 0, ['technology'], 2, 'technical', 36, 'mind', 0, 690, { mix: 3 }),
  r('dev2', 'Software engineer', 'computing', 1, ['technology'], 3, 'technical', 54, 'mind', 2, 1220, { mix: 4, field: ['computing', 'engineering', 'science'] }),
  r('dev3', 'Head of engineering', 'computing', 2, ['technology'], 4, 'leadership', 52, 'mind', 7, 2250, { stress: 6 }),
  r('law1', 'Paralegal', 'law', 0, ['law'], 2, 'language', 34, 'mind', 0, 540, { mix: 2 }),
  r('law2', 'Lawyer', 'law', 1, ['law'], 4, 'language', 56, 'mind', 1, 1380, { mix: 3, field: ['law'], stress: 6 }),
  r('law3', 'Senior partner', 'law', 2, ['law'], 4, 'leadership', 58, 'charm', 9, 2700, { field: ['law'], stress: 7 }),
  r('media1', 'Production assistant', 'media', 0, ['media'], 2, 'creative', 14, 'charm', 0, 420, { mix: 2 }),
  r('media2', 'Journalist', 'media', 1, ['media'], 4, 'language', 46, 'mind', 1, 780, { mix: 3, field: ['arts', 'law', 'teaching'] }),
  r('media3', 'Editor', 'media', 2, ['media'], 4, 'leadership', 50, 'mind', 6, 1300, { stress: 6 }),
  // Health, private and public
  r('care1', 'Care assistant', 'nursing', 0, ['clinics', 'public'], 1, 'care', 0, 'charm', 0, 390, { mix: 3, at: ['hospital', 'clinic'], stress: 5 }),
  r('nurse', 'Nurse', 'nursing', 1, ['clinics', 'public'], 3, 'care', 38, 'mind', 0, 760, { mix: 4, at: ['hospital', 'clinic'], field: ['care', 'medicine'], stress: 6 }),
  r('matron', 'Ward manager', 'nursing', 2, P, 3, 'leadership', 48, 'mind', 7, 1080, { at: ['hospital'], field: ['care', 'medicine'], stress: 7 }),
  r('doctor', 'Doctor', 'medicine', 0, ['clinics', 'public'], 4, 'care', 48, 'mind', 0, 1580, { mix: 2, at: ['hospital', 'clinic'], field: ['medicine'], stress: 7 }),
  r('consultant', 'Consultant surgeon', 'medicine', 1, P, 4, 'care', 72, 'mind', 8, 2900, { mix: 0.5, at: ['hospital'], field: ['medicine'], stress: 8 }),
  // Public service
  r('teach1', 'Teaching assistant', 'teaching', 0, P, 2, 'care', 16, 'charm', 0, 400, { mix: 2, at: SCHOOLS }),
  r('teach2', 'Teacher', 'teaching', 1, P, 4, 'language', 42, 'mind', 0, 860, { mix: 5, at: SCHOOLS, stress: 5 }),
  r('teach3', 'Head teacher', 'teaching', 2, P, 4, 'leadership', 54, 'charm', 9, 1450, { at: SCHOOLS, stress: 7 }),
  r('civil1', 'Council clerk', 'civil', 0, P, 2, 'language', 18, 'mind', 0, 460, { mix: 4, at: ['council', 'library', 'station', 'bank', 'cinema', 'market'] }),
  r('civil2', 'Civil service officer', 'civil', 1, P, 4, 'language', 42, 'mind', 2, 880, { mix: 2, at: ['council', 'bank'] }),
  r('civil3', 'Department director', 'civil', 2, P, 4, 'leadership', 58, 'mind', 9, 1750, { at: ['council', 'bank'], stress: 6 }),
  r('police1', 'Police officer', 'police', 0, P, 2, 'leadership', 14, 'body', 0, 690, { mix: 5, at: ['police'], hazard: 0.6, stress: 6 }),
  r('police2', 'Detective', 'police', 1, P, 2, 'language', 42, 'mind', 5, 990, { mix: 1, at: ['police'], hazard: 0.4, stress: 7 }),
  r('clean', 'Cleaner', 'sales', 0, ['public', 'retail'], 0, 'care', 0, 'body', 0, 300, { mix: 1, at: ['hospital', 'council', 'station', 'cinema', 'market', 'university', 'secondary'] }),
];

export const ROLE: Record<string, RoleDef> = Object.fromEntries(ROLES.map((x) => [x.id, x]));
export const nextRung = (role: RoleDef, available: RoleDef[]): RoleDef | undefined =>
  available.find((x) => x.track === role.track && x.rung === role.rung + 1);
