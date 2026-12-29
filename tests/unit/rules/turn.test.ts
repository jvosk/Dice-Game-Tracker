import { describe, expect, it } from 'vitest';
import { anySteal, Game } from './game';

describe('scoring melds', () => {
  it('scores four 1s as 1,000, using 4 dice', () => {
    expect(new Game().press('1 *').state.turn).toMatchObject({ total: 1_000, diceLeft: 2 });
  });

  it.each([
    ['doubling', 2_400],
    ['fixed', 3_000],
    ['linear', 1_800],
  ] as const)('scores five 6s under %s as %i', (ofAKind, total) => {
    expect(new Game({ ofAKind }).press('6 * *').state.turn).toMatchObject({ total, diceLeft: 1 });
  });
});

describe('four 2s', () => {
  // A has 600 banked and is back on turn.
  const game = (fourTwosWipe: boolean) =>
    new Game({ fourTwosWipe }).press('6 bank bust bust').press('2 *');

  it('clears the score at once and holds the turn when the wipe is on', () => {
    const wiped = game(true);
    expect(wiped.scores).toEqual({ a: 0, b: 0, c: 0 });
    expect(wiped.state.currentPlayerId).toBe('a');
    expect(wiped.state.turn.fourTwos).toBe(true);
  });

  it('then accepts only Bust or Undo', () => {
    const wiped = game(true);
    for (const key of ['1', '6', '0', '.', '*', '7', '8', 'steal', 'next', 'bank', 'pass']) {
      expect(wiped.accepts(key), key).toBe(false);
    }
    expect(wiped.accepts('bust')).toBe(true);

    wiped.press('bust');
    expect(wiped.scores).toEqual({ a: 0, b: 0, c: 0 });
    expect(wiped.state.currentPlayerId).toBe('b');

    const undone = game(true).undo();
    expect(undone.scores).toEqual({ a: 600, b: 0, c: 0 });
    expect(undone.state.turn).toMatchObject({ total: 200, diceLeft: 3, fourTwos: false });
  });

  it('scores four of a kind when the wipe is off', () => {
    const kept = game(false);
    expect(kept.state.turn).toMatchObject({ total: 400, diceLeft: 2, fourTwos: false });
    expect(kept.accepts('bank')).toBe(true);
    expect(kept.press('bank').scores).toEqual({ a: 1_000, b: 0, c: 0 });
  });

  it('leaves the previous player their turn when rolled during a steal', () => {
    const game = new Game(anySteal).press('1 1 bank').press('steal 2 * bust'); // 1,000 with six dice
    expect(game.scores).toEqual({ a: 1_000, b: 0, c: 0 });
    expect(game.state.pool).toBeNull();
  });
});

describe('dice left', () => {
  it.each(['7', '8', '1 1', '1 * * *', '0 . 1 0'])('resets to six after %s', (keys) => {
    expect(new Game().press(keys).state.turn.diceLeft).toBe(6);
  });

  it('gives a stealer all six when every die scored before the bank', () => {
    expect(new Game(anySteal).press('7 bank').state.pool).toMatchObject({ points: 2_000, diceLeft: 6 });
  });
});

describe('impossible input', () => {
  it('refuses a triple followed by an extra die, or a straight, with three dice left', () => {
    const threeLeft = new Game().press('1');
    expect(threeLeft.accepts('7')).toBe(false);
    expect(threeLeft.accepts('8')).toBe(false);
    expect(threeLeft.accepts('6')).toBe(true);
    expect(threeLeft.press('6').accepts('*')).toBe(false);
  });

  it('refuses a triple with two dice left', () => {
    expect(new Game().press('1 *').accepts('6')).toBe(false);
  });

  it('refuses an extra die unless it directly follows a triple or another extra die', () => {
    expect(new Game().accepts('*')).toBe(false);
    expect(new Game().press('0').accepts('*')).toBe(false);
    expect(new Game().press('6 next').accepts('*')).toBe(false);
    expect(new Game().press('6').accepts('*')).toBe(true);
    expect(new Game().press('6 *').accepts('*')).toBe(true);
    expect(new Game().press('6 * * *').accepts('*')).toBe(false);
  });

  it('refuses + with nothing to steal, or twice in a row', () => {
    expect(new Game().accepts('steal')).toBe(false);
    expect(new Game().accepts('next')).toBe(false);
    expect(new Game().press('0 next').accepts('next')).toBe(false);
    expect(new Game(anySteal).press('6 bank steal').accepts('next')).toBe(false);
    expect(new Game().press('0').accepts('next')).toBe(true);
  });

  it('refuses Bank before the player has keyed a meld', () => {
    expect(new Game().accepts('bank')).toBe(false);
    expect(new Game(anySteal).press('6 bank steal').accepts('bank')).toBe(false);
    expect(new Game(anySteal).press('6 bank steal 0').accepts('bank')).toBe(true);
  });

  it('refuses Bank straight after Next, until that throw scores', () => {
    const game = new Game().press('6 next');
    expect(game.accepts('bank')).toBe(false);
    expect(game.accepts('bust')).toBe(true);
    expect(game.press('0').accepts('bank')).toBe(true);
  });
});
