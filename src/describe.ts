import {
  replay,
  type EventLog,
  type GameEvent,
  type GameState,
  type Meld,
  type PlayerId,
  type Settings,
} from './rules';

export const points = (n: number) => n.toLocaleString('en-US');

export const dice = (n: number) => `${n} ${n === 1 ? 'die' : 'dice'}`;

export function nameOf(state: GameState, id: PlayerId | null): string {
  // A pool can outlive the player who banked it.
  return state.players.find((p) => p.id === id)?.name ?? 'Removed player';
}

/** The melds as the dice set aside, with extra dice joined to their triple. */
export function meldLabels(melds: readonly Meld[]): string[] {
  const labels: string[] = [];
  for (const meld of melds) {
    switch (meld.kind) {
      case 'extra':
        labels.push(labels.at(-1)![0] + labels.pop()!);
        break;
      case 'triple':
        labels.push(String(meld.face).repeat(3));
        break;
      case 'single':
        labels.push(String(meld.face));
        break;
      case 'straight':
        labels.push('Straight');
        break;
      case 'threePairs':
        labels.push('3 pairs');
        break;
    }
  }
  return labels;
}

/** What the current player still needs, counting the points in this turn. */
export function stillNeeds(state: GameState): string {
  const { settings, turn, phase, tiebreak } = state;
  const player = state.players.find((p) => p.id === state.currentPlayerId);
  if (!player || turn.fourTwos) return '';

  if (tiebreak) {
    const gap = tiebreak.highScore - turn.total;
    return gap < 0 ? 'High score beaten' : `Needs more than ${points(gap)}`;
  }
  if (!player.onBoard) {
    const gap = settings.openingScore - turn.total;
    if (gap > 0) return `${points(gap)} to open`;
    if (phase === 'play') return 'Enough to open';
  }
  if (phase === 'play') {
    const gap = settings.target - player.score - turn.total;
    return gap > 0 ? `${points(gap)} to win` : 'Enough to win';
  }
  // Banking a steal takes the pool away from the player who holds it.
  const best = Math.max(
    ...state.players
      .filter((p) => p.id !== player.id)
      .map((p) => p.score - (turn.stolen?.playerId === p.id ? turn.stolen.points : 0)),
  );
  const gap = best - player.score - turn.total;
  return gap < 0 ? 'Enough to lead' : `Needs more than ${points(gap)} to lead`;
}

/** Information only; the refusal checks decide what can be pressed. */
export function hint(state: GameState): string | null {
  const { turn, pool, settings, tiebreak, players } = state;
  if (turn.fourTwos) {
    return `Four 2s: ${tiebreak ? 'out of the tiebreak' : 'score wiped'}. Press Bust, or Undo.`;
  }
  if (turn.last === 'meld' && turn.diceLeft === 6) return 'Hot dice: throw all six again';
  if (turn.last !== null || state.currentPlayerId === null) return null;

  const player = players.find((p) => p.id === state.currentPlayerId)!;
  if (pool) {
    const holder = players.find((p) => p.id === pool.playerId);
    const mercy = !tiebreak && !player.onBoard && holder;
    return mercy && holder.turnsOnBoard >= settings.mercyTurns ? 'Mercy steal available' : null;
  }
  const previous = state.turns.at(-1);
  const banked = previous?.outcome === 'banked' && previous.playerId !== player.id;
  return banked && !tiebreak ? 'Opening turn: can’t be stolen' : null;
}

export const settingLabels: Record<keyof Settings, string> = {
  target: 'Points to win',
  openingScore: 'Points to open',
  single1: 'Single 1',
  single5: 'Single 5',
  triples: 'Triple values',
  ofAKind: 'Four or more of a kind',
  fixedOfAKind: 'Fixed values',
  straight: 'Straight',
  threePairs: 'Three pairs',
  fourTwosWipe: 'Four 2s wipe the score',
  reopenAfterWipe: 'Open again after a wipe',
  mercyTurns: 'Turns before a mercy steal',
  stealOpeningTurns: 'Opening turns can be stolen',
  tiebreak: 'Tie for highest',
};

function describeChanges(changes: Partial<Settings>): string {
  const [first, ...others] = Object.entries(changes) as [keyof Settings, unknown][];
  if (!first || others.length) return 'Settings changed';
  const [key, value] = first;
  const label = settingLabels[key];
  if (typeof value === 'number') return `${label}: ${points(value)}`;
  if (typeof value === 'boolean') return `${label}: ${value ? 'on' : 'off'}`;
  return `${label} changed`;
}

/** The latest thing that happened, for spotting a wrong key. */
export function lastAction(log: EventLog): string {
  const last = log.at(-1)!;
  if (last.type === 'undo') {
    const undone = log.find((event) => event.id === last.undoes)!;
    // Undoing restores the state that the undone event was pressed in.
    return `Undid: ${describe(undone, replay(log), null)}`;
  }
  if (last.type === 'start') return 'Game started';
  return describe(last, replay(log.slice(0, -1)), replay(log));
}

function describe(event: GameEvent, before: GameState, after: GameState | null): string {
  const { turn, tiebreak } = before;
  const name = nameOf(before, before.currentPlayerId);
  switch (event.type) {
    case 'meld': {
      const label = meldLabels([...turn.melds, event.meld]).at(-1);
      if (!after) return `${name} kept ${label}`;
      if (after.turn.fourTwos) return `${name} kept 2222: ${tiebreak ? 'out' : 'score wiped'}`;
      return `${name} kept ${label}, +${points(after.turn.total - turn.total)}`;
    }
    case 'steal': {
      const pool = before.pool!;
      return `${name} stole ${points(pool.points)} from ${nameOf(before, pool.playerId)}`;
    }
    case 'next':
      return `${name} throws ${dice(turn.diceLeft)}`;
    case 'bank':
      return `${name} banked ${points(turn.total)}`;
    case 'bust':
      if (turn.fourTwos) return `${name}’s turn ended on four 2s`;
      return turn.total ? `${name} bust, losing ${points(turn.total)}` : `${name} bust`;
    case 'pass':
      return `${name} passed`;
    case 'addPlayer':
      return `${event.player.name} joined`;
    case 'renamePlayer':
      return `${nameOf(before, event.playerId)} renamed ${event.name}`;
    case 'removePlayer':
      return `${nameOf(before, event.playerId)} removed`;
    case 'settings':
      return describeChanges(event.changes);
    case 'start':
    case 'undo':
      return '';
  }
}
