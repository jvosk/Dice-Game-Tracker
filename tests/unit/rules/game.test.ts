import { describe, expect, it } from 'vitest';
import type { Settings } from '../../../src/rules';
import { anySteal, Game } from './game';

/** Everyone banks 100 to open, so A is on turn and later banks are not openings. */
const opened = (settings: Partial<Settings> = {}) =>
  new Game({ target: 1_000, ...settings }).press('0 bank 0 bank 0 bank');

const ids = (game: Game) => game.state.tiebreak?.players.filter((p) => p.in).map((p) => p.id);

describe('stealing', () => {
  it('passes the whole pool along a chain of banked steals', () => {
    const game = new Game(anySteal).press('6 bank').press('steal 0 bank');
    expect(game.scores).toEqual({ a: 0, b: 700, c: 0 });
    expect(game.press('steal . bank').scores).toEqual({ a: 0, b: 0, c: 750 });
  });

  it('leaves the pool with the previous player when the steal busts', () => {
    const game = new Game(anySteal).press('6 bank').press('steal 0 bank').press('steal . bust');
    expect(game.scores).toEqual({ a: 0, b: 700, c: 0 });
    expect(game.state.pool).toBeNull();
    expect(game.accepts('steal')).toBe(false);
  });

  it('is refused after an opening turn by default, but not after later turns', () => {
    const game = new Game().press('6 0 bank');
    expect(game.state.pool).toBeNull();
    expect(game.accepts('steal')).toBe(false);
    expect(game.press('bust bust').press('0 bank').accepts('steal')).toBe(true);
  });

  it('is allowed after an opening turn when the setting is on', () => {
    const game = new Game(anySteal).press('6 0 bank');
    expect(game.state.pool).toEqual({ playerId: 'a', points: 700, diceLeft: 2, opening: true });
    expect(game.accepts('steal')).toBe(true);
    expect(game.press('steal 0 bank').scores).toEqual({ a: 0, b: 800, c: 0 });
  });

  it('makes a player whose opening turn was stolen open again', () => {
    const game = new Game(anySteal).press('6 0 bank').press('steal 0 bank');
    expect(game.player('a')).toMatchObject({ onBoard: false, turnsOnBoard: 0 });
    expect(game.player('b')).toMatchObject({ onBoard: true, turnsOnBoard: 0 });
    expect(game.press('bust').press('0 bank').state.pool).toMatchObject({ opening: true });
  });

  it('leaves a player on the board when a later turn is stolen', () => {
    const game = opened().press('0 bank').press('steal 0 bank');
    expect(game.player('a')).toMatchObject({ score: 100, onBoard: true, turnsOnBoard: 1 });
  });
});

describe('turns on the board', () => {
  it('resets only the wiped player', () => {
    const game = opened().press('0 bank 0 bank 0 bank').press('2 * bust');
    expect(game.player('a')).toMatchObject({ score: 0, onBoard: false, turnsOnBoard: 0 });
    expect(game.player('b')).toMatchObject({ score: 200, onBoard: true, turnsOnBoard: 1 });
    expect(game.player('c')).toMatchObject({ score: 200, onBoard: true, turnsOnBoard: 1 });
  });

  it('counts busted turns, but not turns before opening', () => {
    const game = new Game().press('bust bust bust').press('0 bank bust bust').press('bust');
    expect(game.player('a')).toMatchObject({ onBoard: true, turnsOnBoard: 1 });
    expect(game.player('b')).toMatchObject({ onBoard: false, turnsOnBoard: 0 });
  });

  it('continues after a wipe when reopening is off', () => {
    const game = opened({ reopenAfterWipe: false }).press('0 bank 0 bank 0 bank').press('2 * bust');
    expect(game.player('a')).toMatchObject({ score: 0, onBoard: true, turnsOnBoard: 2 });
  });
});

