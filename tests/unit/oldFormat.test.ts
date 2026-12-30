import { describe, expect, it } from 'vitest';
import { startLog } from '../../src/log';
import { convertOldGames } from '../../src/oldFormat';
import type { EventLog } from '../../src/rules';
import { listGames, loadGame, saveGame } from '../../src/storage';
import { memory } from './memory';
import version1 from './rules/saved/version1.json';

describe('converting games saved before the packed format', () => {
  it('opens them exactly as they were, including the one being played', () => {
    const { data, open } = memory();
    const logs = version1.map(({ log }, i) => [{ ...log[0], at: i }, ...log.slice(1)]) as unknown as EventLog[];
    for (const log of logs) data.set(`marbles.game.${log[0]!.at}`, JSON.stringify(log));
    data.set('marbles.current', 'marbles.game.0');
    const before = [...data.values()].join('').length;

    convertOldGames(open);
    expect(loadGame(open)).toEqual({ status: 'game', log: logs[0] });
    expect(listGames(open).map(({ game }) => game?.log)).toEqual(logs.toReversed());
    expect([...data.values()].join('').length).toBeLessThan(before);

    const converted = new Map(data);
    convertOldGames(open);
    expect(data).toEqual(converted);
  });

  it('leaves everything else alone', () => {
    const { data, open } = memory();
    saveGame(open, startLog([{ name: 'Ann' }, { name: 'Ben' }], 5_000, 1));
    const [start] = startLog([{ name: 'Ann' }, { name: 'Ben' }], 5_000, 2);
    data.set('marbles.game.2', '[{"type":"start"');
    data.set('marbles.game.3', JSON.stringify([start, { id: 2, at: 3, type: 'bank' }]));
    // Its ids don't count up from 1, so packing would change it.
    data.set('marbles.game.4', JSON.stringify([start, { id: 7, at: 3, type: 'bust' }]));
    data.set('marbles.setup', '["not a game"]');
    const before = new Map(data);
    convertOldGames(open);
    expect(data).toEqual(before);
  });

  it('does nothing when storage is blocked', () => {
    const blocked = () => {
      throw new Error('blocked');
    };
    expect(() => convertOldGames(blocked)).not.toThrow();
  });
});
