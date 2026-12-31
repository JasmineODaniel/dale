import type { WorldConfig } from './config';

/** Index into the matching array on GameState. Records are never removed, only marked ended. */
export type Id = number;

/* ---------- Places ---------- */

export type Tier = 'wealthy' | 'middle' | 'average' | 'low' | 'rural' | 'commercial';

export interface Settlement {
  id: Id;
  name: string;
  kind: 'city' | 'town' | 'village';
  /** Position on the country map, 0-100. */
  x: number;
  y: number;
  blurb: string;
  specialty: SectorId;
  districts: Id[];
}

export interface District {
  id: Id;
  settlement: Id;
  name: string;
  tier: Tier;
  /** Tiles along each side. */
  size: number;
  safety: number;
  /** Quality of streets, services and shops, 0-100. Moves with residents' money and investment. */
  development: number;
  /** Local price level for land and rents. 1 is the national average at the start of the game. */
  priceIndex: number;
  properties: Id[];
}

export type PropertyKind =
  | 'cottage' | 'terrace' | 'house' | 'villa' | 'apartments' | 'farm'
  | 'shop' | 'office' | 'workshop' | 'factory' | 'land' | 'civic';

/** Owners that are not people. */
export const STATE = -1;
export const TRUST = -2;
export const BANK = -3;
export const PUBLIC = -4;

export interface Property {
  id: Id;
  district: Id;
  /** Index of the street block. Owning a whole block raises what its owner can charge. */
  block: number;
  x: number;
  y: number;
  w: number;
  d: number;
  kind: PropertyKind;
  units: number;
  /** Build standard, 1-5. */
  level: number;
  /** State of repair, 0-100. */
  condition: number;
  owner: Id;
  tenants: Id[];
  business: Id | null;
  institution: Id | null;
  /** Weekly rent for one unit. */
  rent: number;
  /** Asking price when on the market. */
  ask: number | null;
  /** Weeks until building work finishes. */
  works: { weeks: number; to: PropertyKind; units: number; level: number } | null;
}

export type InstitutionKind =
  | 'primary' | 'secondary' | 'vocational' | 'university' | 'hospital' | 'clinic'
  | 'police' | 'council' | 'bank' | 'market' | 'cinema' | 'station' | 'library';

export interface Institution {
  id: Id;
  kind: InstitutionKind;
  name: string;
  settlement: Id;
  property: Id;
  business: Id;
  state: boolean;
  quality: number;
  /** Weekly fee in term for schools, price multiplier for medical care. */
  fee: number;
  /** Entry score for selective schools and universities. */
  entry: number;
}

/* ---------- People ---------- */

export type Sex = 'f' | 'm';

export interface Look {
  skin: number;
  hair: number;
  style: number;
  outfit: number;
  height: number;
  build: number;
  glasses: boolean;
}

export const TRAITS = ['ambition', 'kindness', 'discipline', 'openness', 'sociability', 'honesty', 'nerve'] as const;
export type Trait = (typeof TRAITS)[number];

export const APTITUDES = ['mind', 'body', 'craft', 'charm'] as const;
export type Aptitude = (typeof APTITUDES)[number];

export const SKILLS = ['numeracy', 'language', 'technical', 'craft', 'care', 'business', 'creative', 'leadership'] as const;
export type SkillId = (typeof SKILLS)[number];

export type GoalKind = 'wealth' | 'family' | 'career' | 'learning' | 'home' | 'business' | 'peace' | 'community';

export type EduLevel = 0 | 1 | 2 | 3 | 4;
/** none, primary, secondary, vocational, degree */
export const EDU_NAMES = ['No certificate', 'Primary certificate', 'Secondary certificate', 'Trade diploma', 'University degree'] as const;

export type FieldId = 'general' | 'medicine' | 'law' | 'engineering' | 'computing' | 'business' | 'teaching' | 'arts' | 'science' | 'trades' | 'care' | 'hospitality';

export interface Enrollment {
  school: Id;
  stage: 'primary' | 'secondary' | 'vocational' | 'university';
  /** Year within the stage, from 1. */
  year: number;
  field: FieldId;
  /** Command of this year's syllabus, 0-100. */
  knowledge: number;
  /** Share of the fee a scholarship pays, 0-1. */
  scholarship: number;
  weeksIn: number;
  weeksAttended: number;
  behaviour: number;
}

