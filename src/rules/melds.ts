import type { Face, Meld, Settings, TurnState } from './types';

export const DICE = 6;

export function diceNeeded(meld: Meld): number {
  switch (meld.kind) {
    case 'triple':
      return 3;
    case 'single':
    case 'extra':
      return 1;
    case 'fullHouse':
      return 5;
    case 'straight':
    case 'threePairs':
    case 'twoTriples':
    case 'fourAndPair':
      return DICE;
  }
}

export function ofAKindValue(face: Face, count: number, settings: Settings): number {
  const triple = settings.triples[face];
  if (count === 3) return triple;
  switch (settings.ofAKind) {
    case 'doubling':
      return triple * 2 ** (count - 3);
    case 'linear':
      return triple * (count - 2);
    case 'fixed':
      return settings.fixedOfAKind[count - 4]!;
  }
}

/** The turn after setting a meld aside. The meld must already be allowed. */
export function addMeld(turn: TurnState, meld: Meld, settings: Settings): TurnState {
  let points: number;
  let matching: TurnState['matching'] = null;
  switch (meld.kind) {
    case 'single':
      points = meld.face === 1 ? settings.single1 : settings.single5;
      break;
    case 'triple':
      points = settings.triples[meld.face];
      matching = { face: meld.face, count: 3 };
      break;
    case 'extra': {
      const { face, count } = turn.matching!;
      points = ofAKindValue(face, count + 1, settings) - ofAKindValue(face, count, settings);
      matching = { face, count: count + 1 };
      break;
    }
    // Four 2s inside a special combination don't wipe: that is the players' call.
    case 'straight':
    case 'threePairs':
    case 'twoTriples':
    case 'fourAndPair':
    case 'fullHouse':
      points = settings[meld.kind];
      break;
  }
  const left = turn.diceLeft - diceNeeded(meld);
  return {
    ...turn,
    melds: [...turn.melds, meld],
    total: turn.total + points,
    diceLeft: left === 0 ? DICE : left,
    last: 'meld',
    // Once all six are used, the next die belongs to a new throw.
    matching: left === 0 ? null : matching,
    fourTwos: settings.fourTwosWipe && matching?.face === 2 && matching.count === 4,
  };
}
