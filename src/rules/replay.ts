import { addMeld, DICE } from './melds';
import { overshoot } from './overshoot';
import { refusal } from './refusal';
import { complete } from './settings';
import type {
  EventLog,
  GameEvent,
  GameState,
  Gift,
  NewPlayer,
  Phase,
  PlayerId,
  PlayerState,
  Pool,
  Request,
  Settings,
  Step,
  TiebreakState,
  TurnRecord,
  TurnState,
} from './types';
import { RULES_VERSION } from './version';

/**
 * The working state. It differs from GameState in one way: `bank` stays put
 * until the turn after it ends. So a player removed mid-turn leaves it exactly
 * as they found it, and `view` works out what it means at any moment.
 */
interface Game {
  settings: Settings;
  /** The latest settings; they come into force when a turn starts. */
  latest: Settings;
  phase: Phase;
  players: PlayerState[];
  currentId: PlayerId | null;
  turn: TurnState;
  /** The turn just before this one, if it was banked. */
  bank: (Pool & { winning: boolean }) | null;
  /** The target when the final round started, whatever it is changed to later. */
  finalTarget: number;
  /** Players still to finish their final-round turn, including the current one. */
  due: PlayerId[];
  turns: TurnRecord[];
  tiebreak: TiebreakState | null;
  winningUnlessStolen: PlayerId | null;
  winnerIds: PlayerId[];
}

const newTurn: TurnState = {
  melds: [],
  stolen: null,
  total: 0,
  diceLeft: DICE,
  last: null,
  matching: null,
  fourTwos: false,
};

const newPlayer = ({ id, name, person }: NewPlayer, colour: number): PlayerState => ({
  id,
  name,
  ...(person !== undefined && { person }),
  score: 0,
  onBoard: false,
  turnsOnBoard: 0,
  colour,
});

function freeColour(players: readonly PlayerState[]): number {
  let colour = 0;
  while (players.some((p) => p.colour === colour)) colour++;
  return colour;
}

/** The events still in effect, oldest first: undone events and undos are skipped. */
function applied(log: EventLog): GameEvent[] {
  const events: GameEvent[] = [];
  for (const event of log) {
    if (event.type !== 'undo') {
      events.push(event);
      continue;
    }
    if (events.length < 2 || events.at(-1)!.id !== event.undoes) {
      throw new Error(`Cannot replay event ${event.id}: it does not undo the latest event`);
    }
    events.pop();
  }
  return events;
}

/** The id that the next undo event must refer to, or null with nothing to undo. */
export function undoTarget(log: EventLog): number | null {
  const events = applied(log);
  return events.length > 1 ? events.at(-1)!.id : null;
}

/** Replays the whole event log into the current game state. */
export function replay(log: EventLog): GameState {
  return run(log);
}

/** Every event still in effect after the start, oldest first. Undone events are left out. */
export function steps(log: EventLog): Step[] {
  const all: Step[] = [];
  run(log, (step) => all.push(step));
  return all;
}

function run(log: EventLog, onStep?: (step: Step) => void): GameState {
  const [start, ...events] = applied(log);
  if (start?.type !== 'start') throw new Error('The log must begin with a start event');
  if (start.players.length < 2) throw new Error('A game needs at least two players');
  const version = start.rulesVersion ?? 1;
  if (version > RULES_VERSION) throw new Error(`The game needs rules version ${version}`);

  const settings = complete(start.settings);
  const game: Game = {
    settings,
    latest: settings,
    phase: 'play',
    players: start.players.map(newPlayer),
    currentId: start.players[0]!.id,
    turn: newTurn,
    bank: null,
    finalTarget: 0,
    due: [],
    turns: [],
    tiebreak: null,
    winningUnlessStolen: null,
    winnerIds: [],
  };
  let before = view(game);
  for (const event of events) {
    if (event.type === 'start' || event.type === 'undo') {
      throw new Error(`Cannot replay event ${event.id}: unexpected ${event.type}`);
    }
    const reason = refusal(before, event);
    if (reason) throw new Error(`Cannot replay event ${event.id} (${event.type}): ${reason}`);
    apply(game, event);
    const after = view(game);
    onStep?.({ event, before, after });
    before = after;
  }
  return before;
}

function view(game: Game): GameState {
  const { settings, latest, players, currentId, turn, turns, tiebreak, winnerIds } = game;
  const starting = finalRoundStarting(game);
  return {
    settings,
    nextSettings: latest === settings ? null : latest,
    phase: starting ? 'finalRound' : game.phase,
    players,
    currentPlayerId: currentId,
    turn,
    pool: turn.last === null ? stealable(game) : null,
    turns,
    lastTurnsDue: starting ? lastTurns(game) : game.phase === 'finalRound' ? game.due : [],
    tiebreak,
    winningUnlessStolen: game.winningUnlessStolen,
    winnerIds,
  };
}

