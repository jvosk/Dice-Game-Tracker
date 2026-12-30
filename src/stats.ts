import { whoIs, type People } from './people';
import { bustChance, DICE, isExact, outcomesFor, steps } from './rules';
import type { EventLog, GameEvent, PlayerId, Settings, Step } from './rules';
import { throwsKnown } from './skill';
import type { SavedGame } from './storage';

/** What a player did, as sums, so that several games add up. */
export interface Tally {
  games: number;
  wins: number;
  turns: number;
  busts: number;
  banks: number;
  /** Points from the player's own throws, without any that they stole or rode on. */
  banked: number;
  /** Games in which points could be stolen, and the points taken from and by others. */
  stealGames: number;
  stolen: number;
  lost: number;
  /** Games in which going over the target gave points away, and the points passed on. */
  giftGames: number;
  given: number;
  received: number;
  /** Throws whose number of dice is known, from games where Next was pressed. */
  throws: number;
  thrownBusts: number;
  /** How many of those throws the odds say would bust, and the variance of that. */
  expectedBusts: number;
  variance: number;
}

export interface PlayedGame extends Tally {
  /** When it started. */
  at: number;
  log: EventLog;
  /** The player's places in it, usually one. */
  seats: PlayerId[];
}

export interface PlayerStats {
  id: string;
  name: string;
  /** Oldest first. */
  games: PlayedGame[];
}

export interface Stats {
  /** Whoever has played most comes first. */
  players: PlayerStats[];
  games: number;
  /** The average length of a game in milliseconds. */
  length: number;
}

/** A longer wait than this between two presses is a break, not play. */
const BREAK = 10 * 60_000;

const nothing: Tally = {
  games: 0,
  wins: 0,
  turns: 0,
  busts: 0,
  banks: 0,
  banked: 0,
  stealGames: 0,
  stolen: 0,
  lost: 0,
  giftGames: 0,
  given: 0,
  received: 0,
  throws: 0,
  thrownBusts: 0,
  expectedBusts: 0,
  variance: 0,
};

export function total(tallies: readonly Tally[]): Tally {
  const sum = { ...nothing };
  for (const tally of tallies) {
    for (const key of Object.keys(sum) as (keyof Tally)[]) sum[key] += tally[key];
  }
  return sum;
}

const share = (part: number, whole: number): number | null => (whole ? part / whole : null);

/** The figures shown for a player. Each is null until there is something to work it out from. */
export const winRate = (t: Tally) => share(t.wins, t.games);
export const averageBank = (t: Tally) => share(t.banked, t.banks);
export const bustRate = (t: Tally) => share(t.busts, t.turns);
/** Points a game, counting only the games whose settings allowed it. */
export const stolenPerGame = (t: Tally) => share(t.stolen, t.stealGames);
export const lostPerGame = (t: Tally) => share(t.lost, t.stealGames);
export const givenPerGame = (t: Tally) => share(t.given, t.giftGames);
export const receivedPerGame = (t: Tally) => share(t.received, t.giftGames);

/** Everyone's stats from the finished games. Nothing is saved; it is all worked out here. */
export function playerStats(saved: readonly SavedGame[], people: People): Stats {
  const players = new Map<string, PlayerStats>();
  const chances = new Map<string, number[]>();
  /** The chance of a bust under these settings, by dice thrown. */
  const bustsOf = (settings: Settings): number[] => {
    // The target doesn't change what the dice do.
    const key = JSON.stringify({ ...settings, target: 0 });
    const found = chances.get(key) ?? outcomesFor(settings).map(bustChance);
    chances.set(key, found);
    return found;
  };

  const finished = saved
    .flatMap(({ at, game }) => (game?.state.phase === 'over' ? [{ at, ...game }] : []))
    .sort((a, b) => a.at - b.at);
  let length = 0;
  for (const { at, log, state } of finished) {
    log.forEach((event, i) => {
      const wait = event.at - (log[i - 1] ?? event).at;
      if (wait > 0 && wait <= BREAK) length += wait;
    });

    const all = steps(log);
    const tallies = tallyGame(all, bustsOf);
    // The settings can change during a game, so one turn is enough.
    const turns = all.filter(({ event, before }) => endsTurn(event) && !before.tiebreak);
    const steals = turns.some(({ before }) => before.settings.leftoverDice === 'steal');
    const gifts = turns.some(({ before }) => isExact(before));
    // Before the player list, one name could sit at a table twice. That is still one game.
    const seated = state.players.map((player) => whoIs(people, player));
    for (const { id, name } of new Map(seated.map((person) => [person.id, person])).values()) {
      const own = state.players.filter((_, seat) => seated[seat]!.id === id);
      const played = {
        ...total(own.map((player) => tallies.get(player.id) ?? nothing)),
        at,
        log,
        seats: own.map((player) => player.id),
        games: 1,
        stealGames: steals ? 1 : 0,
        giftGames: gifts ? 1 : 0,
        wins: own.some((player) => state.winnerIds.includes(player.id)) ? 1 : 0,
      };
      const player = players.get(id) ?? { id, name, games: [] };
      player.games.push(played);
      players.set(id, player);
    }
  }
  return {
    players: [...players.values()].sort(
      (a, b) => b.games.length - a.games.length || a.name.localeCompare(b.name),
    ),
    games: finished.length,
    length: finished.length ? length / finished.length : 0,
  };
}

const endsTurn = ({ type }: GameEvent) => type === 'bank' || type === 'bust';

/** What each seat did in regular turns. A tiebreak is left out, since there a bust just concedes. */
function tallyGame(all: readonly Step[], bustsOf: (settings: Settings) => number[]) {
  const tallies = new Map<PlayerId, Tally>();
  const tallyOf = (id: PlayerId): Tally => {
    const tally = tallies.get(id) ?? { ...nothing };
    tallies.set(id, tally);
    return tally;
  };
  const known = throwsKnown(all);
  let chances: number[] = [];
  let settings: Settings | null = null;

  for (const { event, before, after } of all) {
    const id = before.currentPlayerId;
    if (id === null || before.tiebreak) continue;
    const tally = tallyOf(id);
    const { turn } = before;

    if (endsTurn(event)) {
      const { outcome, total, gifts } = after.turns[before.turns.length]!;
      tally.turns++;
      if (outcome === 'busted') tally.busts++;
      if (outcome === 'banked') {
        tally.banks++;
        tally.banked += total - (turn.stolen?.points ?? 0);
      }
      if (before.turns.at(-1)?.stolen === false && after.turns[before.turns.length - 1]!.stolen) {
        const { playerId, points } = turn.stolen!;
        tally.stolen += points;
        tallyOf(playerId).lost += points;
      }
      for (const { playerId, points } of gifts) {
        tally.given += points;
        tallyOf(playerId).received += points;
      }
    }

    if (!known || turn.fourTwos) continue;
    if (before.settings !== settings) {
      settings = before.settings;
      chances = bustsOf(settings);
    }
    const busted = event.type === 'bust';
    // Going on after hot dice is a new throw, whether or not Next was pressed.
    const hot = turn.last === 'meld' && turn.diceLeft === DICE;
    const scored = event.type === 'meld' && (turn.last !== 'meld' || hot);
    if (scored || busted) {
      const chance = chances[turn.diceLeft]!;
      tally.throws++;
      if (busted) tally.thrownBusts++;
      tally.expectedBusts += chance;
      tally.variance += chance * (1 - chance);
    }
  }
  return tallies;
}
