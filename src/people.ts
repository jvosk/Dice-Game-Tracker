import type { NewPlayer } from './rules';
import { listGames, type Store } from './storage';

/**
 * Everyone who has played on this phone. No two have the same name, in any
 * capitals, so a name always finds one person.
 */
export interface Person {
  /** Never changes, even if the name does. */
  id: string;
  name: string;
  /** Set when this name turned out to be someone already saved. Their own `sameAs` is never set. */
  sameAs?: string;
  /** Not offered when choosing players. */
  hidden?: boolean;
}

export type People = readonly Person[];
/** A player in a game. Games from before the list have only the name. */
export type Seat = Omit<NewPlayer, 'id'>;

const PEOPLE = 'marbles.people';

const byName = (a: Person, b: Person) => a.name.localeCompare(b.name);

/** Everyone once, by name, without the names that belong to someone else. */
export const everyone = (people: People): Person[] => people.filter((p) => !p.sameAs).sort(byName);

/** The other names a person was saved under. */
export const otherNames = (people: People, id: string): Person[] =>
  people.filter((p) => p.sameAs === id).sort(byName);

const withId = (people: People, id: string): Person | undefined => {
  const found = people.find((p) => p.id === id);
  return found?.sameAs ? people.find((p) => p.id === found.sameAs) : found;
};

/** The saved person with this name, whichever of their names it is. */
export function named(people: People, name: string): Person | undefined {
  const found = people.find((p) => p.name.toLowerCase() === name.trim().toLowerCase());
  return found && withId(people, found.id);
}

/** An older game's player is known by name, which is also the id that name was saved under. */
const seatId = ({ name, person }: Seat) => person ?? name.trim().toLowerCase();

/** Who sat here, however they were saved at the time. */
export const personAt = (people: People, seat: Seat): Person | undefined =>
  withId(people, seatId(seat));

/** The same, but a player missing from the list, say from an imported game, is known by their name. */
export const whoIs = (people: People, seat: Seat): Person =>
  personAt(people, seat) ?? { id: seatId(seat), name: seat.name };

/** Finds each name on the list, adding the new ones. The seats carry the saved spelling. */
export function enrol(people: People, names: readonly string[]): { people: People; seats: Seat[] } {
  let all = people;
  const seats = names.map((typed) => {
    let person = named(all, typed);
    if (!person) {
      const name = typed.trim();
      // The plain id may belong to someone who has since been renamed.
      let id = name.toLowerCase();
      for (let n = 2; all.some((p) => p.id === id); n++) id = `${name.toLowerCase()} ${n}`;
      person = { id, name };
      all = [...all, person];
    }
    return { name: person.name, person: person.id };
  });
  return { people: all, seats };
}

export const change = (people: People, id: string, changes: Partial<Person>): People =>
  people.map((p) => (p.id === id ? { ...p, ...changes } : p));

/** Counts one person, and any other names they had, as another. */
export const merge = (people: People, id: string, into: string): People =>
  people.map((p) => (p.id === id || p.sameAs === id ? { ...p, sameAs: into } : p));

/** Makes a merged name its own person again. */
export const separate = (people: People, id: string): People =>
  people.map(({ sameAs, ...p }) => (p.id === id || !sameAs ? p : { ...p, sameAs }));

export const isPeople = (value: unknown): value is People =>
  Array.isArray(value) &&
  value.every((p) => typeof p?.id === 'string' && typeof p.name === 'string');

/** The list, made from the names in the saved games the first time. */
export function loadPeople(store: () => Store): People {
  try {
    const saved = JSON.parse(store().getItem(PEOPLE) ?? 'null');
    if (isPeople(saved)) return saved;
  } catch {
    // Blocked or damaged. The games still know who played.
  }
  const people: Person[] = [];
  for (const { game } of listGames(store)) {
    for (const seat of game?.state.players ?? []) {
      const id = seatId(seat);
      // The newest game comes first, so its spelling is the one kept.
      if (!people.some((p) => p.id === id)) people.push({ id, name: seat.name });
    }
  }
  if (people.length) savePeople(store, people);
  return people;
}

/** Returns false if the browser refused. */
export function savePeople(store: () => Store, people: People): boolean {
  try {
    store().setItem(PEOPLE, JSON.stringify(people));
    return true;
  } catch {
    return false;
  }
}
