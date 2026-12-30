import { describe, expect, it } from 'vitest';
import { addRequest, addUndo, startLog } from '../../src/log';
import {
  change,
  enrol,
  everyone,
  loadPeople,
  merge,
  hasPlayed,
  opponents,
  personAt,
  reseat,
  tidy,
} from '../../src/people';
import { replay } from '../../src/rules';
import { listGames, loadGame, saveGame } from '../../src/storage';
import { turnLog } from '../../src/turnLog';
import { memory } from './memory';

const names = (people: Parameters<typeof everyone>[0]) => everyone(people).map((p) => p.name);

describe('the player list', () => {
  const { people } = enrol([], ['Josh', 'Joshua', 'Ann']);

  it('finds a name in any capitals, and adds only new ones', () => {
    const again = enrol(people, [' josh ', 'Ben']);
    expect(again.seats).toEqual([
      { name: 'Josh', person: 'josh' },
      { name: 'Ben', person: 'ben' },
    ]);
    expect(names(again.people)).toEqual(['Ann', 'Ben', 'Josh', 'Joshua']);
    expect(enrol(people, ['ann']).people).toBe(people);
  });

  it('keeps a renamed person apart from someone new with their old name', () => {
    const renamed = change(people, 'josh', { name: 'Josh V' });
    const { people: both, seats } = enrol(renamed, ['Josh']);
    expect(seats).toEqual([{ name: 'Josh', person: 'josh 2' }]);
    expect(personAt(both, seats[0]!)?.name).toBe('Josh');
    expect(personAt(both, { name: 'Josh' })?.name).toBe('Josh V');
  });
});

describe('saving the player list', () => {
  it('starts from the names in saved games, once', () => {
    const { open } = memory();
    expect(loadPeople(open)).toEqual([]);
    saveGame(open, startLog([{ name: 'ann' }, { name: 'Ben' }], 5_000, 1));
    saveGame(open, startLog([{ name: 'Ann' }, { name: 'Cat' }], 5_000, 2));
    const people = loadPeople(open);
    expect(names(people)).toEqual(['Ann', 'Ben', 'Cat']);
    saveGame(open, startLog([{ name: 'Dan' }, { name: 'Eve' }], 5_000, 3));
    expect(loadPeople(open)).toEqual(people);
  });

  it('is remade from the games if damaged, with the same ids', () => {
    const { data, open } = memory();
    saveGame(open, startLog([{ name: 'Josh', person: 'josh 2' }, { name: 'Ben' }], 5_000, 1));
    for (const damaged of ['[{', '[{"id":"josh"}]', '{}']) {
      data.set('marbles.people', damaged);
      expect(loadPeople(open).map((p) => p.id)).toEqual(['josh 2', 'ben']);
    }
  });
});

describe('who is playing', () => {
  it('follows a rename and its undo, and is known for late joiners', () => {
    const { seats } = enrol([], ['Ann', 'Ben']);
    const start = startLog(seats, 5_000, 1);
    const player = { id: 'p3', name: 'Cat', person: 'cat' };
    const joined = addRequest(start, 2, { type: 'addPlayer', player });
    const who = (log: typeof start) => replay(log).players.map((p) => p.person);
    expect(who(joined)).toEqual(['ann', 'ben', 'cat']);
    const renamed = addRequest(joined, 3, {
      type: 'renamePlayer',
      playerId: 'p1',
      name: 'Dan',
      person: 'dan',
    });
    expect(who(renamed)).toEqual(['dan', 'ben', 'cat']);
    expect(who(addUndo(renamed, 4))).toEqual(['ann', 'ben', 'cat']);

    // Saving and loading keeps who they are.
    const { open } = memory();
    saveGame(open, renamed);
    expect(loadGame(open)).toEqual({ status: 'game', log: renamed });
  });
});