export interface Education {
  level: EduLevel;
  field: FieldId;
  /** Latest final examination score. */
  lastScore: number;
  leavingScore: number;
  now: Enrollment | null;
  droppedOut: boolean;
  repeats: number;
  records: { week: number; text: string; score: number | null }[];
}

export interface Condition {
  def: string;
  since: Week;
  /** 0-100. Reaching 100 is a medical emergency. */
  severity: number;
  diagnosed: boolean;
  treatment: string | null;
  weeksLeft: number;
  refused: boolean;
}
type Week = number;

export interface Health {
  body: number;
  mind: number;
  fitness: number;
  stress: number;
  conditions: Condition[];
  insured: boolean;
}

export interface Job {
  business: Id;
  role: string;
  wage: number;
  /** Paid hours a week. Students work part time. */
  hours: number;
  since: Week;
  /** 0-100, a moving average of how well the work is going. */
  performance: number;
  /** Standing with colleagues and management, 0-100. */
  standing: number;
  lastRaise: Week;
}

export interface Person {
  id: Id;
  first: string;
  last: string;
  sex: Sex;
  born: Week;
  alive: boolean;
  died: Week | null;
  cause: string | null;
  look: Look;
  traits: Record<Trait, number>;
  apt: Record<Aptitude, number>;
  skills: Record<SkillId, number>;
  goal: GoalKind;
  parents: Id[];
  children: Id[];
  spouse: Id | null;
  exes: Id[];
  household: Id;
  rels: Id[];
  health: Health;
  edu: Education;
  job: Job | null;
  /** Years of work by career track. */
  experience: Record<string, number>;
  jobless: number;
  retired: boolean;
  cash: number;
  savings: number;
  holdings: Record<Id, number>;
  /** Bank's view of the person, 0-100. */
  credit: number;
  record: number;
  pregnant: { due: Week; other: Id | null } | null;
  missing: boolean;
  /** Player id when a real person controls this character. */
  player: Id | null;
  diary: { week: Week; text: string; tone: Tone }[];
}

export type Tone = 'good' | 'bad' | 'plain' | 'big';

export interface Relation {
  id: Id;
  a: Id;
  b: Id;
  /** -100 to 100. */
  warmth: number;
  /** 0-100. */
  trust: number;
  /** 0-100. */
  romance: number;
  dating: boolean;
  bond: 'kin' | 'friend' | 'colleague' | 'neighbour' | 'classmate' | 'partner' | 'online';
  last: Week;
  estranged: boolean;
}

export interface Household {
  id: Id;
  name: string;
  members: Id[];
  head: Id;
  property: Id | null;
  unit: number;
  tenure: 'own' | 'rent' | 'shelter';
  /** Pooled money of the members who are not controlled by a player. */
  fund: number;
  arrears: number;
  background: string;
  /** Class at the start of the game or when formed; the live class is computed. */
  origin: ClassId;
  /** Spending standard, 0.6 frugal to 1.8 lavish. */
  lifestyle: number;
  ended: boolean;
  /** Smoothed weekly income after tax. */
  income: number;
}

export const CLASSES = ['struggling', 'low', 'average', 'middle', 'upper', 'wealthy'] as const;
export type ClassId = (typeof CLASSES)[number];

/* ---------- Money and firms ---------- */

export type SectorId =
  | 'farming' | 'food' | 'retail' | 'care' | 'repair' | 'construction' | 'manufacturing'
  | 'transport' | 'technology' | 'finance' | 'media' | 'energy' | 'clinics' | 'law'
  | 'public';

export interface Stake {
  owner: Id;
  share: number;
}

export interface Contract {
  id: Id;
  client: string;
  units: number;
  price: number;
  weeksLeft: number;
  /** Consecutive weeks the firm failed to deliver. */
  missed: number;
}

export interface Business {
  id: Id;
  name: string;
  sector: SectorId;
  settlement: Id;
  property: Id | null;
  founded: Week;
  closed: Week | null;
  state: boolean;
  owners: Stake[];
  /** Who runs it day to day. */
  manager: Id | null;
  cash: number;
  staff: Id[];
  target: number;
  quality: number;
  reputation: number;
  /** Price relative to the going market rate. */
  price: number;
  pay: number;
  stock: number;
  autoStock: boolean;
  marketing: number;
  equipment: number;
  listed: boolean;
  sharePrice: number;
  shares: number;
  contracts: Contract[];
  red: number;
  last: Ledger;
  history: number[];
  /** What a private buyer has been told they can have it for, if anything. */
  offer: number | null;
}

