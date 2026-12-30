import { whoIs, type People } from './people';
import { DICE, isExact, oddsFor, steps } from './rules';
import type { GameEvent, GameState, Odds, PlayerId, Settings, Step } from './rules';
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
  /** Times it was worth weighing up banking against throwing again. */
  choices: number;
  goodChoices: number;
}

export interface PlayedGame extends Tally {
  /** When it started. */
  at: number;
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
/** Next was forgotten so often that the throws in a game can't be trusted. */
const MISSED = 0.1;
/** A choice that costs no more than this many points on average is a close call, not a mistake. */
const CLOSE = 25;
/** This close to an exact target, going over matters more than the points in a turn. */
const NEAR_EXACT = 1_000;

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
  choices: 0,
  goodChoices: 0,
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
  const odds = new Map<string, Odds>();
  const oddsOf = (settings: Settings): Odds => {
    // The target doesn't change what the dice do.
    const key = JSON.stringify({ ...settings, target: 0 });
    const found = odds.get(key) ?? oddsFor(settings);
    odds.set(key, found);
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
    const tallies = tallyGame(all, oddsOf);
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
function tallyGame(all: readonly Step[], oddsOf: (settings: Settings) => Odds) {
  const tallies = new Map<PlayerId, Tally>();
  const tallyOf = (id: PlayerId): Tally => {
    const tally = tallies.get(id) ?? { ...nothing };
    tallies.set(id, tally);
    return tally;
  };
  const known = throwsKnown(all);
  let odds: Odds | null = null;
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
      odds = oddsOf(settings);
    }
    const busted = event.type === 'bust';
    // Going on after hot dice is a new throw, whether or not Next was pressed.
    const hot = turn.last === 'meld' && turn.diceLeft === DICE;
    const scored = event.type === 'meld' && (turn.last !== 'meld' || hot);
    if (scored || busted) {
      const chance = odds!.bust(turn.diceLeft);
      tally.throws++;
      if (busted) tally.thrownBusts++;
      tally.expectedBusts += chance;
      tally.variance += chance * (1 - chance);
    }
    const rolled = event.type === 'next' || (turn.last === 'meld' && (scored || busted));
    if ((rolled || event.type === 'bank') && isChoice(before)) {
      const { bank, roll } = odds!.choice(turn.total, turn.diceLeft, canBeStolen(before));
      tally.choices++;
      if (rolled ? roll >= bank - CLOSE : bank >= roll - CLOSE) tally.goodChoices++;
    }
  }
  return tallies;
}

/**
 * Whether Next was pressed between throws, judged by the times it shows either way:
 * a bust straight after a meld. After hot dice it isn't needed, as all six are thrown.
 */
function throwsKnown(all: readonly Step[]): boolean {
  let pressed = 0;
  let missed = 0;
  for (const { event, before } of all) {
    if (event.type === 'next') pressed++;
    if (event.type !== 'bust' || before.turn.last !== 'meld' || before.turn.fourTwos) continue;
    if (before.turn.diceLeft < DICE) missed++;
  }
  return pressed > 0 && missed <= MISSED * (pressed + missed);
}

/**
 * Whether banking and throwing again can be compared by points alone. That isn't
 * so before there is enough to open, or once the end of the game is in reach.
 */
function isChoice({ phase, players, currentPlayerId, settings, turn }: GameState): boolean {
  const { score, onBoard } = players.find((p) => p.id === currentPlayerId)!;
  if (phase !== 'play' || (!onBoard && turn.total < settings.openingScore)) return false;
  const gap = settings.target - score - turn.total;
  return gap > (settings.targetMode === 'exact' ? NEAR_EXACT : 0);
}

/** Whether the next player may steal this turn's points if they are banked. */
function canBeStolen({ players, currentPlayerId, settings }: GameState): boolean {
  if (settings.leftoverDice !== 'steal') return false;
  const seat = players.findIndex((p) => p.id === currentPlayerId);
  const { onBoard, turnsOnBoard } = players[seat]!;
  if (!onBoard && !settings.stealOpeningTurns) return false;
  // Otherwise only the mercy rule lets them, which will count this turn too.
  const mercy = onBoard && turnsOnBoard + 1 >= settings.mercyTurns;
  return players[(seat + 1) % players.length]!.onBoard || mercy;
}
