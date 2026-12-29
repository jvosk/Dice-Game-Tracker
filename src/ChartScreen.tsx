import { useState } from 'preact/hooks';
import { points } from './describe';
import { chartLines, type ChartLine, type ChartPoint, type GameState } from './rules';

// The drawing's own units; it scales to the width of the phone.
const WIDTH = 360;
const HEIGHT = 330;
const LEFT = 36;
const RIGHT = WIDTH - 10;
const TOP = 14;
const BOTTOM = HEIGHT - 20;

// This order keeps neighbours apart for colour-blind players on this background.
const COLOURS = [
  '#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263',
];

/** Set by joining order, so removing someone never recolours the rest. */
const colourOf = (playerId: string) => COLOURS[Number(playerId.slice(1)) - 1] ?? '#a9bdb5';

interface Props {
  state: GameState;
  onClose: () => void;
}

export function ChartScreen({ state, onClose }: Props) {
  const [showBusts, setShowBusts] = useState(true);
  const [chosen, setChosen] = useState<string | null>(null);
  const [round, setRound] = useState<number | null>(null);
  const lines = chartLines(state);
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
        lastRound={lastRound}
        showBusts={showBusts}
        chosen={chosen}
        round={round}
        onRound={setRound}
      />
      <ul class="marks" aria-label="Chart marks">
        {(['banked', 'steal', 'stolen', 'busted', 'wiped'] as const).map((kind) => (
          <li key={kind}>
            <svg viewBox="-6 -6 12 12" aria-hidden="true">
              <Mark kind={kind} x={0} y={0} colour="currentColor" size={4} />
            </svg>
            {{ banked: 'Bank', steal: 'Steal', stolen: 'Stolen', busted: 'Bust', wiped: 'Wiped' }[kind]}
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
                  <i style={{ background: colourOf(line.playerId) }} />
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

/** The game score after a round, and what the player did in it. */
function readout(state: GameState, line: ChartLine, round: number | null) {
  if (round === null) {
    const player = state.players.find((p) => p.id === line.playerId)!;
    return { score: points(player.score), note: '' };
  }
  const latest = line.points.findLast((p) => p.round <= round);
  if (!latest) return { score: '–', note: line.start >= round ? 'not in yet' : '' };
  return {
    score: points(latest.turn.score),
    note: latest.round === round ? describeTurn(latest) : '',
  };
}

function describeTurn({ turn }: ChartPoint): string {
  const total = points(turn.total);
  if (turn.stolen) return `${total} stolen`;
  switch (turn.outcome) {
    case 'banked':
      return `${turn.steal ? 'stole, ' : ''}+${total}`;
    case 'busted':
      return turn.total ? `bust on ${total}` : 'bust';
    case 'wiped':
      return turn.tiebreak ? 'out on four 2s' : 'wiped';
  }
}

interface PlotProps {
  state: GameState;
  lines: ChartLine[];
  lastRound: number;
  showBusts: boolean;
  chosen: string | null;
  round: number | null;
  onRound: (round: number) => void;
}

function Plot({ state, lines, lastRound, showBusts, chosen, round, onRound }: PlotProps) {
  const { target } = state.settings;
  const highest = Math.max(
    target,
    ...lines.flatMap((l) => l.points.map((p) => Math.max(p.solid ?? 0, p.stub ?? 0))),
  );
  const top = highest * 1.04;
  const rounds = Math.max(lastRound, 4);
  const x = (r: number) => LEFT + (r / rounds) * (RIGHT - LEFT);
  const y = (score: number) => BOTTOM - (score / top) * (BOTTOM - TOP);
  const size = Math.min(4, Math.max(2.5, (x(1) - x(0)) * 0.35));

  const tiebreak = state.turns.find((t) => t.tiebreak);
  // The tiebreak starts level, so its first turn marks the boundary for everyone.
  const boundary = tiebreak && x(tiebreak.round - 0.5);

  const pick = (event: PointerEvent & { currentTarget: SVGSVGElement }) => {
    if (!lastRound || (event.type === 'pointermove' && !event.buttons)) return;
    const box = event.currentTarget.getBoundingClientRect();
    const at = ((event.clientX - box.left) / box.width) * WIDTH;
    const nearest = Math.round(((at - LEFT) / (RIGHT - LEFT)) * rounds);
    onRound(Math.min(lastRound, Math.max(1, nearest)));
  };

  // Whoever is highlighted is drawn last, on top.
  const ordered = [...lines].sort(
    (a, b) => Number(a.playerId === chosen) - Number(b.playerId === chosen),
  );
  return (
    <svg
      class="plot"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label="Banked score by turn, one line per player"
      onPointerDown={pick}
      onPointerMove={pick}
    >
      {ticks(top, 5).map((score) => (
        <g key={score}>
          <line class="grid" x1={LEFT} x2={RIGHT} y1={y(score)} y2={y(score)} />
          <text x={LEFT - 5} y={y(score) + 4} text-anchor="end">
            {highest >= 10_000 && score ? `${score / 1_000}K` : points(score)}
          </text>
        </g>
      ))}
      {ticks(rounds, 8).map((r) => (
        <text key={r} x={x(r)} y={HEIGHT - 5} text-anchor="middle">
          {r}
        </text>
      ))}
      {boundary && (
        <>
          <line class="boundary" x1={boundary} x2={boundary} y1={TOP} y2={BOTTOM} />
          <text x={boundary - 4} y={BOTTOM - 6} text-anchor="end">
            Tiebreak
          </text>
        </>
      )}
      <line class="target" data-testid="target" x1={LEFT} x2={RIGHT} y1={y(target)} y2={y(target)} />
      <text x={LEFT + 4} y={y(target) + 13}>
        {points(target)} to win
      </text>
      {round !== null && <line class="chosen" x1={x(round)} x2={x(round)} y1={TOP} y2={BOTTOM} />}
      {ordered.map((line) => (
        <PlayerLine
          key={line.playerId}
          line={line}
          x={x}
          y={y}
          size={size}
          showBusts={showBusts}
          faded={chosen !== null && chosen !== line.playerId}
        />
      ))}
      {!lastRound && (
        <text x={(LEFT + RIGHT) / 2} y={HEIGHT / 2} text-anchor="middle">
          Lines appear as turns finish
        </text>
      )}
    </svg>
  );
}

interface LineProps {
  line: ChartLine;
  x: (round: number) => number;
  y: (score: number) => number;
  size: number;
  showBusts: boolean;
  faded: boolean;
}

function PlayerLine({ line, x, y, size, showBusts, faded }: LineProps) {
  const colour = colourOf(line.playerId);
  let last = { x: x(line.start), y: y(0) };
  const path = [last];
  const stubs = [];
  const marks = [];
  for (const { round, turn, solid, stub } of line.points) {
    const from = last;
    const at = x(round);
    if (solid !== null) path.push((last = { x: at, y: y(solid) }));
    if (turn.outcome === 'banked' && !turn.stolen) {
      marks.push(
        <Mark key={round} kind={turn.steal ? 'steal' : 'banked'} x={at} y={last.y} colour={colour} size={size} />,
      );
    } else if (turn.outcome === 'wiped' && solid !== null) {
      marks.push(<Mark key={round} kind="wiped" x={at} y={last.y} colour={colour} size={size + 1} />);
    }
    // Stolen turns always show; the switch is only about busts.
    if (stub === null || (!turn.stolen && !showBusts)) continue;
    stubs.push(
      <g key={round} class="stub" data-testid={turn.stolen ? 'stolen' : 'bust'}>
        <line x1={from.x} y1={from.y} x2={at} y2={y(stub)} stroke={colour} />
        <Mark kind={turn.stolen ? 'stolen' : 'busted'} x={at} y={y(stub)} colour={colour} size={size} />
      </g>,
    );
  }
  return (
    <g class={faded ? 'line faded' : 'line'} data-testid={`line-${line.name}`}>
      {stubs}
      <polyline points={path.map((p) => `${p.x},${p.y}`).join(' ')} stroke={colour} />
      {marks}
    </g>
  );
}

interface MarkProps {
  kind: 'banked' | 'steal' | 'stolen' | 'busted' | 'wiped';
  x: number;
  y: number;
  colour: string;
  size: number;
}

function Mark({ kind, x, y, colour, size }: MarkProps) {
  const at = `translate(${x} ${y})`;
  const s = size;
  switch (kind) {
    case 'banked':
      return <circle class="mark" transform={at} r={s} fill={colour} />;
    case 'steal': {
      const d = s * 1.45;
      return <path class="mark" transform={at} d={`M0 ${-d}L${d} 0L0 ${d}L${-d} 0Z`} fill={colour} />;
    }
    case 'wiped':
      return <path class="mark" transform={at} d={`M${-s} ${-s}H${s}L0 ${s}Z`} fill={colour} />;
    case 'stolen':
      return <circle class="open" transform={at} r={s - 0.5} stroke={colour} />;
    case 'busted':
      return <path class="open" transform={at} d={`M${-s} ${-s}L${s} ${s}M${-s} ${s}L${s} ${-s}`} stroke={colour} />;
  }
}

/** Round numbers from zero up to `top`, with at most `most` steps. */
function ticks(top: number, most: number): number[] {
  let size = 1;
  for (let i = 0; top / size > most; i++) size *= i % 3 === 1 ? 2.5 : 2; // 1, 2, 5, 10, 20, 50
  return Array.from({ length: Math.floor(top / size) + 1 }, (_, i) => i * size);
}
