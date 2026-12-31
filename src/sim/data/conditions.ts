export type TreatmentKind = 'rest' | 'medication' | 'surgery' | 'therapy' | 'rehab' | 'managed';

export interface Treatment {
  id: string;
  name: string;
  kind: TreatmentKind;
  /** Total cost before insurance. For managed care this is charged every week. */
  cost: number;
  weeks: number;
  /** Chance it works when started early in a healthy adult. */
  success: number;
  complication: number;
  /** Surgery and serious care happen in a hospital. */
  hospital: boolean;
}

export interface ConditionDef {
  id: string;
  name: string;
  kind: 'illness' | 'injury' | 'chronic' | 'mental';
  symptom: string;
  /** Yearly chance for a healthy 30-year-old. */
  risk: number;
  /** How steeply risk rises with age after 35. */
  ageing: number;
  /** Which part of life makes it more likely. */
  driver: 'none' | 'unfit' | 'stress' | 'hazard' | 'poverty' | 'winter';
  onset: number;
  /** Weekly change in severity with no treatment. Negative clears by itself. */
  growth: number;
  bodyDrain: number;
  mindDrain: number;
  /** How incapacitating it is at full severity, 0-1. */
  limits: number;
  treatments: Treatment[];
}

const t = (id: string, name: string, kind: TreatmentKind, cost: number, weeks: number, success: number, complication = 0, hospital = false): Treatment =>
  ({ id, name, kind, cost, weeks, success, complication, hospital });

