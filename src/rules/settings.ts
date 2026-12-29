import type { Settings } from './types';

/** Settings that games saved before they existed don't have, with what those games played by. */
const addedLater = {
  targetMode: 'threshold',
  finalRound: true,
  leftoverDice: 'steal',
  rideOpeningTurns: false,
} as const;

/** Settings from a saved game, with any that it is too old to have filled in. */
export const complete = (saved: Settings): Settings => ({ ...addedLater, ...saved });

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
  ...addedLater,
};

/** What the Exact target + Welfare preset changes. Dice scoring stays as it is. */
export const exactWelfare = {
  target: 10_000,
  openingScore: 500,
  targetMode: 'exact',
  leftoverDice: 'none',
} as const satisfies Partial<Settings>;

/** True if two sets of rules differ at most in the target, which setup asks for. */
export function sameRules(a: Settings, b: Settings): boolean {
  return (Object.keys(b) as (keyof Settings)[]).every(
    (key) => key === 'target' || JSON.stringify(a[key]) === JSON.stringify(b[key]),
  );
}
