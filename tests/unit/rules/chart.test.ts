import { describe, expect, it } from 'vitest';
import { chartLines } from '../../../src/rules';
import { anySteal, Game } from './game';

const line = (game: Game, id: string) => chartLines(game.state).find((l) => l.playerId === id)!;
/** Each point as [round, solid, stub]. */
const plot = (game: Game, id: string) =>
  line(game, id).points.map((p) => [p.round, p.solid, p.stub]);

describe('the score chart', () => {
  it('plots banks, and a bust as a flat line with a stub for the points lost', () => {
    const game = new Game({}, ['a', 'b']).press('6 0 bank bust 3 bust');
    expect(line(game, 'a').start).toBe(0);
    expect(plot(game, 'a')).toEqual([
      [1, 700, null],
      [2, 700, 1_000],
    ]);
    expect(plot(game, 'b')).toEqual([[1, 0, 0]]);
  });

  it('drops a stolen gain back, and leaves its whole height as a stub', () => {
    const game = new Game(anySteal).press('0 bank bust bust 6 bank steal 0 bank');
    expect(plot(game, 'a')).toEqual([
      [1, 100, null],
      [2, 100, 700],
    ]);
    expect(plot(game, 'b').at(-1)).toEqual([2, 700, null]);
    expect(line(game, 'b').points.at(-1)!.turn.steal).toBe(true);
    game.undo();
    expect(plot(game, 'a').at(-1)).toEqual([2, 700, null]);
  });

  it('sizes a busted steal to the whole turn, and leaves the earlier gain alone', () => {
    const game = new Game(anySteal).press('6 bank steal 0 bust');
    expect(plot(game, 'a')).toEqual([[1, 600, null]]);
    expect(plot(game, 'b')).toEqual([[1, 0, 700]]);
  });

  it('marks only the latest victim in a chain of steals', () => {
    const game = new Game(anySteal).press('6 bank steal 0 bank steal 0 bank');
    expect(plot(game, 'a')).toEqual([[1, 0, 600]]);
    expect(plot(game, 'b')).toEqual([[1, 0, 700]]);
    expect(plot(game, 'c')).toEqual([[1, 800, null]]);
  });

  it('drops to zero for four 2s', () => {
    const game = new Game({}, ['a', 'b']).press('6 0 bank bust 2 * bust');
    expect(plot(game, 'a').at(-1)).toEqual([2, 0, null]);
  });

  it('starts a late joiner in the round they joined', () => {
    const game = new Game({}, ['a', 'b']).press('0 bank 0 bank 0 bank');
    game.add({ type: 'addPlayer', player: { id: 'd', name: 'D' } }).press('0 bank 0 bank 0 bank');
    expect(line(game, 'd').start).toBe(1);
    expect(plot(game, 'd')).toEqual([[2, 100, null]]);
    expect(plot(game, 'a').at(-1)).toEqual([3, 300, null]);
  });

  it('follows renames, and leaves out removed players', () => {
    const game = new Game().press('0 bank').add({ type: 'renamePlayer', playerId: 'a', name: 'Al' });
    expect(chartLines(game.remove('b').state).map((l) => l.name)).toEqual(['Al', 'C']);
  });

  it('plots tiebreak turns as the game-end score plus that turn, even when stolen', () => {
    const game = new Game({ target: 500, openingScore: 0 }, ['a', 'b']).press('1 bank 1 bank');
    expect(game.state.phase).toBe('tiebreak');
    game.press('0 bank steal 0 bank 3 bust');
    expect(game.state.winnerIds).toEqual(['b']);
    expect(plot(game, 'a')).toEqual([
      [1, 500, null],
      [2, 600, null],
      [3, null, 800],
    ]);
    expect(plot(game, 'b')).toEqual([
      [1, 500, null],
      [2, 700, null],
    ]);
  });

  it('starts the tiebreak level when one tied player had fewer turns', () => {
    // B starts the final round in round 2, so A's last turn is in round 3.
    const game = new Game({ target: 500, openingScore: 0 }, ['a', 'b']);
    game.press('0 bank 0 bank 0 bank 4 bank 3 bank');
    expect(game.state.phase).toBe('lastSteal');
    game.press('pass');
    expect(game.state.phase).toBe('tiebreak');
    game.press('0 bank 0 0 bank');
    expect(plot(game, 'a').at(-1)).toEqual([4, 600, null]);
    expect(plot(game, 'b').map(([round]) => round)).toEqual([1, 2, 4]);
  });
});
