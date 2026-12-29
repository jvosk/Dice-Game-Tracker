import type { GameState, PlayerId, TurnRecord } from './types';

export interface ChartPoint {
  /** For a gift, the round of the player's own latest turn, since it adds to that score. */
  round: number;
  /** Where it sits along the chart: its round, or for a gift, part of the way to the next one. */
  at: number;
  turn: TurnRecord;
  /** Points from another player's `turn`, which went over the target. Null for an own turn. */
  gift: number | null;
  /** The game score at this point. */
  score: number;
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
    const start = (turns.find((t) => t.playerId === id)?.round ?? 1) - 1;
    const points: ChartPoint[] = [];
    for (const turn of turns) {
      if (turn.playerId === id) points.push(turnPoint(turn));
      const gift = turn.gifts.find((g) => g.playerId === id);
      if (!gift) continue;
      const { score, points: given } = gift;
      const round = points.at(-1)?.round ?? start;
      points.push({ round, at: round, turn, gift: given, score, solid: score, stub: null });
    }
    // Gifts between the same two turns are spread evenly over the gap.
    for (const { round } of points.filter((p) => p.gift !== null)) {
      const gifts = points.filter((p) => p.gift !== null && p.round === round);
      gifts.forEach((p, i) => (p.at = round + (i + 1) / (gifts.length + 1)));
    }
    return { playerId: id, name, colour, start, points };
  });
}

function turnPoint(turn: TurnRecord): ChartPoint {
  const { round, outcome, total, score } = turn;
  const own = { round, at: round, turn, gift: null, score };
  const reached = score + total;
  if (turn.tiebreak) {
    // Each tiebreak turn stands alone: the game-end score plus that turn, never a sum.
    return outcome === 'banked'
      ? { ...own, solid: reached, stub: null }
      : { ...own, solid: null, stub: reached };
  }
  const lost = turn.stolen || outcome === 'busted' || outcome === 'over';
  return { ...own, solid: score, stub: lost ? reached : null };
}
