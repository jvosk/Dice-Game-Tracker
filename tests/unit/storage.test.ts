import { describe, expect, it } from 'vitest';
import { addRequest, addUndo, nextPlayerId, startLog } from '../../src/log';
import { loadDraft, loadGame, saveDraft, saveGame, type Store } from '../../src/storage';

function memory() {
  const data = new Map<string, string>();
  const store: Store = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
  return { data, open: () => store };
}

describe('the log', () => {
  const log = startLog(['Ann', 'Ben'], 5_000, 1);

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
    saveGame(open, startLog(['Ann', 'Ben'], 5_000, 1));
    const second = startLog(['Cat', 'Dan'], 5_000, 2);
    saveGame(open, second);
    expect(loadGame(open)).toEqual({ status: 'game', log: second });
    expect(data.has('marbles.game.1')).toBe(true);
  });

  it('reports a damaged game and leaves it stored', () => {
    const { data, open } = memory();
    saveGame(open, startLog(['Ann', 'Ben'], 5_000, 1));
    data.set('marbles.game.1', '[{"type":"start"');
    expect(loadGame(open)).toEqual({ status: 'unreadable' });
    expect(data.get('marbles.game.1')).toBe('[{"type":"start"');
  });

  it('reports a refused save', () => {
    const blocked = (): Store => {
      throw new Error('blocked');
    };
    expect(saveGame(blocked, startLog(['Ann', 'Ben'], 5_000, 1))).toBe(false);
  });
});

describe('the setup draft', () => {
  it('is kept until cleared, and ignored if damaged', () => {
    const { data, open } = memory();
    expect(loadDraft(open)).toBeNull();
    const draft = { names: ['Ann', '', 'Cat'], target: '' };
    saveDraft(open, draft);
    expect(loadDraft(open)).toEqual(draft);
    data.set('marbles.setup', '{"names":"Ann"}');
    expect(loadDraft(open)).toBeNull();
    saveDraft(open, null);
    expect(data.size).toBe(0);
  });
});
