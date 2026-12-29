import { describe, expect, it } from 'vitest';
import { replay, undoTarget, type EventLog } from '../../../src/rules';
import { anySteal, Game } from './game';

describe('undo', () => {
  it('walks back across turns, after which a refused key is accepted', () => {
    const game = new Game().press('6 bank').press('1 *');
    expect(game.accepts('3')).toBe(false);

    game.undo();
    expect(game.accepts('3')).toBe(true);

    game.undo(2); // B's triple, then A's bank
    expect(game.state.currentPlayerId).toBe('a');
    expect(game.state.turn).toMatchObject({ total: 600, diceLeft: 3 });
    expect(game.scores).toEqual({ a: 0, b: 0, c: 0 });
    expect(game.accepts('*')).toBe(true);
  });

  it('is an event that refers to the event it undoes, and removes nothing', () => {
    const game = new Game().press('6 bank');
    const before = structuredClone(game.log);
    const bank = before.at(-1)!;

    game.undo();
    expect(game.log.slice(0, -1)).toEqual(before);
    expect(game.log.at(-1)).toMatchObject({ type: 'undo', undoes: bank.id });
    expect(game.state).toEqual(new Game().press('6').state);
  });

  it('skips both events on replay, so play continues from the corrected state', () => {
    const game = new Game().press('6 0').undo().press('. bank');
    expect(game.scores).toEqual({ a: 650, b: 0, c: 0 });
    expect(game.state.currentPlayerId).toBe('b');
  });

  it('finds the next event to undo, and never the start of the game', () => {
    const game = new Game().press('6 0');
    expect(undoTarget(game.log)).toBe(3);
    expect(undoTarget(game.undo().log)).toBe(2);
    expect(undoTarget(game.undo().log)).toBeNull();
  });

  it('reverses a rename like any other event', () => {
    const game = new Game().press('6').add({ type: 'renamePlayer', playerId: 'a', name: 'Al' });
    expect(game.player('a').name).toBe('Al');
    game.undo();
    expect(game.player('a').name).toBe('A');
    expect(game.state.turn.total).toBe(600);
  });

  it('restores both players after a banked steal', () => {
    const game = new Game(anySteal).press('6 bank').press('steal 0 bank');
    expect(game.scores).toEqual({ a: 0, b: 700, c: 0 });

    game.undo();
    expect(game.scores).toEqual({ a: 600, b: 0, c: 0 });
    expect(game.state.currentPlayerId).toBe('b');
    expect(game.state.turn).toMatchObject({ total: 700, diceLeft: 2 });
  });

  it('restores a removed player', () => {
    const game = new Game().press('6 bank').press('0');
    const before = game.state;
    expect(game.remove('b').state.players.map((p) => p.id)).toEqual(['a', 'c']);
    expect(game.undo().state).toEqual(before);
  });
});

describe('setting changes', () => {
  it('do not rescore earlier turns, and apply to later ones', () => {
    const game = new Game().press('6 * * bank').change({ ofAKind: 'linear' });
    expect(game.scores).toEqual({ a: 2_400, b: 0, c: 0 });
    expect(game.press('6 * * bank').scores).toEqual({ a: 2_400, b: 1_800, c: 0 });
  });

  it('do not rescore a pool that is then stolen', () => {
    const game = new Game(anySteal).press('6 * * bank').change({ ofAKind: 'linear', triples: { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6 } });
    expect(game.press('steal 0 bank').scores).toEqual({ a: 0, b: 2_500, c: 0 });
  });

  it('do not wipe a player for four 2s scored while the wipe was off', () => {
    const game = new Game({ fourTwosWipe: false }).press('2 * bank').change({ fourTwosWipe: true });
    expect(game.scores).toEqual({ a: 400, b: 0, c: 0 });
    expect(game.press('2 *').state.turn.fourTwos).toBe(true);
  });

  it('can be undone', () => {
    const game = new Game().change({ ofAKind: 'linear' }).undo().press('6 * *');
    expect(game.state.settings.ofAKind).toBe('doubling');
    expect(game.state.turn.total).toBe(2_400);
  });

  it('made mid-turn apply from the next turn', () => {
    const game = new Game().press('6 *').change({ ofAKind: 'linear' }).press('*');
    expect(game.state.turn.total).toBe(2_400);
    expect(game.state.settings.ofAKind).toBe('doubling');
    expect(game.state.nextSettings?.ofAKind).toBe('linear');

    game.press('bank').press('6 * *');
    expect(game.state.turn.total).toBe(1_800);
    expect(game.state.nextSettings).toBeNull();
  });
});

describe('replay', () => {
  it('restores the same state after a reload at any point, mid-turn included', () => {
    const game = new Game(anySteal).press('6 bank').press('steal 0 bank').press('steal . next 0').undo();
    for (let length = 1; length <= game.log.length; length++) {
      const log = game.log.slice(0, length);
      const reloaded = JSON.parse(JSON.stringify(log)) as EventLog;
      expect(replay(reloaded)).toEqual(replay(log));
    }
    expect(game.state.currentPlayerId).toBe('c');
    expect(game.state.turn).toMatchObject({ total: 750, diceLeft: 1 });
    expect(game.scores).toEqual({ a: 0, b: 700, c: 0 });
  });

  it('reports a log it cannot replay instead of guessing', () => {
    expect(() => new Game().press('bank').state).toThrow(/event 2/);
    const outOfOrder = new Game().press('6 0');
    outOfOrder.log.push({ id: 4, at: 0, type: 'undo', undoes: 2 });
    expect(() => outOfOrder.state).toThrow(/event 4/);
  });

  it('does not change the log it is given', () => {
    const game = new Game().press('6 bank').press('0').change({ target: 5_000 }).undo();
    const before = structuredClone(game.log);
    game.log.forEach((event) => Object.freeze(event));
    replay(Object.freeze(game.log));
    expect(game.log).toEqual(before);
  });
});
