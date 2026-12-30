import { describe, expect, it } from 'vitest';
import { makeBackup, RefusedBackup, restoreBackup } from '../../src/backup';
import { addRequest, addUndo, startLog } from '../../src/log';
import { pack, unpack } from '../../src/pack';
import { RULES_VERSION, type EventLog } from '../../src/rules';
import { loadPeople, merge, savePeople, type Person } from '../../src/people';
import { saveGame, type Store } from '../../src/storage';
import { memory } from './memory';
import version1 from './rules/saved/version1.json' with { type: 'json' };

const none = { added: 0, extended: 0, same: 0, different: 0 };
const game = (at: number) => startLog([{ name: 'Ann' }, { name: 'Ben' }], 5_000, at);
const bust = (log: EventLog) => addRequest(log, log.at(-1)!.at + 1, { type: 'bust' });

/** A phone with these games on it. */
function phone(...logs: EventLog[]) {
  const memo = memory();
  for (const log of logs) saveGame(memo.open, log);
  // The app does this when it opens.
  loadPeople(memo.open);
  return { ...memo, games: () => new Map([...memo.data].filter(([key]) => key.startsWith('marbles.game.'))) };
}
const fileOf = (...logs: EventLog[]) => makeBackup(phone(...logs).open).text;

describe('a backup', () => {
  it('gives another phone identical games, once', () => {
    const logs = version1.map(({ log }, i) => [{ ...log[0], at: i + 1 }, ...log.slice(1)]);
    const from = phone(...(logs as EventLog[]));
    const to = phone();
    const { text, games, leftOut } = makeBackup(from.open);
    expect([games, leftOut]).toEqual([logs.length, 0]);
    expect(restoreBackup(to.open, text)).toEqual({ ...none, added: logs.length });
    expect(to.games()).toEqual(from.games());
    expect(restoreBackup(to.open, text)).toEqual({ ...none, same: logs.length });
    expect(to.games()).toEqual(from.games());
  });

  it('leaves out games that can’t be opened, and says how many', () => {
    const from = phone(game(1), game(2));
    from.data.set('marbles.game.3', '[{"type":');
    expect(makeBackup(from.open)).toMatchObject({ games: 2, leftOut: 1 });
  });

  it('keeps the games here and the open game', () => {
    const to = phone(game(1));
    restoreBackup(to.open, fileOf(game(2)));
    expect([...to.games().keys()]).toEqual(['marbles.game.1', 'marbles.game.2']);
    expect(to.data.get('marbles.current')).toBe('marbles.game.1');
  });
});

describe('a game that is already here', () => {
  const short = bust(game(1));
  const long = addUndo(bust(short), 9);

  it('gains the presses only the file has', () => {
    const to = phone(short);
    expect(restoreBackup(to.open, fileOf(long))).toEqual({ ...none, extended: 1 });
    expect(to.data.get('marbles.game.1')).toBe(pack(long));
  });

  it('keeps the presses only this phone has', () => {
    const to = phone(long);
    expect(restoreBackup(to.open, fileOf(short))).toEqual({ ...none, same: 1 });
    expect(to.data.get('marbles.game.1')).toBe(pack(long));
  });

  it('is the same game after its players were renamed here, and keeps the names here', () => {
    const named = (log: EventLog, name: string, person?: string) =>
      log.map((e) =>
        e.type === 'start' ? { ...e, players: [{ id: 'p1', name, person }, e.players[1]!] } : e,
      ) as EventLog;
    const to = phone(named(short, 'Josh', 'josh'));
    const before = to.games();
    expect(restoreBackup(to.open, fileOf(named(short, 'Joshua')))).toEqual({ ...none, same: 1 });
    expect(to.games()).toEqual(before);
    expect(restoreBackup(to.open, fileOf(named(long, 'Joshua')))).toEqual({ ...none, extended: 1 });
    expect(to.data.get('marbles.game.1')).toBe(pack(named(long, 'Josh', 'josh')));
  });

  it('is kept if the two went on differently, or if the one here is damaged', () => {
    const to = phone(addUndo(short, 5));
    const before = to.games();
    expect(restoreBackup(to.open, fileOf(long))).toEqual({ ...none, different: 1 });
    expect(to.games()).toEqual(before);
    to.data.set('marbles.game.1', '[{"type":');
    expect(restoreBackup(to.open, fileOf(long))).toEqual({ ...none, different: 1 });
    expect(to.data.get('marbles.game.1')).toBe('[{"type":');
  });
});

