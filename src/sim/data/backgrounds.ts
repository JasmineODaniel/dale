import type { ClassId, Tier } from '../core/types';

export type Structure = 'single' | 'relatives' | 'two' | 'large' | 'multigen' | 'blended' | 'solo' | 'couple' | 'elderly';

export interface Background {
  id: string;
  name: string;
  structure: Structure;
  classes: Partial<Record<ClassId, number>>;
  kids: [number, number];
  /** 0-100: how much time and care the adults have to give. */
  warmth: number;
  /** Multiplier on starting money within the class. */
  fortune: number;
  story: string;
}

const b = (id: string, name: string, structure: Structure, classes: Background['classes'], kids: [number, number], warmth: number, fortune: number, story: string): Background =>
  ({ id, name, structure, classes, kids, warmth, fortune, story });

/** The family-background database. World generation draws every household from it. */
export const BACKGROUNDS: Background[] = [
  b('steady', 'A steady two-parent home', 'two', { average: 6, middle: 5, low: 2 }, [1, 3], 68, 1, 'Two parents, regular meals, and a budget pinned to the kitchen wall.'),
  b('stretched', 'Two parents, two jobs, no slack', 'two', { low: 5, average: 3, struggling: 2 }, [1, 3], 56, 0.6, 'Both parents work. The numbers only just add up, most months.'),
  b('professional', 'A professional household', 'two', { middle: 5, upper: 5 }, [1, 2], 62, 1.2, 'Good salaries and high expectations. Homework is not optional.'),
  b('absent-rich', 'Money, and not much time', 'two', { wealthy: 5, upper: 2 }, [1, 2], 38, 1.5, 'There is a housekeeper’s number on the fridge and an empty chair at dinner.'),
  b('old-money', 'An established family', 'multigen', { wealthy: 4, upper: 1 }, [1, 3], 55, 2, 'The surname opens doors. It also arrives before you do.'),
  b('new-money', 'A family that got lucky', 'two', { wealthy: 3, upper: 2 }, [1, 3], 66, 1.1, 'Your parents remember being broke, and talk about it often.'),
  b('single-steady', 'One parent who makes it work', 'single', { average: 4, middle: 2, low: 4 }, [1, 2], 74, 0.8, 'One income, one tired adult, and nobody ever missed a birthday.'),
  b('single-struggle', 'One parent under pressure', 'single', { struggling: 6, low: 4 }, [1, 3], 50, 0.4, 'The rent is always the first subject of the month.'),
  b('single-well', 'One successful parent', 'single', { upper: 3, middle: 3, wealthy: 1 }, [1, 2], 52, 1.2, 'A demanding career, one household, and a lot of takeaway.'),
  b('widowed', 'A family missing someone', 'single', { low: 2, average: 3, middle: 1 }, [1, 3], 66, 0.8, 'There is a photograph in the hall that nobody walks past quickly.'),
  b('grandparents', 'Raised by grandparents', 'relatives', { struggling: 2, low: 4, average: 3 }, [1, 2], 72, 0.8, 'You live with your grandparents. The house runs on routine and radio.'),
  b('aunt', 'Living with an aunt or uncle', 'relatives', { low: 3, average: 4, middle: 2 }, [1, 2], 54, 0.9, 'You were meant to stay for a summer. That was some time ago.'),
  b('wealthy-relatives', 'Taken in by well-off relatives', 'relatives', { wealthy: 1, upper: 2 }, [1, 1], 44, 1, 'You have everything you need and are careful never to break anything.'),
  b('big', 'A crowded, noisy house', 'large', { struggling: 3, low: 4, average: 3 }, [4, 5], 62, 0.6, 'There is always someone in the bathroom and always someone on your side.'),
  b('big-comfortable', 'A big family with room to spare', 'large', { middle: 2, upper: 1 }, [4, 5], 64, 1, 'Five sets of muddy shoes by the door.'),
  b('three-generations', 'Three generations under one roof', 'multigen', { struggling: 2, low: 3, average: 4, middle: 2 }, [1, 3], 72, 0.9, 'Grandparents, parents and children share one kitchen and several opinions.'),
  b('blended', 'A blended family', 'blended', { low: 2, average: 4, middle: 3 }, [2, 4], 54, 0.9, 'Two families learned to share a bathroom rota.'),
  b('blended-rich', 'A second marriage with money', 'blended', { upper: 2, wealthy: 1 }, [2, 3], 44, 1.3, 'Step-siblings, separate accounts, polite breakfasts.'),
  b('debt', 'A family digging out of debt', 'two', { struggling: 6, low: 3 }, [1, 3], 54, 0.2, 'A failed business left letters nobody likes to open.'),
  b('village', 'A long-settled village family', 'multigen', { low: 3, average: 4 }, [1, 3], 70, 0.9, 'Everyone here knew your grandmother.'),
  // Households without children at home
  b('solo', 'Living alone', 'solo', { struggling: 2, low: 4, average: 5, middle: 4, upper: 1 }, [0, 0], 50, 1, 'One set of keys.'),
  b('couple', 'A couple', 'couple', { low: 3, average: 5, middle: 5, upper: 2, wealthy: 1 }, [0, 0], 60, 1.1, 'Two people and a shared calendar.'),
  b('elderly', 'A retired household', 'elderly', { struggling: 1, low: 4, average: 4, middle: 3, upper: 1, wealthy: 1 }, [0, 0], 62, 1.4, 'The children have grown up and moved out.'),
];

export const HOME_TIERS: Record<ClassId, Partial<Record<Tier, number>>> = {
  struggling: { low: 8, rural: 2 },
  low: { low: 6, average: 3, rural: 2 },
  average: { average: 7, rural: 2, low: 1, middle: 1, commercial: 1 },
  middle: { middle: 7, average: 2, rural: 1, commercial: 1 },
  upper: { middle: 5, wealthy: 4, commercial: 0.5 },
  wealthy: { wealthy: 9, middle: 1 },
};
export const CLASS_NAMES: Record<ClassId, string> = {
  struggling: 'Struggling', low: 'Low income', average: 'Average income', middle: 'Middle class', upper: 'Upper middle class', wealthy: 'Wealthy',
};
/** Typical weekly wage of the main earner when the world is generated. */
export const CLASS_WAGE: Record<ClassId, number> = { struggling: 290, low: 380, average: 560, middle: 900, upper: 1500, wealthy: 2400 };
export const CLASS_SAVINGS: Record<ClassId, number> = { struggling: 250, low: 1500, average: 7000, middle: 24000, upper: 85000, wealthy: 420000 };
