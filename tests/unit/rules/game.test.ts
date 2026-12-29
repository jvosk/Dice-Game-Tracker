import { describe, expect, it } from 'vitest';
import type { Settings } from '../../../src/rules';
import { Game } from './game';

/** Everyone banks 100 to open, so A is on turn and later banks are not openings. */
const opened = (settings: Partial<Settings> = {}) =>
  new Game({ target: 1_000, ...settings }).press('0 bank 0 bank 0 bank');

const ids = (game: Game) => game.state.tiebreak?.players.filter((p) => p.in).map((p) => p.id);

describe('stealing', () => {
  it('passes the whole pool along a chain of banked steals', () => {
    const game = new Game().press('6 bank').press('steal 0 bank');
    expect(game.scores).toEqual({ a: 0, b: 700, c: 0 });
    expect(game.press('steal . bank').scores).toEqual({ a: 0, b: 0, c: 750 });
  });

  it('leaves the pool with the previous player when the steal busts', () => {
    const game = new Game().press('6 bank').press('steal 0 bank').press('steal . bust');
    expect(game.scores).toEqual({ a: 0, b: 700, c: 0 });
    expect(game.state.pool).toBeNull();
    expect(game.accepts('steal')).toBe(false);
  });

  it('is allowed after an opening turn', () => {
    const game = new Game().press('6 0 bank');
    expect(game.state.pool).toEqual({ playerId: 'a', points: 700, diceLeft: 2, opening: true });
    expect(game.accepts('steal')).toBe(true);
    expect(game.press('steal 0 bank').scores).toEqual({ a: 0, b: 800, c: 0 });
  });

  it.todo('says whether a player whose opening turn was stolen is still on the board');
});

describe('turns on the board', () => {
  it('resets only the wiped player', () => {
    const game = opened().press('0 bank 0 bank 0 bank').press('2 * bust');
    expect(game.player('a')).toMatchObject({ score: 0, onBoard: false, turnsOnBoard: 0 });
    expect(game.player('b')).toMatchObject({ score: 200, onBoard: true, turnsOnBoard: 1 });
    expect(game.player('c')).toMatchObject({ score: 200, onBoard: true, turnsOnBoard: 1 });
  });

  it('continues after a wipe when reopening is off', () => {
    const game = opened({ reopenAfterWipe: false }).press('0 bank 0 bank 0 bank').press('2 * bust');
    expect(game.player('a')).toMatchObject({ score: 0, onBoard: true, turnsOnBoard: 2 });
  });
});

describe('removing a player', () => {
  it('leaves their live pool for the next player', () => {
    const game = new Game().press('6 bank').remove('a');
    expect(game.state.currentPlayerId).toBe('b');
    expect(game.press('steal 0 bank').scores).toEqual({ b: 700, c: 0 });
  });

  it('leaves the pool when the player about to choose is removed', () => {
    const game = new Game().press('6 bank').remove('b');
    expect(game.state.currentPlayerId).toBe('c');
    expect(game.state.pool).toMatchObject({ playerId: 'a', points: 600, diceLeft: 3 });
  });

  it('discards the melds of a player removed mid-steal, and the pool stays', () => {
    const game = new Game().press('6 bank').press('steal 0').remove('b');
    expect(game.state.currentPlayerId).toBe('c');
    expect(game.state.turn).toMatchObject({ melds: [], total: 0, diceLeft: 6 });
    expect(game.state.pool).toMatchObject({ playerId: 'a', points: 600, diceLeft: 3 });
    expect(game.scores).toEqual({ a: 600, c: 0 });
  });

  it.todo('says whether the pool returns when a player who started fresh is removed mid-turn');
  it.todo('says what happens when only one player would be left');
});