describe('removing a player', () => {
  it('leaves their live pool for the next player', () => {
    const game = new Game(anySteal).press('6 bank').remove('a');
    expect(game.state.currentPlayerId).toBe('b');
    expect(game.press('steal 0 bank').scores).toEqual({ b: 700, c: 0 });
  });

  it('leaves the pool when the player about to choose is removed', () => {
    const game = new Game(anySteal).press('6 bank').remove('b');
    expect(game.state.currentPlayerId).toBe('c');
    expect(game.state.pool).toMatchObject({ playerId: 'a', points: 600, diceLeft: 3 });
  });

  it('discards the melds of a player removed mid-steal, and the pool stays', () => {
    const game = new Game(anySteal).press('6 bank').press('steal 0').remove('b');
    expect(game.state.currentPlayerId).toBe('c');
    expect(game.state.turn).toMatchObject({ melds: [], total: 0, diceLeft: 6 });
    expect(game.state.pool).toMatchObject({ playerId: 'a', points: 600, diceLeft: 3 });
    expect(game.scores).toEqual({ a: 600, c: 0 });
  });

  it('returns the pool when a player who started fresh is removed mid-turn', () => {
    const game = opened().press('0 bank').press('6').remove('b');
    expect(game.state.currentPlayerId).toBe('c');
    expect(game.state.pool).toMatchObject({ playerId: 'a', points: 100, diceLeft: 5 });
  });

  it('makes the last player left the winner, and Undo reverts that', () => {
    const game = opened().press('6').remove('a');
    const before = game.state;
    expect(game.remove('b').state).toMatchObject({
      phase: 'over',
      currentPlayerId: null,
      winnerIds: ['c'],
    });
    expect(game.undo().state).toEqual(before);
  });
});

