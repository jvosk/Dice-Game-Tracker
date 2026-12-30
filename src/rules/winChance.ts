import { DICE } from './melds';
import { bustChance, outcomesFor, type Outcome } from './odds';
import { overshoot } from './overshoot';
import type { GameState, Settings } from './types';

/**
 * Estimates each player's chance of winning, from the rules alone.
 *
 * First it works out how a player who only wants to finish soon would play from
 * every score. That gives the chance of still being short of the target after
 * any number of turns, and those are raced against each other. Every later bank
 * runs the risk of being stolen, but the race leaves out who gets the points, and
 * gifts. A bank that the next player may steal or ride at once is worth what is
 * left after their better choice.
 */
export interface Forecast {
  /** The choices in the current player's turn, whatever has been thrown in it so far. */
  turn: (state: GameState, taken: GameState['pool']) => TurnForecast;
  /** Everyone's chance at the start of a turn, in seat order, ignoring anything to steal. */
  start: (state: GameState) => number[];
}

/** The current player's chance of winning after a choice, at this turn total with these dice left. */
export interface TurnForecast {
  bank: (total: number, dice: number) => number;
  roll: (total: number, dice: number) => number;
}

/** How much less a win next turn is worth than a win now, when finishing soon. */
const PATIENCE = 0.9;
/** How much a thief cares about setting the other player back, next to their own gain. */
const HINDER = 0.25;
/** The most turns each that a race is followed for. */
const TURNS = 60;
/** How far past the present total a turn is followed. */
const AHEAD = 60;
/** Chances are worked out this many steps apart, and evened out between. */
const GRID = 4;

/** Scores by seat, as steps. */
interface Table {
  scores: number[];
  opened: boolean[];
  /** Seats still to take a last turn, in order, or null before the final round. */
  due: number[] | null;
}

interface Throw {
  chance: number;
  /** Pairs of steps gained and dice left. */
  keep: number[];
  /** The most steps that can be gained. */
  most: number;
  wipe: boolean;
}