describe('final round', () => {
  // A holds 1,100 against a target of 1,000. B has not chosen yet.
  const winningBank = () => opened().press('1 * bank');

  it('waits for the next player to choose', () => {
    expect(winningBank().scores).toEqual({ a: 1_100, b: 100, c: 100 });
    expect(winningBank().state.phase).toBe('play');
  });

  it('does not start when the winning bank is stolen', () => {
    // A goes from 600 to 1,100; B steals the 500 and stays below the target.
    const game = new Game({ target: 1_000 }).press('6 bank bust bust').press('1 bank');
    game.press('steal 0 bank');
    expect(game.scores).toEqual({ a: 600, b: 600, c: 0 });
    expect(game.press('0').state.phase).toBe('play');
    expect(game.press('bank').state).toMatchObject({ phase: 'play', currentPlayerId: 'a' });
  });

  it.each([
    ['a busted steal', 'steal bust'],
    ['a fresh start that banks', '0 bank'],
    ['a fresh start that busts at once', 'bust'],
  ])('starts with %s, and that turn is the last for that player', (_, turn) => {
    const game = winningBank().press(turn);
    expect(game.state).toMatchObject({ phase: 'finalRound', currentPlayerId: 'c' });
    game.press('bust');
    expect(game.state).toMatchObject({ phase: 'over', currentPlayerId: null, winnerIds: ['a'] });
  });

  it('starts as soon as the next player keys a fresh meld', () => {
    expect(winningBank().press('0').state).toMatchObject({
      phase: 'finalRound',
      currentPlayerId: 'b',
      pool: null,
    });
  });

  it('is won by the highest score, not by whoever started it', () => {
    const game = winningBank().press('7 bank').press('bust');
    expect(game.scores).toEqual({ a: 1_100, b: 2_100, c: 100 });
    expect(game.state).toMatchObject({ phase: 'over', winnerIds: ['b'] });
  });

  it.todo('says what happens when the only player with a winning score is removed');
  it.todo('says what a target change does to scores already banked');
  it.todo('says whether a player can join once it has started');
});

describe('the last final-round bank', () => {
  // C has banked the last turn; A may steal it or pass.
  const lastBank = () => opened().press('1 * bank').press('bust').press('0 bank');
  const bustsByA = (game: Game) =>
    game.state.turns.filter((t) => t.playerId === 'a' && t.outcome === 'busted').length;

  it('offers the next player Steal or Pass only', () => {
    const game = lastBank();
    expect(game.state).toMatchObject({ phase: 'lastSteal', currentPlayerId: 'a' });
    expect(game.accepts('steal')).toBe(true);
    expect(game.accepts('pass')).toBe(true);
    expect(game.accepts('bust')).toBe(false);
    expect(game.accepts('0')).toBe(false);
  });

  it('ends the game on a pass, which is not a bust', () => {
    const turnsBefore = lastBank().state.turns.length;
    const game = lastBank().press('pass');
    expect(game.state).toMatchObject({ phase: 'over', winnerIds: ['a'] });
    expect(game.state.turns).toHaveLength(turnsBefore);
    expect(bustsByA(game)).toBe(0);
  });

  it('ends the game on a busted steal, which leaves the bank in place', () => {
    const game = lastBank().press('steal');
    expect(game.accepts('bust')).toBe(true);
    expect(game.accepts('pass')).toBe(false);
    game.press('bust');
    expect(game.state.phase).toBe('over');
    expect(game.scores).toEqual({ a: 1_100, b: 100, c: 200 });
    expect(bustsByA(game)).toBe(1);
  });

  it('can be stolen, and so can the bank that steals it', () => {
    const game = lastBank().press('steal 0 bank');
    expect(game.scores).toEqual({ a: 1_300, b: 100, c: 100 });
    expect(game.state).toMatchObject({ phase: 'lastSteal', currentPlayerId: 'b' });
    expect(game.press('pass').state).toMatchObject({ phase: 'over', winnerIds: ['a'] });
  });

  it('can be stolen in regular play even when it was an opening turn', () => {
    const game = new Game({ target: 1_000 }).press('1 * bank').press('bust').press('0 bank');
    expect(game.state.pool).toMatchObject({ playerId: 'c', opening: true });
    expect(game.accepts('steal')).toBe(true);
  });
});

