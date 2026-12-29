import { useState } from 'preact/hooks';
import { points } from './describe';
import { colourOf, Mark, Plot } from './Plot';
import { chartLines, isExact, type ChartLine, type ChartPoint, type GameState } from './rules';

interface Props {
  state: GameState;
  onClose: () => void;
}

export function ChartScreen({ state, onClose }: Props) {
  const [showBusts, setShowBusts] = useState(true);
  const [chosen, setChosen] = useState<string | null>(null);
  const [round, setRound] = useState<number | null>(null);
  const lines = chartLines(state);
  const kinds = ['banked', 'steal', 'stolen', 'busted', 'wiped'] as const;
  const exact = isExact(state) || state.turns.some((t) => t.outcome === 'over');
  const lastRound = Math.max(0, ...state.turns.map((t) => t.round));
  const step = (by: number) => {
    const next = (round ?? lastRound + 1) + by;
    setRound(next > lastRound ? null : Math.max(1, next));
  };

  return (
    <main class="game chart">
      <div class="title">
        <h1>Score chart</h1>
        <button type="button" onClick={onClose}>
          Back
        </button>
      </div>
      <label class="switch">
        <span>Show busts</span>
        <input
          type="checkbox"
          role="switch"
          checked={showBusts}
          onChange={(event) => setShowBusts(event.currentTarget.checked)}
        />
      </label>
      <Plot
        state={state}
        lines={lines}
        width={360}
        height={330}
        showBusts={showBusts}
        chosen={chosen}
        round={round}
        onRound={setRound}
      />
      <ul class="marks" aria-label="Chart marks">
        {[...kinds, ...(exact ? (['over', 'gift'] as const) : [])].map((kind) => (
          <li key={kind}>
            <svg viewBox="-6 -6 12 12" aria-hidden="true">
              <Mark kind={kind} x={0} y={0} colour="currentColor" size={4} />
            </svg>
            {markLabels[kind]}
          </li>
        ))}
      </ul>
      <section class="players">
        <div class="heading">
          <button type="button" aria-label="Earlier turn" disabled={!lastRound || round === 1} onClick={() => step(-1)}>
            ‹
          </button>
          <h2 data-testid="round">{round === null ? 'Scores now' : `Turn ${round}`}</h2>
          <button type="button" aria-label="Later turn" disabled={round === null} onClick={() => step(1)}>
            ›
          </button>
        </div>
        <ul data-testid="readout">
          {lines.map((line) => {
            const { score, note } = readout(state, line, round);
            return (
              <li key={line.playerId}>
                <button
                  type="button"
                  aria-pressed={chosen === line.playerId}
                  onClick={() => setChosen(chosen === line.playerId ? null : line.playerId)}
                >
                  <i style={{ background: colourOf(line) }} />
                  <span class="name">{line.name}</span>
                  <small>{note}</small>
                  <strong>{score}</strong>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    </main>
  );
}

const markLabels = {
  banked: 'Bank',
  steal: 'Steal',
  stolen: 'Stolen',
  busted: 'Bust',
  wiped: 'Wiped',
  over: 'Over',
  gift: 'Gift',
};

/** The game score after a round, and what the player did in it. */
function readout(state: GameState, line: ChartLine, round: number | null) {
  if (round === null) {
    const player = state.players.find((p) => p.id === line.playerId)!;
    return { score: points(player.score), note: '' };
  }
  const latest = line.points.findLast((p) => p.round <= round);
  if (!latest) return { score: '–', note: line.start >= round ? 'not in yet' : '' };
  return {
    score: points(latest.score),
    note: line.points
      .filter((p) => p.round === round)
      .map(describeTurn)
      .join(', '),
  };
}

function describeTurn({ turn, gift }: ChartPoint): string {
  if (gift !== null) return `gift +${points(gift)}`;
  const total = points(turn.total);
  if (turn.stolen) return `${total} stolen`;
  switch (turn.outcome) {
    case 'banked':
      return `${turn.steal ? 'stole, ' : turn.ride ? 'rode, ' : ''}+${total}`;
    case 'busted':
      return turn.total ? `bust on ${total}` : 'bust';
    case 'over':
      return `over with ${total}`;
    case 'wiped':
      return turn.tiebreak ? 'out on four 2s' : 'wiped';
  }
}
