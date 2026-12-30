import { describe, expect, it } from 'vitest';
import { addRequest, addUndo, startLog } from '../../src/log';
import {
  change,
  enrol,
  everyone,
  loadPeople,
  merge,
  named,
  otherNames,
  personAt,
  separate,
} from '../../src/people';
import { replay } from '../../src/rules';
import { loadGame, saveGame } from '../../src/storage';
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

  it('counts a merged name as the other person, in old and new games, until separated', () => {
    const merged = merge(people, 'joshua', 'josh');
    expect(names(merged)).toEqual(['Ann', 'Josh']);
    expect(otherNames(merged, 'josh').map((p) => p.name)).toEqual(['Joshua']);
    expect(named(merged, 'joshua')?.id).toBe('josh');
    expect(personAt(merged, { name: 'Joshua' })?.id).toBe('josh');
    expect(personAt(merged, { name: 'Joshua', person: 'joshua' })?.id).toBe('josh');
    expect(separate(merged, 'joshua')).toEqual(people);
  });

  it('brings earlier matches along when a person is merged', () => {
    const merged = merge(merge(people, 'joshua', 'josh'), 'josh', 'ann');
    expect(otherNames(merged, 'ann').map((p) => p.name)).toEqual(['Josh', 'Joshua']);
    expect(names(separate(merged, 'joshua'))).toEqual(['Ann', 'Joshua']);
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