export interface Ledger {
  sold: number;
  revenue: number;
  wages: number;
  inputs: number;
  rent: number;
  other: number;
  interest: number;
  tax: number;
  profit: number;
}

export interface Loan {
  id: Id;
  borrower: Id;
  business: Id | null;
  property: Id | null;
  kind: 'personal' | 'mortgage' | 'business' | 'student' | 'family';
  /** Who is owed: BANK or a person. */
  lender: Id;
  principal: number;
  balance: number;
  /** Yearly rate. */
  rate: number;
  weekly: number;
  missed: number;
  closed: boolean;
}

export interface Market {
  sector: SectorId;
  /** -1 for markets that span the country. */
  settlement: Id;
  /** Real income of the market's customers when the game began. */
  open: number;
  base: number;
  demand: number;
  supply: number;
  /** Relative to consumer prices. */
  price: number;
  trend: number;
}

export interface Economy {
  cycle: number;
  inflation: number;
  cpi: number;
  wageIndex: number;
  baseRate: number;
  confidence: number;
  unemployment: number;
  propertyIndex: number;
  minWage: number;
  pension: number;
  welfare: number;
  taxFree: number;
  taxRate: number;
  topRate: number;
  schoolFunding: number;
  treasury: number;
  government: { party: string; stance: 'welfare' | 'market' | 'centre'; since: Week };
  /** Slow-moving willingness to spend and invest, 1 at the start of the game. */
  appetite: number;
  incomeBase: number;
  incomeNow: number;
  bondYield: number;
  history: EconomyPoint[];
}

export interface EconomyPoint {
  week: Week;
  inflation: number;
  unemployment: number;
  baseRate: number;
  property: number;
  cycle: number;
}

export interface Vacancy {
  id: Id;
  business: Id;
  role: string;
  wage: number;
  posted: Week;
}

export interface Case {
  id: Id;
  kind: 'kidnapping' | 'burglary' | 'fraud' | 'assault';
  victim: Id;
  opened: Week;
  progress: number;
  ransom: number;
  police: boolean;
  investigator: boolean;
  appeal: boolean;
  status: 'open' | 'solved' | 'cold';
  outcome: string | null;
}

/* ---------- Players ---------- */

export const ACTIVITIES = ['study', 'exercise', 'family', 'friends', 'leisure', 'sidework', 'business', 'chores'] as const;
export type Activity = (typeof ACTIVITIES)[number];

export interface Plan {
  sleep: number;
  attendance: number;
  effort: number;
  hours: Record<Activity, number>;
}

export interface LifeEvent {
  id: Id;
  def: string;
  person: Id;
  week: Week;
  /** Everything the definition needs to describe and settle the event. */
  data: Record<string, number | string | boolean>;
  resolved: boolean;
}

export interface FeedItem {
  week: Week;
  text: string;
  tone: Tone;
  about?: Id;
}

export interface PlayerState {
  id: Id;
  name: string;
  person: Id;
  /** Characters this player has lived as, in order. */
  lives: Id[];
  plan: Plan;
  hoursLeft: number;
  events: LifeEvent[];
  feed: FeedItem[];
  /** Weekly amount handed to the household while living under someone else's roof. */
  keep: number;
  dice: DiceRoll | null;
  /** What came in and went out last week, by label. */
  flows: { label: string; amount: number }[];
  worth: { week: Week; value: number }[];
  cooldown: Record<string, Week>;
  over: boolean;
}

export interface DiceRoll {
  age: [number, number];
  wealth: [number, number];
  structure: number;
  support: number;
  fortune: number;
  place: number;
}

export interface GameState {
  version: number;
  seed: number;
  rng: number;
  config: WorldConfig;
  week: Week;
  settlements: Settlement[];
  districts: District[];
  properties: Property[];
  institutions: Institution[];
  people: Person[];
  relations: Relation[];
  households: Household[];
  businesses: Business[];
  loans: Loan[];
  markets: Market[];
  vacancies: Vacancy[];
  cases: Case[];
  economy: Economy;
  players: PlayerState[];
  news: FeedItem[];
  nextId: number;
}
