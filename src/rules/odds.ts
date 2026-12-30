import { DICE, ofAKindValue } from './melds';
import { specialsOn } from './settings';
import type { Face, Settings } from './types';

/** What the dice are likely to do under one set of rules. Everything is worked out, not simulated. */
export interface Odds {
  /** The chance that a throw of this many dice scores nothing. */
  bust: (dice: number) => number;
  /** The points a turn is worth on average, after banking now or after throwing again. */
  choice: (total: number, dice: number, stealable: boolean) => { bank: number; roll: number };
}

/** A set of throws that offer the same scores, and how likely it is. */
interface Outcome {
  chance: number;
  /** The most points for keeping exactly this many dice. Missing if that can't score. */
  best: number[];
}

/** Turn totals are worked out in steps of this, up to TOP steps. */
const STEP = 50;
const TOP = 400;
const FACES: readonly Face[] = [1, 2, 3, 4, 5, 6];

export function oddsFor(settings: Settings): Odds {
  const outcomes = Array.from({ length: DICE + 1 }, (_, dice) => (dice ? throws(dice, settings) : []));
  const busts = outcomes.map((all) =>
    all.reduce((sum, { chance, best }) => (best.length ? sum : sum + chance), 0),
  );
  const safe = turnValues(outcomes, busts, null);
  // How tempting a steal is depends on what a fresh turn is worth, and the other way round.
  let risky = safe;
  for (let pass = 0; pass < 2; pass++) risky = turnValues(outcomes, busts, risky.roll[DICE]![0]!);
  return {
    bust: (dice) => busts[dice]!,
    choice: (total, dice, stealable) => {
      const { bank, roll } = stealable ? risky : safe;
      const i = Math.min(TOP, Math.round(total / STEP));
      return { bank: bank[dice]![i]!, roll: roll[dice]![i]! };
    },
  };
}

/** Every throw of these dice, with those that offer the same scores counted together. */
function throws(dice: number, settings: Settings): Outcome[] {
  const found = new Map<string, Outcome>();
  const visit = (counts: number[], left: number, ways: number) => {
    if (counts.length === DICE) {
      if (left) return;
      const best = keeps(counts, settings);
      const key = best.join();
      const outcome = found.get(key) ?? { chance: 0, best };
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

/** The most points for keeping each number of dice from a throw. Empty if nothing scores. */
function keeps(counts: readonly number[], settings: Settings): number[] {
  // Thrown four 2s end the turn. That is a wipe rather than a bust, so it still "keeps" dice.
  if (settings.fourTwosWipe && counts[1]! >= 4) return [0];
  let best: number[] = [0];
  for (const face of FACES) {
    const one = ofFace(face, counts[face - 1]!, settings);
    const joined: number[] = [];
    best.forEach((a, i) => one.forEach((b, j) => raise(joined, i + j, a + b)));
    best = joined;
  }
  const dice = counts.reduce((sum, n) => sum + n);
  if (dice === DICE) {
    if (counts.every((n) => n === 1)) raise(best, DICE, settings.straight);
    const fits = {
      threePairs: counts.every((n) => n % 2 === 0),
      twoTriples: counts.filter((n) => n === 3).length === 2,
      fourAndPair: counts.includes(4) && counts.includes(2),
      fullHouse: false,
    };
    for (const kind of specialsOn(settings)) if (fits[kind]) raise(best, DICE, settings[kind]);
  }
  if (settings.fullHouseOn) {
    for (const three of FACES) {
      for (const two of FACES) {
        if (three === two || counts[three - 1]! < 3 || counts[two - 1]! < 2) continue;
        raise(best, 5, settings.fullHouse);
        const spare = FACES.find((f) => counts[f - 1]! > (f === three ? 3 : f === two ? 2 : 0));
        const value = spare && single(spare, settings);
        if (value) raise(best, 6, settings.fullHouse + value);
      }
    }
  }
  // Keeping nothing isn't a choice.
  delete best[0];
  return best.some((points) => points > 0) ? best : [];
}

function raise(best: number[], dice: number, points: number): void {
  if (points > (best[dice] ?? -1)) best[dice] = points;
}

const single = (face: Face, { single1, single5 }: Settings): number =>
  face === 1 ? single1 : face === 5 ? single5 : 0;

/** The same as `keeps`, for the dice of one face. */
function ofFace(face: Face, count: number, settings: Settings): number[] {
  const best = [0];
  const each = single(face, settings);
  if (each) for (let n = 1; n <= count; n++) best[n] = n * each;
  for (let n = 3; n <= count; n++) {
    const points = ofAKindValue(face, n, settings);
    if (!points) continue;
    raise(best, n, points);
    if (each) for (let more = 1; n + more <= count; more++) raise(best, n + more, points + more * each);
  }
  return best;
}

/** Average points by dice left, then by turn total in steps. */
interface Values {
  bank: number[][];
  roll: number[][];
}

/**
 * Works down from the highest turn total, because a throw only ever adds to it.
 * `fresh` is what a new turn is worth to the next player when they may steal, or
 * null when they may not. They are expected to steal whenever that is worth more.
 */
function turnValues(outcomes: Outcome[][], busts: number[], fresh: number | null): Values {
  const table = () => Array.from({ length: DICE + 1 }, () => new Array<number>(TOP + 1).fill(0));
  const values = { bank: table(), roll: table() };
  const value = table();
  for (let i = TOP; i >= 0; i--) {
    for (let dice = 1; dice <= DICE; dice++) {
      let roll = 0;
      if (i < TOP) {
        for (const { chance, best } of outcomes[dice]!) {
          let most = 0;
          best.forEach((points, kept) => {
            if (!points) return;
            const next = Math.min(TOP, i + Math.max(1, Math.round(points / STEP)));
            most = Math.max(most, value[dice - kept || DICE]![next]!);
          });
          roll += chance * most;
        }
      }
      const total = i * STEP;
      const stolen = fresh !== null && roll > fresh;
      const bank = stolen ? total * busts[dice]! : total;
      values.roll[dice]![i] = roll;
      values.bank[dice]![i] = bank;
      value[dice]![i] = Math.max(bank, roll);
    }
  }
  return values;
}
