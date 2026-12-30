import { describe, meldLabels, nameOf, points } from './describe';
import { steps, type EventLog, type Step } from './rules';

export type LogEntry =
  /** Starts each round of turns. */
  | { kind: 'heading'; text: string }
  /** Anything between turns, such as a changed setting or a new player. */
  | { kind: 'note'; text: string }
  | {
      kind: 'turn';
      name: string;
      colour: number;
      result: string;
      /** The game score straight after the turn. Null in a tiebreak, which never changes it. */
      score: string | null;
      /** What was kept, and who gained or lost points by it. */
      details: string[];
    };

/** The game told turn by turn, oldest first. Undone presses are left out. */
export function turnLog(log: EventLog): LogEntry[] {
  const all = steps(log);
  const last = all.at(-1)?.after;
  if (!last) return [];
  const entries: LogEntry[] = [];
  let heading = '';
  for (const step of all) {
    const { event, before, after } = step;
    switch (event.type) {
      case 'meld':
      case 'steal':
      case 'next':
        continue;
      case 'bank':
      case 'bust': {
        const index = before.turns.length;
        const { round, tiebreak } = after.turns[index]!;
        const text = `${tiebreak ? 'Tiebreak, turn' : 'Turn'} ${round}`;
        if (text !== heading) entries.push({ kind: 'heading', text });
        heading = text;
        // Whether it was stolen is only known once the next player has banked.
        entries.push(turnEntry(step, last.turns[index]!.stolen));
        continue;
      }
      case 'renamePlayer':
        // Merging two people can leave a rename from a name to itself.
        if (nameOf(before, event.playerId) === event.name) continue;
      // Falls through: any other rename is worth a note.
      default:
        entries.push({ kind: 'note', text: describe(event, before, after) });
    }
  }
  const { turn } = last;
  if (turn.last !== null) {
    const name = nameOf(last, last.currentPlayerId);
    entries.push({ kind: 'note', text: `${name} was on ${points(turn.total)}, not banked` });
  }
  return entries;
}

function turnEntry({ event, before, after }: Step, stolenLater: boolean): LogEntry {
  const { melds, stolen } = before.turn;
  const turn = after.turns.at(-1)!;
  const { name, colour } = before.players.find((p) => p.id === turn.playerId)!;
  const total = points(turn.total);
  const result = {
    banked: `+${total}`,
    busted: turn.total ? `bust on ${total}` : 'bust',
    wiped: turn.tiebreak ? 'out on four 2s' : 'wiped',
    over: `over with ${total}`,
  }[turn.outcome];

  const details: string[] = [];
  if (stolen) {
    const from = `${points(stolen.points)} from ${nameOf(before, stolen.playerId)}`;
    // Going over still takes the points, but only if there is someone to give them to.
    const failed = turn.outcome !== 'banked' && !turn.gifts.length;
    if (turn.ride) details.push(`rode ${from}`);
    else details.push(failed ? `tried to steal ${from}` : `stole ${from}`);
  }
  if (melds.length) details.push(meldLabels(melds).join(', '));
  if (turn.outcome === 'over') details.push(describe(event, before, after));
  if (stolenLater) details.push('stolen by the next player');
  const score = turn.tiebreak ? null : points(turn.score);
  return { kind: 'turn', name, colour, result, score, details };
}
