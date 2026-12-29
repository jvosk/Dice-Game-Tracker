import type { GameState, PlayerId } from './types';

type State = Pick<GameState, 'settings' | 'phase' | 'players' | 'currentPlayerId' | 'turn'>;

/** What Bank would do now, when it would take the player past an exact target. */
export interface Overshoot {
  over: number;
  /** Who gets points: everyone here, or one of them if `choose` is set. Empty if nobody can. */
  to: readonly PlayerId[];
  /** Points for each player who gets any. */
  each: number;
  /** Cut-throat with a tie for lowest: the scorer picks who gets the points. */
  choose: boolean;
  /** True if a player who gets the points lands exactly on the target. */
  wins: boolean;
}

/** A final round that is already on carries on, so an exact target waits for regular play. */
export const isExact = ({ settings, phase }: Pick<GameState, 'settings' | 'phase'>): boolean =>
  settings.targetMode === 'exact' && phase === 'play';

/** Shares of a split are rounded down to this. */
const SHARE_STEP = 50;

export function overshoot(state: State): Overshoot | null {
  const { settings, players, currentPlayerId, turn } = state;
  const player = players.find((p) => p.id === currentPlayerId);
  if (!player || !isExact(state) || turn.total === 0 || turn.fourTwos) return null;
  const over = player.score + turn.total - settings.target;
  if (over <= 0) return null;

  // Banking a steal takes the points from their holder first.
  const victim = settings.leftoverDice === 'steal' ? turn.stolen : null;
  const scores = players.map(({ id, score }) => ({
    id,
    score: id === victim?.playerId ? score - victim.points : score,
  }));
  const lowest = Math.min(...scores.map((p) => p.score));
  const tied = scores.filter((p) => p.score === lowest).map((p) => p.id);
  const choose = settings.tiebreak === 'cutThroat' && tied.length > 1;
  const each =
    choose || tied.length === 1
      ? turn.total
      : Math.floor(turn.total / tied.length / SHARE_STEP) * SHARE_STEP;

  if (tied.includes(player.id) || each === 0 || lowest + each > settings.target) {
    return { over, to: [], each: 0, choose: false, wins: false };
  }
  return { over, to: tied, each, choose, wins: lowest + each === settings.target };
}