/** The bank the current player may take, if any. */
function stealable({ bank, currentId, phase, settings }: Game): Pool | null {
  if (!bank || currentId === null || bank.playerId === currentId) return null;
  switch (settings.leftoverDice) {
    case 'none':
      return null;
    case 'ride':
      // Riding can't undo a bank, so the last turn of the game isn't followed by another.
      if (phase === 'lastSteal') return null;
      if (bank.opening && !settings.rideOpeningTurns && phase !== 'tiebreak') return null;
      break;
    case 'steal':
      if (bank.opening && !settings.stealOpeningTurns && phase !== 'tiebreak') return null;
  }
  const { winning, ...pool } = bank;
  return pool;
}

/** True once a winning bank can no longer be stolen, during the turn after it. */
function finalRoundStarting(game: Game): boolean {
  const { phase, turn } = game;
  if (phase !== 'play' || stealing(game) || !bankStillWins(game)) return false;
  // A bank that can only be ridden is safe from the start.
  return turn.last !== null || game.settings.leftoverDice !== 'steal' || !stealable(game);
}

/** True during a turn that takes the previous player's points if it is banked. */
function stealing({ turn, settings }: Game): boolean {
  return turn.stolen !== null && settings.leftoverDice === 'steal';
}

/** Everyone but the player whose winning bank started the final round. */
function lastTurns(game: Game): PlayerId[] {
  return seatsAfter(game, game.bank!.playerId).slice(0, -1);
}

const hasFinalRound = ({ targetMode, finalRound }: Settings): boolean =>
  targetMode === 'threshold' && finalRound;

/** True if banking up to this score wins with no final round. */
function winsOutright({ settings, phase }: Game, score: number): boolean {
  if (phase !== 'play' || hasFinalRound(settings)) return false;
  return settings.targetMode === 'exact' ? score === settings.target : score >= settings.target;
}

function bankStillWins({ bank, players, settings }: Game): boolean {
  const owner = players.find((p) => p.id === bank?.playerId);
  return hasFinalRound(settings) && !!bank?.winning && !!owner && owner.score >= settings.target;
}

function startFinalRound(game: Game): void {
  game.phase = 'finalRound';
  game.finalTarget = game.settings.target;
  game.due = lastTurns(game);
}

function apply(game: Game, event: Request): void {
  switch (event.type) {
    case 'meld':
      game.turn = addMeld(game.turn, event.meld, game.settings);
      if (game.turn.fourTwos) applyFourTwos(game);
      return;
    case 'steal': {
      const pool = stealable(game)!;
      game.turn = {
        ...newTurn,
        stolen: pool,
        total: pool.points,
        diceLeft: pool.diceLeft,
        last: 'steal',
      };
      return;
    }
    case 'next':
      game.turn = { ...game.turn, last: 'next', matching: null };
      return;
    case 'bank':
      return endTurn(game, true, event.to);
    case 'bust':
      return endTurn(game, false);
    case 'pass':
      return finishGame(game, seatsAfter(game, game.currentId!));
    case 'settings':
      return changeSettings(game, event.changes);
    case 'addPlayer':
      game.players = [...game.players, newPlayer(event.player, freeColour(game.players))];
      return;
    case 'renamePlayer':
      return updatePlayer(game, event.playerId, () => ({ name: event.name, person: event.person }));
    case 'removePlayer':
      return removePlayer(game, event.playerId);
  }
}

function changeSettings(game: Game, changes: Partial<Settings>): void {
  game.latest = { ...game.latest, ...changes };
  if (game.turn.last !== null) return;
  // No change to how the game is won can call off a final round that is already on.
  const winning = ['target', 'targetMode', 'finalRound'].some((key) => key in changes);
  if (winning && finalRoundStarting(game)) {
    startFinalRound(game);
  }
  game.settings = game.latest;
}

function updatePlayer(
  game: Game,
  id: PlayerId,
  change: (player: PlayerState) => Partial<PlayerState>,
): void {
  game.players = game.players.map((p) => (p.id === id ? { ...p, ...change(p) } : p));
}

/** Every player in seat order from the one after `id`, ending with `id`. */
function seatsAfter({ players }: Game, id: PlayerId): PlayerId[] {
  const ids = players.map((p) => p.id);
  const seat = ids.indexOf(id) + 1;
  return [...ids.slice(seat), ...ids.slice(0, seat)];
}

function startTurn(game: Game, id: PlayerId): void {
  game.currentId = id;
  game.turn = newTurn;
  game.settings = game.latest;
}

