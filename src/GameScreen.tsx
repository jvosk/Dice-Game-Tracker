import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { dice, hint, lastAction, meldLabels, nameOf, points, stillNeeds } from './describe';
import { Keypad } from './Keypad';
import { colourOf, Plot } from './Plot';
import { chartLines, isExact, overshoot, type EventLog, type GameState, type Request } from './rules';

export interface ScreenProps {
  log: EventLog;
  state: GameState;
  onPress: (request: Request) => void;
  onUndo: () => void;
  onChart: () => void;
}

interface Props extends ScreenProps {
  onSettings: () => void;
}

export function GameScreen({ log, state, onPress, onUndo, onChart, onSettings }: Props) {
  const { tiebreak } = state;
  const player = state.players.find((p) => p.id === state.currentPlayerId)!;
  return (
    <main class="game">
      {tiebreak && (
        <p class="banner" data-testid="banner">
          <strong>Tiebreak</strong>{' '}
          {tiebreak.highScorePlayerId
            ? `Beat ${points(tiebreak.highScore)}, held by ${nameOf(state, tiebreak.highScorePlayerId)}`
            : 'No high score yet'}
        </p>
      )}
      <header data-testid="header">
        <h1>{player.name}</h1>
        <strong>{points(player.score)}</strong>
        <p>{stillNeeds(state)}</p>
      </header>
      <Turn state={state} />
      <section class="players" data-testid="standings">
        <div class="heading">
          <h2>{standingsTitle(state)}</h2>
          <button type="button" onClick={onChart}>
            Chart
          </button>
          <button type="button" onClick={onSettings}>
            Settings
          </button>
        </div>
        {tiebreak ? <TiebreakPlayers state={state} /> : <Standings state={state} />}
        <LiveChart state={state} onOpen={onChart} />
      </section>
      <p class="last" data-testid="last">
        {lastAction(log)}
      </p>
      <Keypad state={state} log={log} onPress={onPress} onUndo={onUndo} />
    </main>
  );
}

function Turn({ state }: { state: GameState }) {
  const { turn, pool } = state;
  const taken = turn.stolen ?? pool;
  const note = hint(state);
  const ride = state.settings.leftoverDice === 'ride';
  return (
    <section class="turn" data-testid="turn">
      <div class="totals">
        <p>
          <strong data-testid="total">{points(turn.total)}</strong> this turn
        </p>
        <p>
          <strong data-testid="dice">{turn.diceLeft}</strong>{' '}
          {turn.diceLeft === 1 ? 'die' : 'dice'} left
        </p>
      </div>
      <p class="melds" data-testid="melds">
        {taken && (
          <span class="pool">
            {turn.stolen ? (ride ? 'Riding' : 'Stolen') : ride ? 'Can ride' : 'Can steal'} {points(taken.points)} from{' '}
            {nameOf(state, taken.playerId)}
            {!turn.stolen && `, ${dice(taken.diceLeft)}`}
          </span>
        )}
        {meldLabels(turn.melds).map((label, i) => (
          <span key={i}>{label}</span>
        ))}
      </p>
      <p class={turn.fourTwos || overshoot(state) ? 'hint alarm' : 'hint'} data-testid="hint">
        {note}
      </p>
    </section>
  );
}

function standingsTitle(state: GameState): string {
  const target = points(state.settings.target);
  switch (state.phase) {
    case 'finalRound':
      return 'Final round: one last turn each';
    case 'lastSteal':
      return state.winningUnlessStolen
        ? `Steal, or ${nameOf(state, state.winningUnlessStolen)} wins`
        : 'Final round: last chance to steal';
    case 'tiebreak':
      return 'Tied players';
    default:
      return isExact(state) ? `Exactly ${target} to win` : `Standings, ${target} to win`;
  }
}

/** Past this many players, one column would leave the chart too little room. */
const ONE_COLUMN = 5;

/** Rows for a list of `count` players, filled down the first column, then the second. */
function columns(count: number) {
  if (count <= ONE_COLUMN) return {};
  return { class: 'two', style: { gridTemplateRows: `repeat(${Math.ceil(count / 2)}, auto)` } };
}

/** The smallest height, in pixels, at which the lines can still be told apart. */
const MIN_CHART = 80;

/** The chart in whatever room the player list leaves. The list is its legend. */
function LiveChart({ state, onOpen }: { state: GameState; onOpen: () => void }) {
  const box = useRef<HTMLButtonElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = box.current!;
      setSize({ width, height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  const { tiebreak } = state;
  const lines = chartLines(state).filter(
    (line) => !tiebreak || tiebreak.players.some((p) => p.id === line.playerId),
  );
  const fits = size.height >= MIN_CHART;
  return (
    <button
      type="button"
      class="live"
      ref={box}
      aria-label="Open the score chart"
      disabled={!fits}
      onClick={onOpen}
    >
      {fits && <Plot state={state} lines={lines} compact {...size} />}
    </button>
  );
}

function Standings({ state }: { state: GameState }) {
  const { lastTurnsDue, players, currentPlayerId } = state;
  const list = useCurrentInView(currentPlayerId);
  const compact = players.length > ONE_COLUMN;
  return (
    <ul ref={list} {...columns(players.length)}>
      {players.map((p) => (
        <li key={p.id} aria-current={p.id === currentPlayerId}>
          <i style={{ background: colourOf(p) }} />
          <span class="name">{p.name}</span>
          {lastTurnsDue.includes(p.id) && <small>{compact ? 'last' : 'last turn'}</small>}
          {!p.onBoard && <small>not open</small>}
          {/* A player who isn't open always has zero, so a narrow column leaves it out. */}
          {(p.onBoard || !compact) && <strong>{points(p.score)}</strong>}
        </li>
      ))}
    </ul>
  );
}

function TiebreakPlayers({ state }: { state: GameState }) {
  const list = useCurrentInView(state.currentPlayerId);
  const tied = state.tiebreak!.players;
  return (
    <ul ref={list} {...columns(tied.length)}>
      {tied.map((p) => (
        <li key={p.id} aria-current={p.id === state.currentPlayerId} class={p.in ? '' : 'out'}>
          <i style={{ background: colourOf(state.players.find(({ id }) => id === p.id)!) }} />
          <span class="name">{nameOf(state, p.id)}</span>
          <strong>{p.in ? 'In' : 'Out'}</strong>
        </li>
      ))}
    </ul>
  );
}

/** A long list scrolls, so bring whoever is on turn into sight. */
function useCurrentInView(id: string | null) {
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    list.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [id]);
  return list;
}