describe('a tie for highest', () => {
  // A and B tie on 1,100. C busts the last turn, so A is first in the tiebreak.
  const tied = (settings: Partial<Settings> = {}) =>
    opened(settings).press('1 * bank').press('1 * bank').press('bust');
  // As above, but C banks 100 last and A passes, so B is first and may steal it.
  const tiedAfterPass = () =>
    opened().press('1 * bank').press('1 * bank').press('0 bank').press('pass');
  // All three tie on 1,100. C's bank is passed on by A.
  const threeTied = () =>
    opened().press('1 * bank').press('1 * bank').press('1 * bank').press('pass');

  it('is shared under casual', () => {
    expect(tied({ tiebreak: 'casual' }).state).toMatchObject({
      phase: 'over',
      winnerIds: ['a', 'b'],
      tiebreak: null,
    });
  });

  it('starts a tiebreak among only the tied players under cut-throat', () => {
    const game = tied();
    expect(game.state).toMatchObject({ phase: 'tiebreak', currentPlayerId: 'a', winnerIds: [] });
    expect(game.state.tiebreak).toMatchObject({ highScore: 0, highScorePlayerId: null });
    expect(ids(game)).toEqual(['a', 'b']);
    expect(game.accepts('steal')).toBe(false);
  });

  it('lets the first player start fresh, without changing game scores', () => {
    const game = tiedAfterPass();
    expect(game.state.currentPlayerId).toBe('b');
    game.press('6 bank');
    expect(game.state.tiebreak).toMatchObject({ highScore: 600, highScorePlayerId: 'b' });
    expect(game.scores).toEqual({ a: 1_100, b: 1_100, c: 200 });
  });

  it('lets the first player steal the passed-on bank, without changing game scores', () => {
    const game = tiedAfterPass();
    expect(game.accepts('steal')).toBe(true);
    game.press('steal 0');
    expect(game.state.turn).toMatchObject({ total: 200, diceLeft: 4 });
    game.press('bank');
    expect(game.state.tiebreak).toMatchObject({ highScore: 200, highScorePlayerId: 'b' });
    expect(game.scores).toEqual({ a: 1_100, b: 1_100, c: 200 });
  });

  it('does not let the first player steal their own bank', () => {
    const game = opened().press('1 * bank').press('bust').press('1 * bank').press('pass');
    expect(game.state).toMatchObject({ phase: 'tiebreak', currentPlayerId: 'c', pool: null });
    expect(game.accepts('steal')).toBe(false);
  });

  it('does not let the first player steal an opening turn', () => {
    const game = new Game({ target: 1_000 }).press('0 bank 0 bank bust');
    game.press('1 * bank').press('1 * bank').press('0 bank').press('pass');
    expect(game.state).toMatchObject({ phase: 'tiebreak', currentPlayerId: 'b' });
    expect(game.accepts('steal')).toBe(false);
  });

  it('refuses Bank until the turn total is strictly above the high score', () => {
    const game = tied().press('6 bank').press('1 0');
    expect(game.state.turn.total).toBe(600);
    expect(game.accepts('bank')).toBe(false);
    expect(game.press('.').accepts('bank')).toBe(true);
  });

  it('allows a steal from the turn just before, on tiebreak scores only', () => {
    const game = tied().press('0 bank').press('steal . bank');
    expect(game.state.tiebreak).toMatchObject({ highScore: 150, highScorePlayerId: 'b' });
    expect(game.state.currentPlayerId).toBe('a');
    expect(ids(game)).toEqual(['a', 'b']);
    expect(game.scores).toEqual({ a: 1_100, b: 1_100, c: 100 });
  });

  it('eliminates a player for four 2s without wiping their score', () => {
    const game = tied().press('2 *');
    expect(ids(game)).toEqual(['b']);
    expect(game.scores).toEqual({ a: 1_100, b: 1_100, c: 100 });
    game.press('bust');
    expect(game.state).toMatchObject({ phase: 'over', winnerIds: ['b'] });
    expect(game.scores).toEqual({ a: 1_100, b: 1_100, c: 100 });
  });

  it('ends when one player is left', () => {
    const game = threeTied();
    expect(game.state.currentPlayerId).toBe('b');
    game.press('bust');
    expect(ids(game)).toEqual(['a', 'c']);
    expect(game.state).toMatchObject({ phase: 'tiebreak', currentPlayerId: 'c', pool: null });
    game.press('0 bank').press('bust');
    expect(game.state).toMatchObject({ phase: 'over', currentPlayerId: null, winnerIds: ['c'] });
  });
});
