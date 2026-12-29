import type { Settings } from './types';

export const mississippiMarbles: Settings = {
  target: 11_000,
  openingScore: 700,
  single1: 100,
  single5: 50,
  triples: { 1: 500, 2: 200, 3: 300, 4: 400, 5: 500, 6: 600 },
  ofAKind: 'doubling',
  fixedOfAKind: [1_000, 3_000, 5_000],
  straight: 2_000,
  threePairs: 1_500,
  fourTwosWipe: true,
  reopenAfterWipe: true,
  mercyTurns: 3,
  stealOpeningTurns: false,
  tiebreak: 'cutThroat',
};
