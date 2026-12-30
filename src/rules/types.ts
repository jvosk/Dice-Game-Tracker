export type PlayerId = string;
export type Face = 1 | 2 | 3 | 4 | 5 | 6;

export interface Settings {
  target: number;
  /** A hint for the players; the app never enforces it. */
  openingScore: number;
  single1: number;
  single5: number;
  triples: Record<Face, number>;
  ofAKind: 'doubling' | 'fixed' | 'linear';
  /** Values for four, five and six of a kind when `ofAKind` is 'fixed'. */
  fixedOfAKind: readonly [four: number, five: number, six: number];
  straight: number;
  threePairs: number;
  twoTriples: number;
  fourAndPair: number;
  fullHouse: number;
  /** Which special combinations score. The points above are kept while one is off. */
  threePairsOn: boolean;
  twoTriplesOn: boolean;
  fourAndPairOn: boolean;
  fullHouseOn: boolean;
  fourTwosWipe: boolean;
  reopenAfterWipe: boolean;
  mercyTurns: number;
  /** Off by default: Steal is refused after a player's opening turn. */
  stealOpeningTurns: boolean;
  /** Ties for highest, and for lowest when points go over an exact target. */
  tiebreak: 'cutThroat' | 'casual';
  /** 'exact': the first to land on the target wins, and points that go over go to the lowest. */
  targetMode: 'threshold' | 'exact';
  /** Off: the first to reach the target wins, once their bank can't be stolen. An exact target never has a final round. */
  finalRound: boolean;
  /** What the next player may do with a bank's points and dice. Riding costs its owner nothing. */
  leftoverDice: 'none' | 'ride' | 'steal';
  /** Off by default: Ride is refused after a player's opening turn. */
  rideOpeningTurns: boolean;
}

/** Combinations that share a button, each switched on or off in the settings. */
export type Special = 'threePairs' | 'twoTriples' | 'fourAndPair' | 'fullHouse';

export type Meld =
  | { kind: 'triple'; face: Face }
  | { kind: 'single'; face: 1 | 5 }
  | { kind: 'extra' }
  | { kind: 'straight' }
  | { kind: Special };

/** What a player can press during play. The app refuses the impossible ones. */
export type Action =
  | { type: 'meld'; meld: Meld }
  /** Takes the pool: a steal or a ride, depending on the `leftoverDice` setting. */
  | { type: 'steal' }
  | { type: 'next' }
  /** `to` is who the scorer picked, when points go over the target and players tie for lowest. */
  | { type: 'bank'; to?: PlayerId }
  | { type: 'bust' }
  | { type: 'pass' };

/** Everything that can be refused: presses, plus edits to the game. */
export type Request = Exclude<EventBody, { type: 'start' } | { type: 'undo' }>;

export interface NewPlayer {
  /** Their place in this game only: `p1`, `p2` and so on. */
  id: PlayerId;
  name: string;
  /** Who they are on the saved player list. Missing from games started before the list. */
  person?: string;
}

export type EventBody =
  | {
      type: 'start';
      players: readonly NewPlayer[];
      settings: Settings;
      /** The rules the game was started under. Missing from the first games, which are version 1. */
      rulesVersion?: number;
    }
  | Action
  | { type: 'undo'; undoes: number }
  | { type: 'settings'; changes: Partial<Settings> }
  | { type: 'addPlayer'; player: NewPlayer }
  | { type: 'renamePlayer'; playerId: PlayerId; name: string; person?: string }
  | { type: 'removePlayer'; playerId: PlayerId };

/** `id` is unique within the log. `at` is milliseconds since the epoch. */
export type GameEvent = { id: number; at: number } & EventBody;
export type EventLog = readonly GameEvent[];

/** An event still in effect, with the game on either side of it. */
export interface Step {
  event: GameEvent;
  before: GameState;
  after: GameState;
}

export type Phase =
  | 'play'
  | 'finalRound'
  /** The bank just made decides the game unless it is stolen: the next player steals or passes. */
  | 'lastSteal'
  | 'tiebreak'
  | 'over';

export interface PlayerState extends NewPlayer {
  score: number;
  onBoard: boolean;
  /** Turns taken after the opening turn, for the mercy rule. */
  turnsOnBoard: number;
  /** The lowest line colour that was free when they joined, from 0. */
  colour: number;
}

export interface Pool {
  /** Who banked it. They may since have been removed. */
  playerId: PlayerId;
  points: number;
  diceLeft: number;
  /** True if it was that player's opening turn. */
  opening: boolean;
}

export interface TurnState {
  melds: readonly Meld[];
  /** The pool taken by pressing Steal or Ride, already included in `total`. */
  stolen: Pool | null;
  total: number;
  diceLeft: number;
  /** The latest press this turn; null before the first. */
  last: 'steal' | 'next' | 'meld' | null;
  /** The dice an extra die would match, or null if `*` can't follow. */
  matching: { face: Face; count: number } | null;
  /** Four 2s with the wipe on: only Bust or Undo is accepted. */
  fourTwos: boolean;
}

export interface TurnRecord {
  playerId: PlayerId;
  /** 'over' is a bank that went past an exact target, so the player kept none of it. */
  outcome: 'banked' | 'busted' | 'wiped' | 'over';
  /** Whole turn total, including any pool taken. */
  total: number;
  /** True if the turn began by stealing. */
  steal: boolean;
  /** True if the turn began by riding. */
  ride: boolean;
  /** True once the next player has banked this turn's points as their own. */
  stolen: boolean;
  tiebreak: boolean;
  /** Counts the player's own turns, but starts at the current round for a late joiner. */
  round: number;
  /** The player's game score after this turn, less any points stolen since. */
  score: number;
  /** Who got the points when this turn went over the target. */
  gifts: readonly Gift[];
}

export interface Gift {
  playerId: PlayerId;
  points: number;
  /** Their game score with the gift. */
  score: number;
}

export interface TiebreakState {
  /** Tied players in seat order. */
  players: readonly { id: PlayerId; in: boolean }[];
  highScore: number;
  highScorePlayerId: PlayerId | null;
}

export interface GameState {
  /** The settings in force for the current turn. */
  settings: Settings;
  /** Settings changed mid-turn, which apply from the next turn. */
  nextSettings: Settings | null;
  phase: Phase;
  /** Seat order. */
  players: readonly PlayerState[];
  /** Null once the game is over. */
  currentPlayerId: PlayerId | null;
  turn: TurnState;
  /** What the current player could take by pressing Steal or Ride now. */
  pool: Pool | null;
  /** Finished turns, oldest first. A pass is not a turn. */
  turns: readonly TurnRecord[];
  /** In the final round, who has yet to finish their last turn, in order. */
  lastTurnsDue: readonly PlayerId[];
  tiebreak: TiebreakState | null;
  /** With no final round, who wins unless the current player steals their bank. */
  winningUnlessStolen: PlayerId | null;
  /** Empty until the game is over; several under a casual tie. */
  winnerIds: readonly PlayerId[];
}
