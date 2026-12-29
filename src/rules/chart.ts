import type { GameState, PlayerId, TurnRecord } from './types';

export interface ChartPoint {
  round: number;
  turn: TurnRecord;
  /** Where the solid line goes, or null if this turn is only a stub. */
  solid: number | null;
  /** Where a dashed stub from the last solid point ends: points that were lost. */
  stub: number | null;
}

export interface ChartLine {
  playerId: PlayerId;
  name: string;
  colour: number;
  /** The round before the player's first turn, where their line starts at zero. */
  start: number;
  points: ChartPoint[];
}

/** One line for each player still in the game, in seat order. */
export function chartLines({ players, turns }: GameState): ChartLine[] {
  return players.map(({ id, name, colour }) => {
    const points = turns.filter((t) => t.playerId === id).map(chartPoint);
    return { playerId: id, name, colour, start: (points[0]?.round ?? 1) - 1, points };
  });
}

function chartPoint(turn: TurnRecord): ChartPoint {
  const { round, outcome, total, score } = turn;
  const reached = score + total;
  if (turn.tiebreak) {
    // Each tiebreak turn stands alone: the game-end score plus that turn, never a sum.
    return outcome === 'banked'
      ? { round, turn, solid: reached, stub: null }
      : { round, turn, solid: null, stub: reached };
  }
  const lost = turn.stolen || outcome === 'busted';
  return { round, turn, solid: score, stub: lost ? reached : null };
}
