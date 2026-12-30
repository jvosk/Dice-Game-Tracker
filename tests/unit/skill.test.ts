import { describe, expect, it } from 'vitest';
import { exactWelfare, forecastFor, mississippiMarbles, type Settings } from '../../src/rules';
import { rateGame } from '../../src/skill';
import { Game } from './rules/game';

const two = ['a', 'b'];
const rules = (changes: Partial<Settings>): Settings => ({ ...mississippiMarbles, ...changes });

/** The current player's choices in a game. */
const choices = (game: Game, changes: Partial<Settings> = {}) => {
  const { state } = game;
  const forecast = forecastFor(rules(changes));
  return { fresh: forecast.turn(state, null), take: forecast.turn(state, state.pool), pool: state.pool! };
};

describe('the chance of winning', () => {
  it('adds up to one, and favours whoever is ahead or goes first', () => {
    const { start } = forecastFor(mississippiMarbles);
    const even = start(new Game().state);
    expect(even.reduce((sum, chance) => sum + chance)).toBeCloseTo(1);
    expect(even[0]).toBeGreaterThan(even[2]!);
    const ahead = start(new Game().press('7 7 bank bust bust').state);
    expect(ahead[0]).toBeGreaterThan(0.6);
  });

  it('is certain when the last turn is banked in front with nothing to steal', () => {
    const none = { target: 2_000, leftoverDice: 'none' } as const;
    const last = new Game(none, two).press('7 bank');
    const { fresh } = choices(last, none);
    expect(fresh.bank(2_500, 3)).toBe(1);
    expect(fresh.bank(1_000, 3)).toBe(0);
  });

  it('weighs a steal by who loses the points', () => {
    // C, on 6,000, may take 600 and three dice from B. Either B or A is on 8,000 and the other on 1,000.
    const gain = (a: string, b: string) => {
      const game = new Game({}).press(`${a} bank ${b} bank 7 7 7 bank bust 6 bank`);
      const { take, fresh, pool } = choices(game);
      expect(pool).toMatchObject({ playerId: 'b', points: 600, diceLeft: 3 });
      return take.roll(pool.points, pool.diceLeft) - fresh.roll(0, 6);
    };
    expect(gain('1 *', '7 7 7 7')).toBeGreaterThan(gain('7 7 7 7', '1 *') + 0.01);
  });

  /** Chances with these scores, everyone open, and the first player to throw. */
  const between = (scores: number[], changes: Partial<Settings> = {}, last = false) => {
    const { state } = new Game(changes, scores.map((_, i) => `p${i}`));
    const players = state.players.map((p, i) => ({
      ...p,
      score: scores[i]!,
      onBoard: true,
      turnsOnBoard: 5,
    }));
    const final = last ? { phase: 'finalRound' as const, lastTurnsDue: ['p0'] } : {};
    return forecastFor(rules(changes)).start({ ...state, players, ...final });
  };

  it('is not too sure of a leader whose banks can be stolen', () => {
    // The leader won 71% of 2,600 simulated games from here, and 83% is the estimate without steals.
    const [leader] = between([10_000, 8_000, 8_000]);
    expect(leader).toBeGreaterThan(0.68);
    expect(leader).toBeLessThan(0.74);
    expect(between([10_000, 8_000, 8_000], { leftoverDice: 'none' })[0]).toBeGreaterThan(0.8);
  });

  it('expects a lead taken in the last turn to be stolen back about half the time', () => {
    const safe = between([10_500, 11_200], { leftoverDice: 'none' }, true)[0]!;
    const stolen = between([10_500, 11_200], {}, true)[0]!;
    expect(stolen / safe).toBeGreaterThan(0.4);
    expect(stolen / safe).toBeLessThan(0.6);
  });

  it('knows that a throw which could go over an exact target must be banked', () => {
    const exact = { ...exactWelfare, target: 2_050, fourTwosWipe: false };
    // 50 short: only a single 5, with nothing better beside it, lands on the target.
    const { fresh } = choices(new Game(exact, two).press('7 bank 7 bank'), exact);
    expect(fresh.bank(50, 5)).toBe(1);
    const chance = fresh.roll(0, 6);
    expect(chance).toBeGreaterThan(0.077);
    expect(chance).toBeLessThan(0.6);
  });
});

describe('rating a game', () => {
  const none = { openingScore: 0, leftoverDice: 'none', target: 4_000 } as const;
  /** A's choices in a game that B never scores in. */
  const rated = (keys: string, changes: Partial<Settings> = none) =>
    rateGame(new Game(changes, two).press(keys).log, ['a']);
  const more = (keys: string) => {
    const base = rated('bust bust 0 next');
    const { choices, good } = rated(`${keys} bust bust 0 next`);
    return [choices - base.choices, good - base.good];
  };

  it('tells good choices from bad ones', () => {
    // 1,000 with two dice left is worth banking, and 100 with five dice isn't.
    expect(more('1 * bank bust')).toEqual([1, 1]);
    expect(more('1 * next bust bust')).toEqual([1, 0]);
    expect(more('0 next bust bust')).toEqual([1, 1]);
    expect(more('0 bank bust')).toEqual([1, 0]);
  });

  it('skips a turn that can’t open yet, and a game without Next', () => {
    const opening = { ...none, openingScore: 700 };
    expect(rated('0 next bust bust 7', opening)).toEqual({ choices: 0, good: 0 });
    expect(rated('1 * bust bust 0 bank bust')).toEqual({ choices: 0, good: 0 });
  });

  it('rates taking a steal and passing one up, but only where the rules allow it', () => {
    // B banks 2,400 with one die left, then 2,000 with all six.
    const steals = (keys: string) => rated(`7 bank 7 bank bust 7 bank ${keys} next`, { openingScore: 700 });
    const taken = steals('steal 0');
    const passed = steals('0');
    expect(taken.good - passed.good).toBe(1);
    expect(taken.choices).toBe(passed.choices);
    // A hasn't opened, and B hasn't had three turns since opening.
    const early = (keys: string) => rated(`bust 7 bank bust 7 bank ${keys}`, { openingScore: 700 });
    expect(early('steal 0 next').choices).toBe(early('bust bust 0 next').choices);
  });
});
