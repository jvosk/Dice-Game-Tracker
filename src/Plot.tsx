import { points } from './describe';
import { isExact, type ChartLine, type GameState } from './rules';

// This order keeps neighbours apart for colour-blind players on this background.
const COLOURS = [
  '#338ced',
  '#e76624',
  '#00a888',
  '#d28e05',
  '#e24d8b',
  '#0aac23',
  '#9887ef',
  '#eb6263',
  '#f3f1e7',
  '#8d9a95',
];

/** Games saved before the ten-player limit can hold more, so the last colour repeats. */
export const colourOf = ({ colour }: { colour: number }) => COLOURS[colour] ?? COLOURS.at(-1)!;

interface PlotProps {
  state: GameState;
  lines: ChartLine[];
  /** The drawing's own units; it scales to the width it is given. */
  width: number;
  height: number;
  /** Small, for a glance during play: lines only, each ending in a dot. */
  compact?: boolean;
  showBusts?: boolean;
  /** The highlighted player. */
  chosen?: string | null;
  round?: number | null;
  onRound?: (round: number) => void;
}

export function Plot(props: PlotProps) {
  const { state, lines, width, height, compact = false, onRound } = props;
  const { showBusts = false, chosen = null, round = null } = props;
  const left = 36;
  const right = width - 10;
  const top = compact ? 8 : 14;
  const bottom = height - (compact ? 16 : 20);
  const lastRound = Math.max(0, ...state.turns.map((t) => t.round));
  const { target } = state.settings;
  const reached = Math.max(
    0,
    ...lines.flatMap((l) => l.points.map((p) => Math.max(p.solid ?? 0, (!compact && p.stub) || 0))),
  );
  // A small chart zooms in on the scores so far, until someone nears the target.
  const showTarget = !compact || reached >= target * 0.75;
  const highest = Math.max(reached, showTarget ? target : Math.min(target, 1_000));
  const ceiling = highest * 1.04;
  // A gift after the last turn sits a little past it.
  const rounds = Math.max(lastRound, 4, ...lines.flatMap((l) => l.points.map((p) => p.at)));
  const x = (r: number) => left + (r / rounds) * (right - left);
  const y = (score: number) => bottom - (score / ceiling) * (bottom - top);
  const size = Math.min(4, Math.max(2.5, (x(1) - x(0)) * 0.35));

  const tiebreak = state.turns.find((t) => t.tiebreak);
  // The tiebreak starts level, so its first turn marks the boundary for everyone.
  const boundary = tiebreak && x(tiebreak.round - 0.5);

  const pick = (event: PointerEvent & { currentTarget: SVGSVGElement }) => {
    if (!onRound || !lastRound || (event.type === 'pointermove' && !event.buttons)) return;
    const box = event.currentTarget.getBoundingClientRect();
    const at = ((event.clientX - box.left) / box.width) * width;
    const nearest = Math.round(((at - left) / (right - left)) * rounds);
    onRound(Math.min(lastRound, Math.max(1, nearest)));
  };

  // Whoever is highlighted is drawn last, on top.
  const ordered = [...lines].sort(
    (a, b) => Number(a.playerId === chosen) - Number(b.playerId === chosen),
  );
  return (
    <svg
      class="plot"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="Banked score by turn, one line per player"
      onPointerDown={pick}
      onPointerMove={pick}
    >
      {ticks(ceiling, compact ? 3 : 5).map((score) => (
        <g key={score}>
          <line class="grid" x1={left} x2={right} y1={y(score)} y2={y(score)} />
          <text x={left - 5} y={y(score) + 4} text-anchor="end">
            {highest >= 10_000 && score ? `${score / 1_000}K` : points(score)}
          </text>
        </g>
      ))}
      {ticks(rounds, 8).map((r) => (
        <text key={r} x={x(r)} y={height - 5} text-anchor="middle">
          {r}
        </text>
      ))}
      {boundary && (
        <>
          <line class="boundary" x1={boundary} x2={boundary} y1={top} y2={bottom} />
          <text x={boundary - 4} y={bottom - 6} text-anchor="end">
            Tiebreak
          </text>
        </>
      )}
      {showTarget && (
        <line class="target" x1={left} x2={right} y1={y(target)} y2={y(target)} />
      )}
      {!compact && (
        <text x={left + 4} y={y(target) + 13}>
          {isExact(state) && 'Exactly '}
          {points(target)} to win
        </text>
      )}
      {round !== null && <line class="chosen" x1={x(round)} x2={x(round)} y1={top} y2={bottom} />}
      {ordered.map((line) => (
        <PlayerLine
          key={line.playerId}
          line={line}
          x={x}
          y={y}
          size={size}
          compact={compact}
          showBusts={showBusts}
          faded={chosen !== null && chosen !== line.playerId}
        />
      ))}
      {!lastRound && (
        <text x={(left + right) / 2} y={height / 2} text-anchor="middle">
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
  compact: boolean;
  showBusts: boolean;
  faded: boolean;
}

function PlayerLine({ line, x, y, size, compact, showBusts, faded }: LineProps) {
  const colour = colourOf(line);
  let last = { x: x(line.start), y: y(0) };
  // Gifts are dotted, so the player's own scoring is a new solid piece after each one.
  const paths = [[last]];
  const gifts = [];
  const stubs = [];
  const marks = [];
  for (const [i, { at: position, turn, gift, solid, stub }] of line.points.entries()) {
    const from = last;
    const at = x(position);
    if (solid !== null) last = { x: at, y: y(solid) };
    if (gift !== null) {
      paths.push([last]);
      gifts.push(
        <line key={i} class="gift" data-testid="gift" x1={from.x} y1={from.y} x2={at} y2={last.y} stroke={colour} />,
      );
      if (!compact) {
        marks.push(<Mark key={i} kind="gift" x={at} y={last.y} colour={colour} size={size} />);
      }
      continue;
    }
    if (solid !== null) paths.at(-1)!.push(last);
    if (compact) continue;
    if (turn.outcome === 'banked' && !turn.stolen) {
      marks.push(
        <Mark key={i} kind={turn.steal ? 'steal' : 'banked'} x={at} y={last.y} colour={colour} size={size} />,
      );
    } else if (turn.outcome === 'wiped' && solid !== null) {
      marks.push(<Mark key={i} kind="wiped" x={at} y={last.y} colour={colour} size={size + 1} />);
    }
    // Stolen turns always show; the switch is only about busts.
    if (stub === null || (!turn.stolen && !showBusts)) continue;
    const lost = turn.stolen ? 'stolen' : turn.outcome === 'over' ? 'over' : 'busted';
    const testId = lost === 'busted' ? 'bust' : lost;
    stubs.push(
      <g key={i} class="stub" data-testid={testId}>
        <line x1={from.x} y1={from.y} x2={at} y2={y(stub)} stroke={colour} />
        <Mark kind={lost} x={at} y={y(stub)} colour={colour} size={size} />
      </g>,
    );
  }
  if (compact && line.points.length) {
    marks.push(<Mark key="end" kind="banked" x={last.x} y={last.y} colour={colour} size={size} />);
  }
  return (
    <g class={faded ? 'line faded' : 'line'} data-testid={`line-${line.name}`}>
      {stubs}
      {paths.map((path, i) => (
        <polyline key={i} points={path.map((p) => `${p.x},${p.y}`).join(' ')} stroke={colour} />
      ))}
      {gifts}
      {marks}
    </g>
  );
}

interface MarkProps {
  kind: 'banked' | 'steal' | 'stolen' | 'busted' | 'wiped' | 'over' | 'gift';
  x: number;
  y: number;
  colour: string;
  size: number;
}

export function Mark({ kind, x, y, colour, size }: MarkProps) {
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
    case 'gift':
      return <rect class="mark" transform={at} x={-s} y={-s} width={2 * s} height={2 * s} fill={colour} />;
    case 'over':
      return <path class="open" transform={at} d={`M${-s} ${s}H${s}L0 ${-s}Z`} stroke={colour} />;
    case 'stolen':
      return <circle class="open" transform={at} r={s - 0.5} stroke={colour} />;
    case 'busted':
      return <path class="open" transform={at} d={`M${-s} ${-s}L${s} ${s}M${-s} ${s}L${s} ${-s}`} stroke={colour} />;
  }
}

/** Round numbers from zero up to `top`, with at most `most` steps. */
export function ticks(top: number, most: number): number[] {
  let size = 1;
  for (let i = 0; top / size > most; i++) size *= i % 3 === 1 ? 2.5 : 2; // 1, 2, 5, 10, 20, 50
  return Array.from({ length: Math.floor(top / size) + 1 }, (_, i) => i * size);
}
