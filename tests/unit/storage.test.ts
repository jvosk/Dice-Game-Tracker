import { describe, expect, it } from 'vitest';
import { addRequest, addUndo, nextPlayerId, startLog } from '../../src/log';
import { deleteGame, listGames, loadDraft, loadGame, saveDraft, saveGame, type Store } from '../../src/storage';
import { memory } from './memory';

describe('the log', () => {
  const log = startLog([{ name: 'Ann' }, { name: 'Ben' }], 5_000, 1);

  it('never reuses a player id, even after an undo or a removal', () => {
    expect(nextPlayerId(log)).toBe('p3');
    const player = { id: 'p3', name: 'Cat' };
    const joined = addRequest(log, 2, { type: 'addPlayer', player });
    expect(nextPlayerId(addUndo(joined, 3))).toBe('p4');
    expect(nextPlayerId(addRequest(joined, 3, { type: 'removePlayer', playerId: 'p3' }))).toBe('p4');
  });

  it('leaves refused input out', () => {
    expect(addRequest(log, 2, { type: 'bank' })).toBe(log);
  });

  it('adds an undo instead of deleting, and stops at the start', () => {
    const undone = addUndo(addRequest(log, 2, { type: 'bust' }), 3);
    expect(undone.map((event) => event.type)).toEqual(['start', 'bust', 'undo']);
    expect(addUndo(undone, 4)).toBe(undone);
  });
});

describe('storage', () => {
  it('loads the game it saved, and keeps earlier games', () => {
    const { data, open } = memory();
    expect(loadGame(open)).toEqual({ status: 'none' });
    saveGame(open, startLog([{ name: 'Ann' }, { name: 'Ben' }], 5_000, 1));
    const second = startLog([{ name: 'Cat' }, { name: 'Dan' }], 5_000, 2);
    saveGame(open, second);
    expect(loadGame(open)).toEqual({ status: 'game', log: second });
    expect(data.has('marbles.game.1')).toBe(true);
  });

  it('reports a damaged game and leaves it stored', () => {
    const { data, open } = memory();
    saveGame(open, startLog([{ name: 'Ann' }, { name: 'Ben' }], 5_000, 1));
    data.set('marbles.game.1', '[{"type":"start"');
    expect(loadGame(open)).toEqual({ status: 'unreadable' });
    expect(data.get('marbles.game.1')).toBe('[{"type":"start"');
  });

  it('lists every game, newest first, and a damaged one doesn’t hide the rest', () => {
    const { data, open } = memory();
    expect(listGames(open)).toEqual([]);
    for (const at of [9, 10, 11]) saveGame(open, startLog([{ name: 'Ann' }, { name: 'Ben' }], 5_000, at));
    saveDraft(open, { names: ['Ann', ''], target: '' });
    data.set('marbles.game.10', '[{"type":"start"');
    const games = listGames(open);
    expect(games.map((saved) => saved.at)).toEqual([11, 10, 9]);
    expect(games.map((saved) => saved.game?.state.players.length)).toEqual([2, undefined, 2]);
  });

  it('deletes only the game it is given', () => {
    const { data, open } = memory();
    for (const at of [1, 10, 11]) saveGame(open, startLog([{ name: 'Ann' }, { name: 'Ben' }], 5_000, at));
    deleteGame(open, 1);
    expect(listGames(open).map((saved) => saved.at)).toEqual([11, 10]);
    expect(data.get('marbles.current')).toBe('marbles.game.11');
  });

  it('reports a refused save', () => {
    const blocked = (): Store => {
      throw new Error('blocked');
    };
    expect(saveGame(blocked, startLog([{ name: 'Ann' }, { name: 'Ben' }], 5_000, 1))).toBe(false);
  });
});

describe('the setup draft', () => {
  it('is kept until cleared, and ignored if damaged', () => {
    const { data, open } = memory();
    expect(loadDraft(open)).toBeNull();
    const draft = { names: ['Ann', 'Cat'], adding: 'Da', target: '' };
    saveDraft(open, draft);
    expect(loadDraft(open)).toEqual(draft);
    data.set('marbles.setup', '{"names":["Ann",""],"target":""}');
    expect(loadDraft(open)).toEqual({ names: ['Ann'], target: '' });
    data.set('marbles.setup', '{"names":"Ann"}');
    expect(loadDraft(open)).toBeNull();
    saveDraft(open, null);
    expect(data.size).toBe(0);
  });
});