describe('saved players', () => {
  const ann = { id: 'ann', name: 'Ann' };
  const ben = { id: 'ben', name: 'Ben' };
  const seats = (...people: Person[]) => people.map(({ id, name }) => ({ name, person: id }));
  const played = (at: number, ...people: Person[]) => startLog(seats(...people), 5_000, at);
  const withPeople = (people: Person[], ...logs: EventLog[]) => {
    const made = phone(...logs);
    savePeople(made.open, people);
    return made;
  };
  const playersOf = (saved: string) => {
    const start = unpack(saved)[0]!;
    return start.type === 'start' ? start.players.map(({ name, person }) => [name, person]) : null;
  };

  it('come back on an empty phone, with changed names, hidden ones and those with no games', () => {
    const people = [{ ...ann, name: 'Annie' }, { ...ben, hidden: true }, { id: 'cat', name: 'Cat' }];
    const from = withPeople(people, played(1, ann, ben));
    const to = phone();
    restoreBackup(to.open, makeBackup(from.open).text);
    expect(loadPeople(to.open)).toEqual(people);
    expect(to.games()).toEqual(from.games());
  });

  it('who are here already stay as they are', () => {
    const to = withPeople([{ ...ann, name: 'Annie' }, ben], played(1, ann, ben));
    const from = withPeople([ann, { ...ben, hidden: true }], played(2, ann, ben));
    restoreBackup(to.open, makeBackup(from.open).text);
    expect(loadPeople(to.open)).toEqual([{ ...ann, name: 'Annie' }, ben]);
  });

  it('with a name that is taken here get that person’s places', () => {
    const other = { id: 'anne', name: 'ANN' };
    const to = withPeople([ann, ben], played(1, ann, ben));
    const from = withPeople([other, ben], played(2, other, ben));
    restoreBackup(to.open, makeBackup(from.open).text);
    expect(loadPeople(to.open)).toEqual([ann, ben]);
    expect(playersOf(to.data.get('marbles.game.2')!)).toEqual([['Ann', 'ann'], ['Ben', 'ben']]);
  });

  it('are never put in two places in one game', () => {
    const second = { id: 'ann 2', name: 'Ann K' };
    const to = withPeople([{ ...ann, name: 'Ann K' }, ben], played(1, ann, ben));
    const from = withPeople([ann, second], played(2, ann, second));
    restoreBackup(to.open, makeBackup(from.open).text);
    expect(loadPeople(to.open)).toEqual([{ ...ann, name: 'Ann K' }, ben, { ...second, name: 'Ann K 2' }]);
    expect(playersOf(to.data.get('marbles.game.2')!)).toEqual([['Ann', 'ann'], ['Ann K', 'ann 2']]);
  });

  it('who were merged here don’t come back from an older backup', () => {
    const old = { id: 'annie', name: 'Annie' };
    const to = withPeople([ann, old, ben], played(1, ann, ben), played(2, old, ben));
    const { text } = makeBackup(to.open);
    merge(to.open, loadPeople(to.open), 'annie', ann);
    const before = new Map(to.data);
    expect(restoreBackup(to.open, text)).toEqual({ ...none, same: 2 });
    expect(to.data).toEqual(before);
  });

  it('are found in the games if the list misses them', () => {
    const to = phone();
    restoreBackup(to.open, JSON.stringify({ marblesBackup: 1, games: [pack(game(1))], people: [] }));
    expect(loadPeople(to.open)).toEqual([ann, ben]);
  });
});

describe('a refused import changes nothing', () => {
  const file = (...games: unknown[]) => JSON.stringify({ marblesBackup: 1, games, people: [] });
  const start = game(2)[0]!;
  const bad: [string, string][] = [
    ['not JSON', 'hello'],
    ['cut short', fileOf(game(2)).slice(0, -5)],
    ['other JSON', '[]'],
    ['null', 'null'],
    ['damaged players', JSON.stringify({ marblesBackup: 1, games: [], people: [{ id: 'ann' }] })],
    ['a newer format', '{"marblesBackup":2,"games":[]}'],
    ['a damaged game after a good one', file(pack(game(2)), '{"start":')],
    ['a game that isn’t text', file(7)],
    ['a press the rules refuse', file(pack([...game(2), { id: 2, at: 3, type: 'bank' }]))],
    ['newer rules', file(pack([{ ...start, rulesVersion: RULES_VERSION + 1 } as typeof start]))],
    ['no start time', file(pack([{ ...start, at: 'x' as never }]))],
  ];
  it.each(bad)('%s', (_, text) => {
    const to = phone(game(1));
    const before = new Map(to.data);
    expect(() => restoreBackup(to.open, text)).toThrow(RefusedBackup);
    expect(to.data).toEqual(before);
  });

  it('storage that fills up partway', () => {
    const to = phone(game(1));
    const before = new Map(to.data);
    const store = to.open();
    let room = 2;
    const full: Store = {
      ...store,
      get length() {
        return store.length;
      },
      setItem: (key, value) => {
        // Putting back the shorter text that was there always fits.
        if (value !== before.get(key) && room-- === 0) throw new Error('full');
        store.setItem(key, value);
      },
    };
    const text = fileOf(bust(game(1)), game(2), game(3));
    expect(() => restoreBackup(() => full, text)).toThrow(RefusedBackup);
    expect(to.data).toEqual(before);
  });
});
