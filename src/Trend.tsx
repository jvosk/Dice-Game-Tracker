import { ticks } from './Plot';
import { total, type PlayedGame, type Tally } from './stats';

interface Props {
  /** Oldest first. */
  games: readonly PlayedGame[];
  figure: (tally: Tally) => number | null;
  show: (value: number | null) => string;
  /** The top of the scale. Without it, the highest dot sets it. */
  top?: number;
  picked: number | null;
  onPick: (game: number) => void;
}

/** How many games the line averages. */
const LATEST = 10;
const WIDTH = 360;
const HEIGHT = 96;
const LEFT = 42;
const RIGHT = WIDTH - 8;
const TOP = 8;
const BOTTOM = HEIGHT - 8;

/** One figure over a player's games: a dot for each, and a line through the running average. */
export function Trend({ games, figure, show, top, picked, onPick }: Props) {
  const dots = games.map(figure);
  const line = games.map((_, i) => figure(total(games.slice(Math.max(0, i + 1 - LATEST), i + 1))));
  const ceiling = top ?? Math.max(1, ...dots.map((value) => value ?? 0));
  const gap = (RIGHT - LEFT) / (games.length - 1);
  const x = (i: number) => LEFT + i * gap;
  const y = (value: number) => BOTTOM - (value / ceiling) * (BOTTOM - TOP);
  const size = Math.min(4, Math.max(1.5, gap * 0.35));

  const pick = (event: PointerEvent & { currentTarget: SVGSVGElement }) => {
    if (event.type === 'pointermove' && !event.buttons) return;
    const box = event.currentTarget.getBoundingClientRect();
    const at = ((event.clientX - box.left) / box.width) * WIDTH;
    onPick(Math.min(games.length - 1, Math.max(0, Math.round((at - LEFT) / gap))));
  };

  return (
    <svg
      class="plot trend"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      aria-hidden="true"
      onPointerDown={pick}
      onPointerMove={pick}
    >
      {(top ? [0, top / 2, top] : ticks(ceiling, 3)).map((value) => (
        <g key={value}>
          <line class="grid" x1={LEFT} x2={RIGHT} y1={y(value)} y2={y(value)} />
          <text x={LEFT - 8} y={y(value) + 4} text-anchor="end">
            {show(value)}
          </text>
        </g>
      ))}
      {picked !== null && <line class="chosen" x1={x(picked)} x2={x(picked)} y1={TOP} y2={BOTTOM} />}
      {dots.map(
        (value, i) =>
          value !== null && (
            <circle key={i} class={i === picked ? 'mark' : 'mark past'} cx={x(i)} cy={y(value)} r={size} />
          ),
      )}
      <polyline
        points={line.flatMap((value, i) => (value === null ? [] : [`${x(i)},${y(value)}`])).join(' ')}
      />
    </svg>
  );
}
