import { steps, type EventLog, type GameState, type NewPlayer } from './rules';
import { listGames, resaveGame, type Store } from './storage';

/**
 * Everyone who has played on this phone. No two have the same name, in any
 * capitals, so a name always finds one person.
 */
export interface Person {
  /** Never changes, even if the name does. */
  id: string;
  name: string;
  /** Not offered when choosing players. */
  hidden?: boolean;
}

export type People = readonly Person[];
/** A player in a game. Games from before the list have only the name. */
export type Seat = Omit<NewPlayer, 'id'>;

export const PEOPLE = 'marbles.people';

/** Everyone, by name. */
export const everyone = (people: People): Person[] =>
  [...people].sort((a, b) => a.name.localeCompare(b.name));

/** The saved person with this name. */
export const named = (people: People, name: string): Person | undefined =>
  people.find((p) => p.name.toLowerCase() === name.trim().toLowerCase());

/** An older game's player is known by name, which is also the id that name was saved under. */
const seatId = ({ name, person }: Seat) => person ?? name.trim().toLowerCase();

/** Who sat here, whatever they were called at the time. */
export const personAt = (people: People, seat: Seat): Person | undefined =>
  people.find((p) => p.id === seatId(seat));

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

/** The ids of everyone who has been in a game with this person, at another place. */
export function opponents(logs: readonly EventLog[], id: string): Set<string> {
  const met = new Set<string>();
  for (const log of logs) {
    const start = log[0]!;
    const seats = start.type === 'start' ? start.players.map((p) => [p.id, seatId(p)] as const) : [];
    // Undone events are left out, so tapping the wrong name by mistake doesn't count.
    for (const { event } of steps(log)) {
      if (event.type === 'addPlayer') seats.push([event.player.id, seatId(event.player)]);
      if (event.type === 'renamePlayer') seats.push([event.playerId, seatId(event)]);
    }
    for (const [place, person] of seats) {
      if (seats.some(([other, who]) => who === id && other !== place)) met.add(person);
    }
  }
  return met;
}

/** The same game, with one person's places given to another. Presses and scores don't change. */
export function reseat(log: EventLog, id: string, to: Person): EventLog {
  const swap = <T extends Seat>(seat: T): T =>
    seatId(seat) === id ? { ...seat, name: to.name, person: to.id } : seat;
  return log.map((event) => {
    switch (event.type) {
      case 'start':
        return { ...event, players: event.players.map(swap) };
      case 'addPlayer':
        return { ...event, player: swap(event.player) };
      case 'renamePlayer':
        return swap(event);
      default:
        return event;
    }
  });
}

/**
 * Makes one person another for good: in every saved game, and on the list.
 * Returns null if the browser refused to save. Trying again then finishes the job.
 */
export function merge(store: () => Store, people: People, id: string, into: Person): People | null {
  const left = people.filter((p) => p.id !== id);
  for (const { at, game } of listGames(store)) {
    if (game && !resaveGame(store, at, reseat(game.log, id, into))) return null;
  }
  return savePeople(store, left) ? left : null;
}

/** Everyone in these games, under the first name found for each. */
export function seated(games: readonly GameState[]): Person[] {
  const people = new Map<string, Person>();
  for (const seat of games.flatMap((game) => game.players)) {
    const id = seatId(seat);
    if (!people.has(id)) people.set(id, { id, name: seat.name });
  }
  return [...people.values()];
}

/**
 * Adds people from another phone, with games they are in. Everyone here stays as
 * they are. Someone new whose name is taken is that person, and gets their places
 * in the games, unless the two have played each other: then they get a new name.
 */
export function adopt(
  here: People,
  others: People,
  games: readonly EventLog[],
): { people: People; games: readonly EventLog[] } {
  let people = here;
  for (const other of others) {
    if (people.some((p) => p.id === other.id)) continue;
    const same = named(people, other.name);
    if (same && !opponents(games, other.id).has(same.id)) {
      games = games.map((log) => reseat(log, other.id, same));
      continue;
    }
    let { name } = other;
    for (let n = 2; named(people, name); n++) name = `${other.name} ${n}`;
    people = [...people, { ...other, name }];
  }
  return { people, games };
}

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
  // The newest game comes first, so its spelling is the one kept.
  const people = seated(listGames(store).flatMap(({ game }) => (game ? [game.state] : [])));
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