describe('merging two people', () => {
  const josh = { id: 'josh', name: 'Josh V' };
  const { people } = enrol([josh], ['Joshua', 'Ann']);
  const old = startLog([{ name: 'Joshua' }, { name: 'Ann' }], 5_000, 1);

  it('replaces the name in every saved game for good, and changes nothing else', () => {
    const { data, open } = memory();
    const played = addRequest(addRequest(old, 2, { type: 'bust' }), 3, { type: 'bust' });
    const joined = addRequest(startLog([{ name: 'Ann' }, { name: 'Ben' }], 5_000, 4), 5, {
      type: 'addPlayer',
      player: { id: 'p3', name: 'Joshua', person: 'joshua' },
    });
    const renamed = addRequest(startLog([{ name: 'Ann' }, { name: 'Ben' }], 5_000, 6), 7, {
      type: 'renamePlayer',
      playerId: 'p2',
      name: 'Joshua',
      person: 'joshua',
    });
    saveGame(open, played);
    saveGame(open, renamed);
    saveGame(open, joined);
    data.set('marbles.game.9', '[{');
    const left = merge(open, people, 'joshua', josh)!;
    expect(names(left)).toEqual(['Ann', 'Josh V']);
    expect(loadPeople(open)).toEqual(left);
    // The only trace of the old name would be in these values.
    expect([...data.values()].join()).not.toMatch(/joshua/i);
    expect(data.get('marbles.game.9')).toBe('[{');
    expect(data.get('marbles.current')).toBe('marbles.game.4');
    const game = listGames(open).find(({ at }) => at === 1)!.game!;
    expect(game.state.turns).toEqual(replay(played).turns);
    expect(game.log.slice(1)).toEqual(played.slice(1));
    // The name is free for someone else, who starts with no games.
    const { people: next, seats } = enrol(left, ['Joshua']);
    expect(game.state.players.map((p) => personAt(next, p)?.name)).toEqual(['Josh V', 'Ann']);
    expect(seats[0]!.name).toBe('Joshua');
  });

  it('keeps both people if the phone refuses to save', () => {
    const { open } = memory();
    saveGame(open, old);
    const full = () => ({ ...open(), key: open().key, length: 1, setItem: () => { throw new Error('full'); } });
    expect(merge(full, people, 'joshua', josh)).toBeNull();
  });

  it('is only for people who never shared a game, ignoring undone mistakes', () => {
    const cat = { id: 'p3', name: 'Cat', person: 'cat' };
    const joined = addRequest(old, 2, { type: 'addPlayer', player: cat });
    expect([...opponents([joined], 'ann')].sort()).toEqual(['cat', 'joshua']);
    expect([...opponents([addUndo(joined, 3)], 'ann')]).toEqual(['joshua']);
    const gone = addRequest(joined, 3, { type: 'removePlayer', playerId: 'p3' });
    expect(opponents([gone], 'cat').has('ann')).toBe(false);
    const turns = [2, 3, 4].reduce((log, at) => addRequest(log, at + 1, { type: 'bust' }), joined);
    const left = addRequest(turns, 9, { type: 'removePlayer', playerId: 'p3' });
    expect([...opponents([left], 'cat')].sort()).toEqual(['ann', 'joshua']);
    // A corrected spelling is the same place, so the two can be merged.
    const typo = addRequest(old, 2, { type: 'renamePlayer', playerId: 'p1', name: 'Josh', person: 'josh' });
    expect(opponents([typo], 'joshua').has('josh')).toBe(false);
    expect(turnLog(reseat(typo, 'joshua', { id: 'josh', name: 'Josh' }))).toEqual([]);
  });
});

describe('a name typed by mistake', () => {
  const ann = { id: 'ann', name: 'Ann' };
  const typo = { id: 'jsoh', name: 'Jsoh' };
  const added = new Map([[typo.id, typo]]);
  const log = startLog([{ name: 'Jsoh', person: 'jsoh' }, { name: 'Ann', person: 'ann' }], 5_000, 1);
  const fixed = addRequest(log, 2, { type: 'renamePlayer', playerId: 'p1', name: 'Josh', person: 'josh' });

  it('goes once corrected, and comes back with an undo', () => {
    expect(tidy([ann, typo], added, [log], replay(log))).toEqual([ann, typo]);
    const left = tidy([ann, typo], added, [fixed], replay(fixed));
    expect(left).toEqual([ann]);
    const undone = addUndo(fixed, 3);
    expect(tidy(left, added, [undone], replay(undone))).toEqual([ann, typo]);
  });

  it('stays if they are in another game, or were already on the list', () => {
    expect(hasPlayed([fixed], 'jsoh')).toBe(false);
    expect(tidy([ann, typo], added, [fixed, log], replay(fixed))).toEqual([ann, typo]);
    expect(tidy([ann, typo], new Map(), [fixed], replay(fixed))).toEqual([ann, typo]);
  });
});