export function forecastFor(settings: Settings): Forecast {
  // Scores are rounded to a step. A very high target needs bigger ones.
  const step = 50 * Math.ceil(settings.target / 15_000);
  const goal = Math.ceil(settings.target / step);
  const exact = settings.targetMode === 'exact';
  const lastTurns = !exact && settings.finalRound;
  const stealing = settings.leftoverDice === 'steal';
  const opening = Math.ceil(settings.openingScore / step);
  const outcomes = outcomesFor(settings);
  const throws = outcomes.map(toThrows);
  const bust = outcomes.map(bustChance);
  // What a thief can expect to add with their first throw, if it scores.
  const added = throws.map((all, dice) => {
    const scoring = all.filter((t) => t.keep.length);
    const sum = scoring.reduce((n, { chance, keep }) => n + chance * Math.max(...gains(keep)), 0);
    return dice ? Math.round(sum / (1 - bust[dice]!)) : 0;
  });

  function toThrows(all: Outcome[], dice: number): Throw[] {
    const found = new Map<string, Throw>();
    for (const { chance, keeps, wipe } of all) {
      const keep = keeps
        // Fewer points only ever help to land on an exact target.
        .filter((k) => exact || !keeps.some((o) => o.dice === k.dice && o.points > k.points))
        .flatMap((k) => [Math.max(1, Math.round(k.points / step)), dice - k.dice || DICE]);
      const key = `${wipe} ${keep}`;
      const same = found.get(key) ?? { chance: 0, keep, most: Math.max(0, ...gains(keep)), wipe };
      same.chance += chance;
      found.set(key, same);
    }
    return [...found.values()];
  }

  /**
   * The value of throwing at every total from `from` to `to`, by dice left. `stop`
   * is the value of banking, or -1 where that isn't allowed. Past `to`, turns stop.
   * With an exact target, a throw that could go past `limit` must be banked in full:
   * that is the house rule, and it keeps players from steering onto the target.
   */
  function play(
    from: number,
    to: number,
    stop: (total: number, dice: number) => number,
    lose: number,
    wiped: number,
    limit = Infinity,
    over: (total: number) => number = () => lose,
  ): { value: Float64Array; roll: Float64Array } {
    const width = DICE + 1;
    const top = to + 1;
    const value = new Float64Array((top - from + 1) * width);
    const roll = new Float64Array(value.length);
    for (let dice = 1; dice <= DICE; dice++) {
      value[(top - from) * width + dice] = Math.max(lose, stop(top, dice));
    }
    for (let total = to; total >= from; total--) {
      for (let dice = 1; dice <= DICE; dice++) {
        let sum = 0;
        for (const { chance, keep, most: gain, wipe } of throws[dice]!) {
          let most = wipe ? wiped : lose;
          if (total + gain > limit) {
            most = over(total + gain);
          } else if (keep.length) {
            most = -1;
            for (let i = 0; i < keep.length; i += 2) {
              const next = Math.min(top, total + keep[i]!);
              const v = value[(next - from) * width + keep[i + 1]!]!;
              if (v > most) most = v;
            }
          }
          sum += chance * most;
        }
        const at = (total - from) * width + dice;
        roll[at] = sum;
        const bank = total > 0 ? stop(total, dice) : -1;
        value[at] = bank > sum ? bank : sum;
      }
    }
    return { value, roll };
  }

  // Finishing soon: the value of each score, and where a turn from it ends up.
  const unopened = goal;
  const reached = goal + 1;
  const wipedTo = settings.reopenAfterWipe ? unopened : 0;
  const worth = new Float64Array(goal + 1);
  const ends: Float64Array[] = [];
  // What the player before leaves to steal or ride, and how much better off the next
  // player is for taking a bank than for starting fresh, both by total and dice. They come
  // from the pass before, halfway to the target, so the first pass has no steals. Later
  // passes meet the one before halfway, or they would swing back and forth.
  let left: { total: number; dice: number; chance: number }[] = [];
  let taken = new Float64Array(cells(goal + 1)).fill(-1);
  for (let pass = 0; pass < (settings.leftoverDice === 'none' ? 2 : 4); pass++) {
    const halfway = { left, taken };
    for (let score = goal - 1; score >= -1; score--) {
      const state = score < 0 ? unopened : score;
      const found = pace(state, pass, score === goal >> 1);
      if (score === goal >> 1) Object.assign(halfway, found);
    }
    if (pass > 1) {
      const half = (banks: typeof left) => banks.map((b) => ({ ...b, chance: b.chance / 2 }));
      halfway.left = [...half(left), ...half(halfway.left)];
      halfway.taken = halfway.taken.map((gain, i) => (gain + taken[i]!) / 2);
    }
    ({ left, taken } = halfway);
  }

  /** Works out one score's `worth` and `ends`. Returns what its banks leave, if asked. */
  function pace(state: number, pass: number, leaves: boolean) {
    const base = state === unopened ? 0 : state;
    const room = goal - base;
    // Nobody goes on for long just to finish soon.
    const to = Math.min(room, AHEAD);
    const least = state === unopened ? opening : 1;
    const safe = state === unopened && !settings.stealOpeningTurns;
    const banked = (total: number) =>
      total < room ? PATIENCE * worth[base + total]! : !exact || total === room ? 1 : -1;
    /** The chance that a bank is stolen. A winning one is always worth a try. */
    const loss = (total: number, dice: number) => {
      if (safe || !stealing) return 0;
      const steals = 1 - bust[dice]!;
      if (total >= room) return steals;
      const setback = steals * PATIENCE * (worth[base + total]! - worth[base]!);
      return taken[cell(total, dice)]! + HINDER * setback > 0 ? steals : 0;
    };
    const stop = (total: number, dice: number) => {
      if (total < least) return -1;
      const lost = loss(total, dice);
      return lost ? banked(total) * (1 - lost) + lost * PATIENCE * worth[base]! : banked(total);
    };
    if (!pass) worth[state] = worth[Math.min(goal - 1, base + 6)]! || 0.5;

    const lose = PATIENCE * worth[state]!;
    const limit = exact ? room : Infinity;
    const { value, roll } = play(0, to, stop, lose, PATIENCE * worth[wipedTo]!, limit);
    const end = new Float64Array(goal + 2);
    const reach = new Float64Array(value.length);
    const banks: typeof left = [];
    const throwAt = (total: number, dice: number, chance: number) => {
      for (const { chance: p, keep, most, wipe } of throws[dice]!) {
        if (!keep.length || total + most > limit) {
          end[wipe ? wipedTo : state]! += chance * p;
          continue;
        }
        let best = -1;
        let next = 0;
        for (let i = 0; i < keep.length; i += 2) {
          const option = cell(Math.min(to + 1, total + keep[i]!), keep[i + 1]!);
          if (value[option]! > best) {
            best = value[option]!;
            next = option;
          }
        }
        reach[next]! += chance * p;
      }
    };
    let fresh = 1;
    if (state !== unopened) {
      for (const { total, dice, chance } of left) {
        if (total > to) {
          // Only worth following if one more score wins.
          if (exact || total < room) continue;
          end[reached]! += chance * (1 - bust[dice]!);
          end[state]! += chance * bust[dice]!;
        } else if (roll[cell(total, dice)]! > roll[cell(0, DICE)]!) {
          // Points taken from the last player can't be banked before a throw.
          throwAt(total, dice, chance);
        } else continue;
        fresh -= chance;
      }
    }
    reach[cell(0, DICE)]! += fresh;
    for (let total = 0; total <= to + 1; total++) {
      for (let dice = 1; dice <= DICE; dice++) {
        const at = cell(total, dice);
        const chance = reach[at]!;
        if (!chance) continue;
        if (total > to || (total > 0 && stop(total, dice) >= roll[at]!)) {
          const lost = loss(total, dice);
          end[base]! += chance * lost;
          const kept = total < room ? base + total : !exact || total === room ? reached : state;
          end[kept]! += chance * (1 - lost);
          if (leaves) banks.push({ total, dice, chance });
          continue;
        }
        throwAt(total, dice, chance);
      }
    }

    let sum = end[reached]!;
    for (let s = 0; s <= goal; s++) if (s !== state) sum += PATIENCE * end[s]! * worth[s]!;
    worth[state] = sum / (1 - PATIENCE * end[state]!);
    ends[state] = end;
    if (!leaves) return null;

    const better = new Float64Array(cells(goal + 1)).fill(-1);
    for (let total = 1; total <= goal + 1; total++) {
      for (let dice = 1; dice <= DICE; dice++) {
        better[cell(total, dice)] =
          roll[cell(Math.min(total, to), dice)]! - roll[cell(0, DICE)]!;
      }
    }
    return { left: settings.leftoverDice === 'none' ? [] : banks, taken: better };
  }

  // The chance of scoring at least this much more in one turn, throwing these dice.
  const far = goal + 2 * AHEAD;
  const chase = Array.from({ length: far + 1 }, () => new Float64Array(DICE + 1).fill(1));
  for (let need = 1; need <= far; need++) {
    for (let dice = 1; dice <= DICE; dice++) {
      let sum = 0;
      for (const { chance, keep } of throws[dice]!) {
        let most = 0;
        for (let i = 0; i < keep.length; i += 2) {
          most = Math.max(most, chase[Math.max(0, need - keep[i]!)]![keep[i + 1]!]!);
        }
        sum += chance * most;
      }
      chase[need]![dice] = sum;
    }
  }
  const catchUp = (need: number) => chase[Math.min(far, Math.max(0, need))]![DICE]!;
  // Whoever passes the leader in the very last turn may have it stolen straight back.
  const lastKept = stealing ? bust[2]! : 1;

  // How far over the target the first to reach it usually is.
  let mean = 0;
  let square = 0;
  ends[0]!.forEach((chance, score) => {
    if (score >= goal) return;
    mean += chance * score;
    square += chance * score * score;
  });
  const over = mean ? Math.round(square / mean / 2) : 0;

  // By turns taken, then score: still short, and still short but then passing whoever finished.
  const short = [new Float64Array(goal + 1).fill(1)];
  const passing = [
    new Float64Array(goal + 1).map((_, s) =>
      lastTurns ? catchUp(goal + over - (s === unopened ? 0 : s) + 1) : 0,
    ),
  ];
  for (let turn = 1; turn <= TURNS; turn++) {
    for (const table of [short, passing]) {
      const last = table[turn - 1]!;
      table[turn] = new Float64Array(goal + 1).map((_, state) => {
        const end = ends[state]!;
        let sum = 0;
        for (let s = 0; s <= goal; s++) if (end[s]) sum += end[s]! * last[s]!;
        return sum;
      });
    }
  }

  /** Everyone's chance of winning from here, by seat, if `next` is about to start a fresh turn. */
  function race({ scores, opened, due }: Table, next: number): number[] {
    const count = scores.length;
    const wins = new Array<number>(count).fill(0);
    if (due) {
      const best = Math.max(...scores);
      let left = 1;
      for (let i = due.length - 1; i >= 0; i--) {
        const seat = due[i]!;
        let passes = scores[seat] === best ? 0 : catchUp(best - scores[seat]! + 1);
        if (i === due.length - 1) passes *= lastKept;
        wins[seat]! += left * passes;
        left *= 1 - passes;
      }
      const leaders = scores.filter((s) => s === best).length;
      scores.forEach((s, seat) => s === best && (wins[seat]! += left / leaders));
      return wins;
    }
    const winner = scores.findIndex((s) => s >= goal);
    if (winner >= 0) {
      wins[winner] = 1;
      return wins;
    }
    const states = scores.map((s, seat) => (opened[seat] ? s : unopened));
    let undecided = 1;
    for (let turn = 1; turn <= TURNS && undecided > 0.001; turn++) {
      for (let i = 0; i < count; i++) {
        const seat = (next + i) % count;
        let weight = short[turn - 1]![states[seat]!]! - short[turn]![states[seat]!]!;
        for (let j = 0; j < count; j++) {
          if (j !== i) weight *= short[j < i ? turn : turn - 1]![states[(next + j) % count]!]!;
        }
        undecided -= weight;
        // Everyone else has a last turn. The last to pass the leader wins.
        for (let back = 1; back < count; back++) {
          const j = (i - back + count) % count;
          const other = (next + j) % count;
          const turns = j < i ? turn : turn - 1;
          const still = short[turns]![states[other]!]!;
          const passes = still ? passing[turns]![states[other]!]! / still : 0;
          wins[other]! += weight * passes;
          weight *= 1 - passes;
        }
        wins[seat]! += weight;
      }
    }
    return wins.map((chance) => chance + undecided / count);
  }

  const after = (seat: number, count: number) => (seat + 1) % count;

  /** The table once this seat's turn is over. A winning bank starts the last turns. */
  function finish(table: Table, seat: number, banked: boolean): Table {
    const { scores, due } = table;
    if (due) return { ...table, due: due.filter((other) => other !== seat) };
    if (!banked || !lastTurns || scores[seat]! < goal) return table;
    return { ...table, due: scores.slice(1).map((_, i) => (seat + 1 + i) % scores.length) };
  }

  const read = (state: GameState): Table => ({
    scores: state.players.map(({ score }) => {
      const steps = Math.round(score / step);
      return score < settings.target ? Math.min(goal - 1, steps) : Math.max(goal, steps);
    }),
    opened: state.players.map((p) => p.onBoard),
    due:
      state.phase === 'finalRound'
        ? state.lastTurnsDue.map((id) => state.players.findIndex((p) => p.id === id))
        : null,
  });

  function turn(state: GameState, taken: GameState['pool']): TurnForecast {
    const { players } = state;
    const me = players.findIndex((p) => p.id === state.currentPlayerId);
    const count = players.length;
    const next = after(me, count);
    const table = read(state);
    const least = table.opened[me] ? 0 : opening;

    const failed = race(finish(table, me, false), next)[me]!;
    const wipedTable = {
      ...table,
      scores: table.scores.with(me, 0),
      opened: settings.reopenAfterWipe ? table.opened.with(me, false) : table.opened,
    };
    const wiped = race(finish(wipedTable, me, false), next)[me]!;

    // Banking a steal takes the points from their holder.
    const victim = taken && stealing ? players.findIndex((p) => p.id === taken.playerId) : -1;
    const start: Table =
      victim < 0
        ? table
        : {
            ...table,
            scores: table.scores.with(
              victim,
              Math.max(0, table.scores[victim]! - Math.round(taken!.points / step)),
            ),
            opened: taken!.opening ? table.opened.with(victim, false) : table.opened,
          };
    const offered = canTakeNext(state, me, next);

    /** The table after I bank this much, or after the next player adds this much to it and banks. */
    const banks = (total: number): Table =>
      finish(
        {
          ...start,
          scores: start.scores.with(me, start.scores[me]! + total),
          opened: start.opened.with(me, true),
        },
        me,
        true,
      );
    const isTaken = (total: number, more: number): Table => {
      const mine = banks(total);
      // A steal calls off the last turns that this bank would have started.
      const from = stealing ? { ...start, due: finish(table, me, false).due } : mine;
      return finish(
        {
          ...from,
          scores: from.scores.with(next, from.scores[next]! + total + more),
          opened: from.opened.with(next, true),
        },
        next,
        true,
      );
    };

    /** My chance once I bank this much, leaving these dice for the next player. */
    const banked = (total: number, dice: number): number => {
      const score = start.scores[me]! + total;
      if (exact && !table.due && score > goal) return passOn(total);
      const fresh = smooth('fresh', total, me, (t) => race(banks(t), next));
      const theirs = start.scores[next]! + total + added[dice]!;
      if (!offered || (exact && (score === goal || theirs > goal))) return fresh[me]!;
      // The next player takes the points if that is better for them.
      const missed = smooth('missed', total, me, (t) =>
        race(finish(banks(t), next, false), after(next, count)),
      );
      const more = added[dice]!;
      const won = stealing
        ? smooth('won', total + more, next, (t) => race(isTaken(t, 0), after(next, count)))
        : smooth(`won${more}`, total, next, (t) => race(isTaken(t, more), after(next, count)));
      const fails = bust[dice]!;
      const take = (seat: number) => fails * missed[seat]! + (1 - fails) * won[seat]!;
      return take(next) > fresh[next]! ? take(me) : fresh[me]!;
    };

    /** Going over an exact target gives the points to the lowest player. */
    const passOn = (total: number): number => {
      const went = overshoot({ ...state, turn: { ...state.turn, stolen: taken, total: total * step, fourTwos: false } });
      if (!went?.to.length) return failed;
      const to = went.choose ? went.to.slice(0, 1) : went.to;
      const scores = [...start.scores];
      const opened = [...start.opened];
      players.forEach((p, seat) => {
        if (!to.includes(p.id)) return;
        scores[seat]! += Math.round(went.each / step);
        opened[seat] = true;
      });
      return memo(`o${total}`, () => race({ scores, opened, due: null }, next))[me]!;
    };

    const races = new Map<string, number[]>();
    const memo = (key: string, make: () => number[]): number[] => {
      const found = races.get(key) ?? make();
      races.set(key, found);
      return found;
    };

    /** Chances change slowly with the total, until it takes someone to the target. */
    const smooth = (key: string, total: number, seat: number, make: (total: number) => number[]) => {
      const at = (t: number) => memo(`${key}${t}`, () => make(t));
      const low = total - (total % GRID);
      const near = Math.max(start.scores[me]!, start.scores[seat]!) + low + 2 * GRID >= goal;
      if (low === total || near || table.due) return at(total);
      const share = (total - low) / GRID;
      const high = at(low + GRID);
      return at(low).map((chance, i) => chance + share * (high[i]! - chance));
    };

    const stop = (total: number, dice: number) => (total < least ? -1 : banked(total, dice));
    const limit = exact && !table.due ? goal - table.scores[me]! : Infinity;
    const plays = new Map<number, Float64Array>();
    const from = taken ? Math.round(taken.points / step) : 0;
    return {
      bank: (total, dice) => stop(Math.round(total / step), dice),
      roll: (total, dice) => {
        const at = Math.round(total / step);
        // One table serves the whole turn, unless it goes on for very long.
        const block = Math.floor((at - from) / (AHEAD / 2));
        const low = from + (block * AHEAD) / 2;
        const found = plays.get(block) ?? play(low, low + 1.5 * AHEAD, stop, failed, wiped, limit, passOn).roll;
        plays.set(block, found);
        return found[(at - low) * (DICE + 1) + dice]!;
      },
    };
  }

  /** Whether the next player may take this turn's points if they are banked. */
  function canTakeNext(state: GameState, me: number, next: number): boolean {
    const { players } = state;
    const { onBoard, turnsOnBoard } = players[me]!;
    switch (settings.leftoverDice) {
      case 'none':
        return false;
      case 'ride':
        return (onBoard || settings.rideOpeningTurns) && players[next]!.onBoard;
      case 'steal': {
        if (!onBoard && !settings.stealOpeningTurns) return false;
        // Otherwise only the mercy rule lets them, which will count this turn too.
        const mercy = onBoard && turnsOnBoard + 1 >= settings.mercyTurns;
        return players[next]!.onBoard || mercy;
      }
    }
  }

  return {
    turn,
    start: (state) => race(read(state), state.players.findIndex((p) => p.id === state.currentPlayerId)),
  };
}

const cells = (totals: number) => (totals + 1) * (DICE + 1);
const cell = (total: number, dice: number) => total * (DICE + 1) + dice;
const gains = (keep: readonly number[]) => keep.filter((_, i) => i % 2 === 0);
