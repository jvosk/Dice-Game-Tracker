import { describe, expect, it } from 'vitest';
import { pack, unpack } from '../../src/pack';
import type { EventBody, EventLog } from '../../src/rules';
import { action, Game } from './rules/game';
import version1 from './rules/saved/version1.json';

const logOf = (...bodies: EventBody[]) => {
  const game = new Game();
  for (const body of bodies) game.add(body);
  return game.log;
};

describe('a packed game', () => {
  it.each(version1)('unpacks exactly as it was: $name', ({ log }) => {
    const packed = pack(log as unknown as EventLog);
    expect(JSON.stringify(unpack(packed))).toBe(JSON.stringify(log));
    expect(packed.length).toBeLessThan(JSON.stringify(log).length);
  });

  it('keeps every code it has ever used', () => {
    const keys = ['1', '2', '3', '4', '5', '6', '0', '.', '*', '7', '8', 'next', 'steal', 'bank', 'bust', 'pass'];
    const specials = (['twoTriples', 'fourAndPair', 'fullHouse'] as const).map(
      (kind): EventBody => ({ type: 'meld', meld: { kind } }),
    );
    const log = logOf(...keys.map(action), ...specials);
    // Never change this text: games on people's phones are saved in it.
    const presses = '1rs 2rs 3rs 4rs 5rs 6rs 0rs .rs *rs 7rs 8rs +rs srs Brs -rs prs trs frs hrs';
    expect(JSON.parse(pack(log))).toEqual({ start: log[0], presses, rest: [] });
    expect(unpack(pack(log))).toEqual(log);
  });

  it('keeps events that have no code, in order', () => {
    const log = logOf(
      { type: 'settings', changes: { target: 5_000 } },
      { type: 'bust' },
      { type: 'undo', undoes: 3 },
      { type: 'addPlayer', player: { id: 'p4', name: 'Zoë "Z" ! 1' } },
      { type: 'renamePlayer', playerId: 'p4', name: 'Zed' },
      { type: 'removePlayer', playerId: 'p4' },
      { type: 'bank', to: 'b' },
    );
    expect(unpack(pack(log))).toEqual(log);
  });

  it('keeps details it doesn’t know about', () => {
    const [start, bust] = logOf({ type: 'bust' });
    const log = [{ ...start, venue: 'Pub' }, { ...bust, note: 'x' }] as unknown as EventLog;
    expect(unpack(pack(log))).toEqual(log);
  });

  it('keeps the times when the phone’s clock goes back', () => {
    const [start, ...events] = logOf({ type: 'bust' }, { type: 'bust' });
    const log = [start!, { ...events[0]!, at: start!.at - 3_600_000 }, events[1]!];
    expect(unpack(pack(log))).toEqual(log);
  });

  it('is refused if damaged, not misread', () => {
    const packed = pack(logOf({ type: 'bust' }));
    for (const damage of ['?rs', '-', '!rs']) {
      expect(() => unpack(packed.replace('-rs', damage))).toThrow();
    }
  });
});