function endGame(game: Game, winnerIds: PlayerId[]): void {
  startTurn(game, winnerIds[0]!);
  game.phase = 'over';
  game.currentId = null;
  game.bank = null;
  game.winningUnlessStolen = null;
  game.winnerIds = winnerIds;
}

function applyFourTwos(game: Game): void {
  const id = game.currentId!;
  if (game.tiebreak) return eliminate(game, id);
  updatePlayer(game, id, () =>
    game.settings.reopenAfterWipe ? { score: 0, onBoard: false, turnsOnBoard: 0 } : { score: 0 },
  );
}

function endTurn(game: Game, banked: boolean, picked?: PlayerId): void {
  const id = game.currentId!;
  const { total, fourTwos, stolen } = game.turn;
  const steals = stealing(game);
  const over = banked ? overshoot(view(game)) : null;
  // A steal that goes over with nobody to give the points to fails, like a bust.
  const takes = banked && steals && over?.to.length !== 0;
  const record = {
    playerId: id,
    outcome: over ? 'over' : banked ? 'banked' : fourTwos ? 'wiped' : 'busted',
    total,
    steal: steals,
    ride: stolen !== null && !steals,
    stolen: false,
    tiebreak: game.tiebreak !== null,
    round: roundOf(game, id),
    gifts: [] as Gift[],
  } as const;
  const { score } = game.players.find((p) => p.id === id)!;
  const { turns } = game;

  if (game.tiebreak) {
    game.turns = [...turns, { ...record, score }];
    return endTiebreakTurn(game, banked);
  }
  // Only the turn just before can be stolen, so it is always the latest record.
  const earlier =
    takes
      ? turns.with(-1, { ...turns.at(-1)!, stolen: true, score: turns.at(-1)!.score - stolen!.points })
      : turns;
  const kept = banked && !over;
  game.turns = [...earlier, { ...record, score: kept ? score + total : score }];
  if (over) return endOver(game, over.each, over.choose ? [picked!] : over.to);
  endRegularTurn(game, banked);
}

/** Ends a turn that went over an exact target: the scorer keeps none of it. */
function endOver(game: Game, each: number, to: readonly PlayerId[]): void {
  const order = seatsAfter(game, game.currentId!);
  countTurn(game);
  if (to.length) takeStolenPoints(game);
  for (const id of to) updatePlayer(game, id, (p) => ({ score: p.score + each, onBoard: true }));

  const lucky = game.players.filter((p) => to.includes(p.id));
  const gifts = lucky.map(({ id, score }) => ({ playerId: id, points: each, score }));
  game.turns = game.turns.with(-1, { ...game.turns.at(-1)!, gifts });
  // The points now belong to someone else, so there is nothing to ride or steal.
  game.bank = null;
  const winners = lucky.filter((p) => p.score === game.settings.target).map((p) => p.id);
  if (winners.length) return endGame(game, winners);
  nextTurn(game, order);
}

/** Counts this turn for the mercy rule. An opening turn doesn't count. */
function countTurn(game: Game): void {
  updatePlayer(game, game.currentId!, (p) => (p.onBoard ? { turnsOnBoard: p.turnsOnBoard + 1 } : {}));
}

/** Takes a banked steal's points from the player who held them. */
function takeStolenPoints(game: Game): void {
  if (!stealing(game)) return;
  const { playerId, points, opening } = game.turn.stolen!;
  updatePlayer(game, playerId, (p) => ({
    score: p.score - points,
    ...(opening && { onBoard: false, turnsOnBoard: 0 }),
  }));
}

function roundOf({ turns, tiebreak }: Game, id: PlayerId): number {
  const own = turns.findLast((t) => t.playerId === id);
  if (tiebreak && !own?.tiebreak) {
    // The tiebreak starts level, whoever had one turn fewer in the game.
    return Math.max(0, ...turns.filter((t) => !t.tiebreak).map((t) => t.round)) + 1;
  }
  // Late joiners sit last, so their first turn is in the same round as the one before it.
  return own ? own.round + 1 : (turns.at(-1)?.round ?? 1);
}