describe('joining', () => {
  it('puts a new player at the end of the order, on zero and not yet open', () => {
    const game = opened().add({ type: 'addPlayer', player: { id: 'd', name: 'D' } });
    expect(game.player('d')).toMatchObject({ score: 0, onBoard: false });
    game.press('bust bust bust');
    expect(game.state.currentPlayerId).toBe('d');
    expect(game.press('bust').state.currentPlayerId).toBe('a');
  });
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

  it('gives way to regular play when nobody left has a winning score', () => {
    const game = winningBank().press('0 bank').remove('a');
    expect(game.state).toMatchObject({ phase: 'play', currentPlayerId: 'c' });
    expect(game.press('bust').state).toMatchObject({ phase: 'play', currentPlayerId: 'b' });
  });

  it('carries on after a removal when someone left has a winning score', () => {
    const game = winningBank().press('7 bank').remove('a');
    expect(game.state).toMatchObject({ phase: 'finalRound', currentPlayerId: 'c' });
    expect(game.press('bust').state).toMatchObject({ phase: 'over', winnerIds: ['b'] });
  });

  it('is not started by a removed player whose fresh start is discarded', () => {
    const game = winningBank().press('0').remove('b');
    expect(game.state).toMatchObject({ phase: 'play', currentPlayerId: 'c' });
    expect(game.press('steal 0 bank').scores).toEqual({ a: 100, c: 1_200 });
  });

  it('passes the choice on when the last player due is removed', () => {
    const game = winningBank().press('0 bank').remove('c');
    expect(game.state).toMatchObject({ phase: 'lastSteal', currentPlayerId: 'a' });
  });

  it('starts only on the next winning bank after the target is lowered', () => {
    const game = opened().press('6 bank').change({ target: 500 });
    expect(game.press('0 bank').state.phase).toBe('play'); // A has 700, B 200
    expect(game.press('0 bank').state.phase).toBe('play');
    game.press('0 bank'); // A banks 800
    expect(game.press('0').state.phase).toBe('finalRound');
  });

  it('carries on when the target is raised', () => {
    const game = winningBank().press('bust').change({ target: 5_000 });
    expect(game.state.phase).toBe('finalRound');
    expect(game.press('bust').state).toMatchObject({ phase: 'over', winnerIds: ['a'] });
  });

  it('carries on when the target is raised right after a winning opening turn', () => {
    const game = new Game({ target: 1_000 }).press('1 * bank').change({ target: 5_000 });
    expect(game.state).toMatchObject({ phase: 'finalRound', lastTurnsDue: ['b', 'c'] });
    expect(game.press('bust bust').state).toMatchObject({ phase: 'over', winnerIds: ['a'] });
  });

  it('refuses an eleventh player, until someone leaves', () => {
    const game = new Game({}, [...'abcdefghij']);
    const join = { type: 'addPlayer', player: { id: 'k', name: 'K' } } as const;
    expect(game.allows(join)).toBe(false);
    expect(game.remove('c').allows(join)).toBe(true);
  });

  it('gives a late joiner the first free colour, and recolours no one else', () => {
    const game = new Game({}, ['a', 'b', 'c', 'd']).remove('b');
    game.add({ type: 'addPlayer', player: { id: 'e', name: 'E' } });
    expect(game.state.players.map((p) => p.colour)).toEqual([0, 2, 3, 1]);
  });

  it('refuses new players once it has started', () => {
    const join = { type: 'addPlayer', player: { id: 'd', name: 'D' } } as const;
    expect(winningBank().allows(join)).toBe(true);
    expect(winningBank().press('0').allows(join)).toBe(false);
    expect(winningBank().press('bust').allows(join)).toBe(false);
  });

  it('starts at once after a winning opening turn, which cannot be stolen', () => {
    const game = new Game({ target: 1_000 }).press('1 * bank');
    expect(game.state).toMatchObject({ phase: 'finalRound', currentPlayerId: 'b', pool: null });
    expect(game.press('bust bust').state).toMatchObject({ phase: 'over', winnerIds: ['a'] });
  });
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

  it('ends the game at once when it was an opening turn, which cannot be stolen', () => {
    const game = new Game({ target: 1_000 }).press('1 * bank').press('bust').press('0 bank');
    expect(game.state).toMatchObject({ phase: 'over', winnerIds: ['a'] });
  });

  it('can be stolen after an opening turn when the setting is on', () => {
    const game = new Game({ target: 1_000, ...anySteal }).press('1 * bank').press('bust').press('0 bank');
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

  it('lets the first player steal the last bank even when it was an opening turn', () => {
    const game = new Game({ target: 1_000 }).press('0 bank 0 bank bust');
    game.press('1 * bank').press('1 * bank').press('0 bank');
    expect(game.state).toMatchObject({ phase: 'tiebreak', currentPlayerId: 'a' });
    expect(game.state.pool).toMatchObject({ playerId: 'c', points: 100, opening: true });
    expect(game.press('steal 0 bank').scores).toEqual({ a: 1_100, b: 1_100, c: 100 });
    expect(game.state.tiebreak).toMatchObject({ highScore: 200, highScorePlayerId: 'a' });
  });

  it('offers nothing to steal after a bust', () => {
    const game = threeTied().press('0 bank').press('steal bust');
    expect(ids(game)).toEqual(['a', 'b']);
    expect(game.state).toMatchObject({ currentPlayerId: 'a', pool: null });
    expect(game.state.tiebreak).toMatchObject({ highScore: 100, highScorePlayerId: 'b' });
  });

  it('moves on when the player on turn is removed', () => {
    const game = threeTied().press('0').remove('b');
    expect(ids(game)).toEqual(['a', 'c']);
    expect(game.state).toMatchObject({ phase: 'tiebreak', currentPlayerId: 'c', pool: null });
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

describe('last turns due', () => {
  it('lists who has yet to finish a last turn, once the final round is on', () => {
    const game = new Game({ target: 500 }).press('bust 0');
    expect(game.state.lastTurnsDue).toEqual([]);
    game.press('1 bank');
    expect(game.state.lastTurnsDue).toEqual(['c', 'a']);
    expect(game.press('0').state.lastTurnsDue).toEqual(['c', 'a']);
    expect(game.press('bust').state.lastTurnsDue).toEqual(['a']);
    expect(game.press('bust').state.lastTurnsDue).toEqual([]);
  });
});
