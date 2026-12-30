import {
  isExact,
  overshoot,
  replay,
  type EventLog,
  type GameEvent,
  type GameState,
  type Meld,
  type Overshoot,
  type PlayerId,
  type Settings,
  type Special,
} from './rules';

export const points = (n: number) => n.toLocaleString('en-US');

export const dice = (n: number) => `${n} ${n === 1 ? 'die' : 'dice'}`;

export function nameOf(state: GameState, id: PlayerId | null): string {
  // A pool can outlive the player who banked it.
  return state.players.find((p) => p.id === id)?.name ?? 'Removed player';
}

/** Who won a finished game. */
export function winnerText(state: GameState): string {
  const winners = state.winnerIds.map((id) => nameOf(state, id));
  return winners.length === 1
    ? `${winners[0]} wins`
    : `${new Intl.ListFormat('en').format(winners)} share the win`;
}

/** Short enough for a button. */
export const specialLabels: Record<Special, string> = {
  threePairs: '3 pairs',
  twoTriples: '2 triples',
  fourAndPair: '4 + pair',
  fullHouse: 'Full house',
};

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
      case 'twoTriples':
      case 'fourAndPair':
      case 'fullHouse':
        labels.push(specialLabels[meld.kind]);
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
  // With no final round, a steal is after the points, not the lead.
  const regular = phase === 'play' || state.winningUnlessStolen !== null;

  if (tiebreak) {
    const gap = tiebreak.highScore - turn.total;
    return gap < 0 ? 'High score beaten' : `Needs more than ${points(gap)}`;
  }
  if (!player.onBoard) {
    const gap = settings.openingScore - turn.total;
    if (gap > 0) return `${points(gap)} to open`;
    if (regular && settings.target > player.score + turn.total) return 'Enough to open';
  }
  if (isExact(state)) {
    const gap = settings.target - player.score - turn.total;
    if (gap < 0) return `${points(-gap)} over the target`;
    return gap > 0 ? `Exactly ${points(gap)} to win` : 'Exactly on target: Bank wins';
  }
  if (regular) {
    const gap = settings.target - player.score - turn.total;
    return gap > 0 ? `${points(gap)} to win` : 'Enough to win';
  }
  // Banking a steal takes the pool away from the player who holds it.
  const victim = settings.leftoverDice === 'steal' ? turn.stolen : null;
  const best = Math.max(
    ...state.players
      .filter((p) => p.id !== player.id)
      .map((p) => p.score - (victim?.playerId === p.id ? victim.points : 0)),
  );
  const gap = best - player.score - turn.total;
  return gap < 0 ? 'Enough to lead' : `Needs more than ${points(gap)} to lead`;
}

/** Who gets the points of a bank that goes over, as in "Ben gets 700". */
function giftText(state: GameState, { to, each, choose, wins }: Overshoot, picked?: PlayerId) {
  const names = (picked ? [picked] : to).map((id) => nameOf(state, id));
  if (!names.length) {
    const steals = state.turn.stolen && state.settings.leftoverDice === 'steal';
    return steals ? 'the steal fails' : 'nobody gets the points';
  }
  if (choose && !picked) return `pick who gets ${points(each)}`;
  const win = (text: string) => (wins ? ` and ${text}` : '');
  if (names.length === 1) return `${names[0]} gets ${points(each)}${win('wins')}`;
  if (names.length === 2) return `${names.join(' and ')} get ${points(each)} each${win('win')}`;
  return `the ${names.length} lowest get ${points(each)} each${win('win')}`;
}

/** Information only; the refusal checks decide what can be pressed. */
export function hint(state: GameState): string | null {
  const { turn, pool, settings, tiebreak, players } = state;
  if (turn.fourTwos) {
    return `Four 2s: ${tiebreak ? 'out of the tiebreak' : 'score wiped'}. Press Bust, or Undo.`;
  }
  const gift = overshoot(state);
  if (gift) return `Over by ${points(gift.over)}: ${giftText(state, gift)}`;
  if (turn.last === 'meld' && turn.diceLeft === 6) return 'Hot dice: throw all six again';
  if (turn.last !== null || state.currentPlayerId === null) return null;

  const player = players.find((p) => p.id === state.currentPlayerId)!;
  if (pool) {
    const holder = players.find((p) => p.id === pool.playerId);
    const mercy = settings.leftoverDice === 'steal' && !tiebreak && !player.onBoard && holder;
    return mercy && holder.turnsOnBoard >= settings.mercyTurns ? 'Mercy steal available' : null;
  }
  if (settings.leftoverDice === 'none') return null;
  const previous = state.turns.at(-1);
  const banked = previous?.outcome === 'banked' && previous.playerId !== player.id;
  if (!banked || tiebreak) return null;
  if (settings.leftoverDice === 'steal') return 'Opening turn: can’t be stolen';
  // Every bank but an opening turn can be ridden, so that is why there is no pool.
  return 'Opening turn: can’t be ridden';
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
  twoTriples: 'Two triples',
  fourAndPair: 'Four of a kind + pair',
  fullHouse: 'Full house',
  threePairsOn: 'Three pairs',
  twoTriplesOn: 'Two triples',
  fourAndPairOn: 'Four of a kind + pair',
  fullHouseOn: 'Full house',
  fourTwosWipe: 'Four 2s wipe the score',
  reopenAfterWipe: 'Open again after a wipe',
  mercyTurns: 'Turns before a mercy steal',
  stealOpeningTurns: 'Opening turns can be stolen',
  rideOpeningTurns: 'Opening turns can be ridden',
  tiebreak: 'Ties',
  targetMode: 'Target',
  finalRound: 'Final round',
  leftoverDice: 'Leftover dice',
};

export const choiceLabels = {
  tiebreak: { cutThroat: 'Cut-throat', casual: 'Casual' },
  targetMode: { threshold: 'Threshold', exact: 'Exact' },
  leftoverDice: { none: 'None', ride: 'Ride', steal: 'Steal' },
} as const;

/** The rules that shape a game most, for the setup screen. */
export function summary(settings: Settings): string {
  const { targetMode, finalRound, openingScore, leftoverDice } = settings;
  const ending =
    targetMode === 'exact' ? 'Exact + Welfare' : finalRound ? 'Final round' : 'No final round';
  const leftovers = { none: 'no stealing or riding', ride: 'riding', steal: 'stealing' }[leftoverDice];
  return `${ending}, ${points(openingScore)} to open, ${leftovers}`;
}

function describeChanges(changes: Partial<Settings>): string {
  const [first, ...others] = Object.entries(changes) as [keyof Settings, unknown][];
  if (!first || others.length) return 'Settings changed';
  const [key, value] = first;
  const label = settingLabels[key];
  if (typeof value === 'number') return `${label}: ${points(value)}`;
  if (typeof value === 'boolean') return `${label}: ${value ? 'on' : 'off'}`;
  if (key in choiceLabels) {
    const options: Record<string, string> = choiceLabels[key as keyof typeof choiceLabels];
    return `${label}: ${options[value as string]}`;
  }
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

/** One event in words. `after` is null when it is being undone. */
export function describe(event: GameEvent, before: GameState, after: GameState | null): string {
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
      const verb = before.settings.leftoverDice === 'ride' ? 'is riding' : 'stole';
      return `${name} ${verb} ${points(pool.points)} from ${nameOf(before, pool.playerId)}`;
    }
    case 'next':
      return `${name} throws ${dice(turn.diceLeft)}`;
    case 'bank': {
      const gift = overshoot(before);
      if (gift) return `${name} went over: ${giftText(before, gift, event.to)}`;
      return `${name} banked ${points(turn.total)}`;
    }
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