function endRegularTurn(game: Game, banked: boolean): void {
  const id = game.currentId!;
  const { turn, settings } = game;
  const order = seatsAfter(game, id);

  if (game.winningUnlessStolen) {
    if (!banked) return endGame(game, [game.winningUnlessStolen]);
    // The steal takes the win away, so regular play goes on.
    game.phase = 'play';
    game.winningUnlessStolen = null;
  }

  // Whatever is left of a winning bank is now safe, so this was a last turn.
  if (game.phase === 'play' && !(banked && stealing(game)) && bankStillWins(game)) {
    startFinalRound(game);
  }
  game.due = game.due.filter((other) => other !== id);

  const opening = !game.players.find((p) => p.id === id)!.onBoard;
  countTurn(game);

  if (banked) {
    takeStolenPoints(game);
    updatePlayer(game, id, (p) => ({ score: p.score + turn.total, onBoard: true }));
    const { score } = game.players.find((p) => p.id === id)!;
    game.bank = {
      playerId: id,
      points: turn.total,
      diceLeft: turn.diceLeft,
      opening,
      winning: hasFinalRound(settings) && score >= settings.target,
    };
    if (winsOutright(game, score)) return winOutright(game, order);
  } else {
    game.bank = null;
  }
  nextTurn(game, order);
}

/** The latest bank wins with no final round. Under a threshold target it can still be stolen. */
function winOutright(game: Game, order: PlayerId[]): void {
  const { playerId } = game.bank!;
  const { targetMode } = game.settings;
  startTurn(game, order[0]!);
  const canSteal = game.settings.leftoverDice === 'steal' && stealable(game);
  if (targetMode === 'exact' || !canSteal) return endGame(game, [playerId]);
  game.phase = 'lastSteal';
  game.winningUnlessStolen = playerId;
}

/** Moves on in regular play or the final round. `order` starts with the next player. */
function nextTurn(game: Game, order: PlayerId[]): void {
  startTurn(game, order[0]!);
  if (game.phase === 'play' || game.due.length > 0) return;
  // Every last turn is taken. A bank that can be stolen still offers Steal or Pass.
  if (game.settings.leftoverDice === 'steal' && stealable(game)) game.phase = 'lastSteal';
  else finishGame(game, order);
}

/** Finds the winner, or starts a tiebreak. `order` is seat order after the last turn or pass. */
function finishGame(game: Game, order: PlayerId[]): void {
  if (game.winningUnlessStolen) return endGame(game, [game.winningUnlessStolen]);
  startTurn(game, order[0]!);
  const best = Math.max(...game.players.map((p) => p.score));
  const tied = game.players.filter((p) => p.score === best).map((p) => p.id);
  if (tied.length === 1 || game.settings.tiebreak === 'casual') return endGame(game, tied);

  game.phase = 'tiebreak';
  game.tiebreak = {
    players: tied.map((id) => ({ id, in: true })),
    highScore: 0,
    highScorePlayerId: null,
  };
  game.currentId = order.find((id) => tied.includes(id))!;
}

function stillIn({ tiebreak }: Game): PlayerId[] {
  return tiebreak!.players.filter((p) => p.in).map((p) => p.id);
}

function eliminate(game: Game, id: PlayerId): void {
  const { players, ...rest } = game.tiebreak!;
  game.tiebreak = { ...rest, players: players.map((p) => (p.id === id ? { id, in: false } : p)) };
}

function endTiebreakTurn(game: Game, banked: boolean): void {
  const id = game.currentId!;
  const { total, diceLeft } = game.turn;
  if (banked) {
    game.tiebreak = { ...game.tiebreak!, highScore: total, highScorePlayerId: id };
    game.bank = { playerId: id, points: total, diceLeft, opening: false, winning: false };
  } else {
    eliminate(game, id);
    game.bank = null;
  }
  nextTiebreakTurn(game, seatsAfter(game, id));
}

function nextTiebreakTurn(game: Game, order: PlayerId[]): void {
  const left = stillIn(game);
  if (left.length === 1) return endGame(game, left);
  startTurn(game, order.find((id) => left.includes(id))!);
}

function removePlayer(game: Game, id: PlayerId): void {
  const order = seatsAfter(game, id).slice(0, -1);
  const removed = game.players.find((p) => p.id === id)!;
  const wasCurrent = game.currentId === id;
  game.players = game.players.filter((p) => p.id !== id);
  game.due = game.due.filter((other) => other !== id);
  if (order.length === 1) return endGame(game, order);

  if (game.tiebreak) {
    const players = game.tiebreak.players.filter((p) => p.id !== id);
    game.tiebreak = { ...game.tiebreak, players };
    if (wasCurrent || stillIn(game).length === 1) nextTiebreakTurn(game, order);
    return;
  }

  if (game.winningUnlessStolen === id) {
    game.phase = 'play';
    game.winningUnlessStolen = null;
  }

  const wins = (p: PlayerState) => p.score >= game.finalTarget;
  if (game.phase !== 'play' && !game.winningUnlessStolen && wins(removed) && !game.players.some(wins)) {
    game.phase = 'play';
    game.due = [];
  }
  if (wasCurrent) nextTurn(game, order);
}