export const CONDITIONS: ConditionDef[] = [
  { id: 'flu', name: 'Influenza', kind: 'illness', symptom: 'a fever and aching limbs', risk: 0.34, ageing: 0.4, driver: 'winter', onset: 30, growth: -9, bodyDrain: 2, mindDrain: 1, limits: 0.7,
    treatments: [t('rest', 'Stay in bed for a week', 'rest', 0, 1, 0.85), t('antivirals', 'Antiviral tablets', 'medication', 60, 1, 0.95)] },
  { id: 'fenfever', name: 'Fen fever', kind: 'illness', symptom: 'shivering fits and night sweats', risk: 0.03, ageing: 0.3, driver: 'poverty', onset: 32, growth: 3.4, bodyDrain: 2.4, mindDrain: 1, limits: 0.8,
    treatments: [t('course', 'A course of tablets', 'medication', 140, 2, 0.9), t('drip', 'Hospital drip', 'medication', 900, 2, 0.97, 0.01, true)] },
  { id: 'chest', name: 'Chest infection', kind: 'illness', symptom: 'a cough that will not leave', risk: 0.05, ageing: 0.8, driver: 'winter', onset: 26, growth: 1.8, bodyDrain: 1.6, mindDrain: 0.6, limits: 0.5,
    treatments: [t('antibiotics', 'Antibiotics', 'medication', 90, 2, 0.9), t('ward', 'Hospital care', 'medication', 1400, 2, 0.96, 0.02, true)] },
  { id: 'appendix', name: 'Appendicitis', kind: 'illness', symptom: 'a sharp pain low on the right side', risk: 0.008, ageing: 0, driver: 'none', onset: 55, growth: 22, bodyDrain: 5, mindDrain: 1, limits: 1,
    treatments: [t('appendectomy', 'Emergency surgery', 'surgery', 3800, 3, 0.97, 0.05, true), t('abx', 'Antibiotics and watchful waiting', 'medication', 300, 2, 0.6, 0.02)] },
  { id: 'gall', name: 'Gallstones', kind: 'illness', symptom: 'stomach cramps after meals', risk: 0.008, ageing: 0.8, driver: 'unfit', onset: 30, growth: 1.2, bodyDrain: 1, mindDrain: 0.8, limits: 0.4,
    treatments: [t('keyhole', 'Keyhole surgery', 'surgery', 4600, 3, 0.95, 0.04, true), t('diet', 'Strict diet and tablets', 'medication', 160, 8, 0.45)] },
  { id: 'fracture', name: 'Broken bone', kind: 'injury', symptom: 'a limb that will not take weight', risk: 0.014, ageing: 0.7, driver: 'hazard', onset: 48, growth: -1.2, bodyDrain: 1.4, mindDrain: 1, limits: 0.8,
    treatments: [t('cast', 'A cast', 'rest', 240, 6, 0.85), t('pins', 'Surgery with pins', 'surgery', 3200, 5, 0.95, 0.05, true), t('physio', 'Cast and physiotherapy', 'rehab', 900, 7, 0.95)] },
  { id: 'back', name: 'Back injury', kind: 'injury', symptom: 'a back that locks when you bend', risk: 0.018, ageing: 0.6, driver: 'hazard', onset: 35, growth: 0.25, bodyDrain: 0.8, mindDrain: 0.9, limits: 0.6,
    treatments: [t('physio', 'Physiotherapy', 'rehab', 700, 8, 0.75), t('spinal', 'Spinal surgery', 'surgery', 9500, 9, 0.82, 0.1, true), t('painkillers', 'Painkillers', 'medication', 80, 3, 0.3)] },
  { id: 'head', name: 'Head injury', kind: 'injury', symptom: 'headaches and lost words after a knock', risk: 0.004, ageing: 0.3, driver: 'hazard', onset: 55, growth: 2, bodyDrain: 2, mindDrain: 2, limits: 0.9,
    treatments: [t('observe', 'Hospital observation', 'rest', 1200, 3, 0.8, 0.01, true), t('neuro', 'Surgery and rehabilitation', 'surgery', 14000, 12, 0.85, 0.1, true)] },
  { id: 'asthma', name: 'Asthma', kind: 'chronic', symptom: 'a tight chest and a whistle in the breath', risk: 0.006, ageing: 0, driver: 'poverty', onset: 22, growth: 0.25, bodyDrain: 0.5, mindDrain: 0.2, limits: 0.3,
    treatments: [t('inhaler', 'Daily inhaler', 'managed', 9, 0, 0.95)] },
  { id: 'pressure', name: 'High blood pressure', kind: 'chronic', symptom: 'thudding headaches in the morning', risk: 0.007, ageing: 1.6, driver: 'stress', onset: 20, growth: 0.18, bodyDrain: 0.3, mindDrain: 0, limits: 0.15,
    treatments: [t('tablets', 'Daily tablets', 'managed', 11, 0, 0.92)] },
  { id: 'diabetes', name: 'Diabetes', kind: 'chronic', symptom: 'constant thirst and tiredness', risk: 0.005, ageing: 1.2, driver: 'unfit', onset: 24, growth: 0.26, bodyDrain: 0.5, mindDrain: 0.2, limits: 0.3,
    treatments: [t('control', 'Medication and monitoring', 'managed', 24, 0, 0.92)] },
  { id: 'heart', name: 'Heart disease', kind: 'chronic', symptom: 'pain in the chest on the stairs', risk: 0.0025, ageing: 2.4, driver: 'unfit', onset: 38, growth: 0.55, bodyDrain: 0.9, mindDrain: 0.4, limits: 0.6,
    treatments: [t('bypass', 'Heart surgery', 'surgery', 24000, 12, 0.84, 0.12, true), t('heartmeds', 'Long-term medication', 'managed', 32, 0, 0.7)] },
  { id: 'cancer', name: 'Cancer', kind: 'illness', symptom: 'a lump, and weight you did not mean to lose', risk: 0.002, ageing: 2.4, driver: 'none', onset: 24, growth: 0.95, bodyDrain: 1, mindDrain: 1, limits: 0.7,
    treatments: [t('chemo', 'Chemotherapy', 'medication', 15000, 20, 0.66, 0.08, true), t('tumour', 'Surgery and radiotherapy', 'surgery', 26000, 16, 0.76, 0.1, true)] },
  { id: 'stroke', name: 'Stroke', kind: 'illness', symptom: 'one side of the face that will not move', risk: 0.0008, ageing: 3, driver: 'stress', onset: 66, growth: 3, bodyDrain: 3, mindDrain: 2, limits: 1,
    treatments: [t('strokecare', 'Emergency care and rehabilitation', 'rehab', 11000, 14, 0.72, 0.05, true), t('home', 'Recover at home', 'rest', 200, 20, 0.35)] },
  { id: 'depression', name: 'Depression', kind: 'mental', symptom: 'weeks where nothing seems worth starting', risk: 0.014, ageing: 0, driver: 'stress', onset: 34, growth: 0.35, bodyDrain: 0.3, mindDrain: 1.8, limits: 0.5,
    treatments: [t('talking', 'Talking therapy', 'therapy', 800, 10, 0.72), t('ssri', 'Medication', 'medication', 180, 12, 0.62, 0.03), t('friends', 'Lean on people close to you', 'rest', 0, 10, 0.32)] },
  { id: 'burnout', name: 'Burnout', kind: 'mental', symptom: 'exhaustion that sleep does not touch', risk: 0.012, ageing: 0, driver: 'stress', onset: 36, growth: 0.4, bodyDrain: 0.6, mindDrain: 1.5, limits: 0.6,
    treatments: [t('leave', 'Take real time off', 'rest', 0, 5, 0.72), t('coach', 'Counselling', 'therapy', 600, 8, 0.8)] },
];
export const CONDITION: Record<string, ConditionDef> = Object.fromEntries(CONDITIONS.map((c) => [c.id, c]));
