import { DICE, ofAKindValue } from './melds';
import { specialsOn } from './settings';
import type { Face, Settings } from './types';

export interface Keep {
  dice: number;
  points: number;
}

/** Throws that offer the same scores, and how likely they are. */
export interface Outcome {
  chance: number;
  /** What the player could keep. Empty if nothing scores. */
  keeps: readonly Keep[];
  /** Four 2s with the wipe on. */
  wipe: boolean;
}

const FACES: readonly Face[] = [1, 2, 3, 4, 5, 6];

/** Every outcome of throwing each number of dice, from 1 to 6. Worked out, not simulated. */
export const outcomesFor = (settings: Settings): Outcome[][] =>
  Array.from({ length: DICE + 1 }, (_, dice) => (dice ? throws(dice, settings) : []));

/** The chance that a throw scores nothing. */
export const bustChance = (outcomes: readonly Outcome[]): number =>
  outcomes.reduce((sum, { chance, keeps, wipe }) => (keeps.length || wipe ? sum : sum + chance), 0);

/** Every throw of these dice, with those that offer the same scores counted together. */
function throws(dice: number, settings: Settings): Outcome[] {
  const found = new Map<string, Outcome>();
  const visit = (counts: number[], left: number, ways: number) => {
    if (counts.length === DICE) {
      if (left) return;
      const wipe = settings.fourTwosWipe && counts[1]! >= 4;
      const keeps = wipe ? [] : keepsFrom(counts, settings);
      const key = wipe ? 'wipe' : keeps.map((k) => `${k.dice}:${k.points}`).join();
      const outcome = found.get(key) ?? { chance: 0, keeps, wipe };
      outcome.chance += ways / DICE ** dice;
      found.set(key, outcome);
      return;
    }
    let choose = 1;
    for (let count = 0; count <= left; count++) {
      visit([...counts, count], left - count, ways * choose);
      choose = (choose * (left - count)) / (count + 1);
    }
  };
  visit([], dice, 1);
  return [...found.values()];
}

/** Every different way to keep dice from a throw, in a fixed order. */
function keepsFrom(counts: readonly number[], settings: Settings): Keep[] {
  // By the number of dice kept, the points that they can score.
  let ways: Set<number>[] = [new Set([0])];
  const add = (to: Set<number>[], dice: number, points: number) => {
    if (points > 0 || dice === 0) (to[dice] ??= new Set()).add(points);
  };
  for (const face of FACES) {
    const joined: Set<number>[] = [];
    const own = ofFace(face, counts[face - 1]!, settings);
    ways.forEach((all, dice) =>
      all.forEach((points) => own.forEach((k) => add(joined, dice + k.dice, points + k.points))),
    );
    ways = joined;
  }
  const dice = counts.reduce((sum, n) => sum + n);
  if (dice === DICE) {
    if (counts.every((n) => n === 1)) add(ways, DICE, settings.straight);
    const fits = {
      threePairs: counts.every((n) => n % 2 === 0),
      twoTriples: counts.filter((n) => n === 3).length === 2,
      fourAndPair: counts.includes(4) && counts.includes(2),
      fullHouse: false,
    };
    for (const kind of specialsOn(settings)) if (fits[kind]) add(ways, DICE, settings[kind]);
  }
  if (settings.fullHouseOn) {
    for (const three of FACES) {
      for (const two of FACES) {
        if (three === two || counts[three - 1]! < 3 || counts[two - 1]! < 2) continue;
        add(ways, 5, settings.fullHouse);
        const spare = FACES.find((f) => counts[f - 1]! > (f === three ? 3 : f === two ? 2 : 0));
        const value = spare && single(spare, settings);
        if (value) add(ways, 6, settings.fullHouse + value);
      }
    }
  }
  return ways.flatMap((all, dice) =>
    dice ? [...all].sort((a, b) => a - b).map((points) => ({ dice, points })) : [],
  );
}

const single = (face: Face, { single1, single5 }: Settings): number =>
  face === 1 ? single1 : face === 5 ? single5 : 0;

/** The ways to keep dice of one face, including none of them. */
function ofFace(face: Face, count: number, settings: Settings): Keep[] {
  const keeps = [{ dice: 0, points: 0 }];
  const each = single(face, settings);
  for (let same = 0; same <= count; same = same ? same + 1 : 3) {
    const points = same ? ofAKindValue(face, same, settings) : 0;
    if (same && !points) continue;
    for (let more = same ? 0 : 1; same + more <= count && (each || !more); more++) {
      keeps.push({ dice: same + more, points: points + more * each });
    }
  }
  return keeps;
}
