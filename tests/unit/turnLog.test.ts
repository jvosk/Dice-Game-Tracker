import { describe, expect, it } from 'vitest';
import { exactWelfare } from '../../src/rules';
import { turnLog } from '../../src/turnLog';
import { anySteal, Game } from './rules/game';

/** Each entry as one line, to read like the screen does. */
const lines = (game: Game) =>
  turnLog(game.log).map((e) =>
    e.kind === 'turn' ? [e.name, e.result, e.score, ...e.details].join(' | ') : e.text,
  );

describe('turnLog', () => {
  it('has nothing to say about a game that never got going', () => {
    expect(lines(new Game())).toEqual([]);
    expect(lines(new Game().press('6 bank').undo(2))).toEqual([]);
  });

  it('groups turns by round and leaves out what was undone', () => {
    const game = new Game({}, ['a', 'b']).press('6 * next 0 bank').press('3').undo().press('1 bust');
    expect(lines(game.press('2 * bust'))).toEqual([
      'Turn 1',
      'A | +1,300 | 1,300 | 6666, 1',
      'B | bust on 500 | 0 | 111',
      'Turn 2',
      'A | wiped | 0 | 2222',
    ]);
  });

  it('tells a steal from a failed one, and marks the turn that lost its points', () => {
    const game = new Game(anySteal).press('6 bank').press('steal 0 bank').press('steal bust');
    expect(lines(game)).toEqual([
      'Turn 1',
      'A | +600 | 600 | 666 | stolen by the next player',
      'B | +700 | 700 | stole 600 from A | 1',
      'C | bust on 700 | 0 | tried to steal 700 from B',
    ]);
  });

  it('says who got the points of a bank that went over', () => {
    const game = new Game({ ...exactWelfare, target: 1_000 }, ['a', 'b']).press('6 bank bust 6 bank');
    expect(lines(game).at(-1)).toBe('A | over with 600 | 600 | 666 | A went over: B gets 600');
  });

  it('notes changes between turns, and points left unbanked', () => {
    const game = new Game().press('6 bank').change({ target: 5_000 }).remove('c').press('0');
    expect(lines(game).slice(2)).toEqual([
      'Points to win: 5,000',
      'C removed',
      'B was on 100, not banked',
    ]);
  });

  it('sets a tiebreak apart, without game scores', () => {
    const game = new Game({ target: 500 }, ['a', 'b']).press('1 bank 1 bank').press('0 bank bust');
    expect(lines(game).slice(3)).toEqual(['Tiebreak, turn 2', 'A | +100 |  | 1', 'B | bust | ']);
  });
});
