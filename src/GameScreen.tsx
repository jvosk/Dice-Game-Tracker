import { useEffect, useRef } from 'preact/hooks';
import { dice, hint, lastAction, meldLabels, nameOf, points, stillNeeds } from './describe';
import { Keypad } from './Keypad';
import type { EventLog, GameState, Request } from './rules';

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
            {turn.stolen ? 'Stolen' : 'Can steal'} {points(taken.points)} from{' '}
            {nameOf(state, taken.playerId)}
            {!turn.stolen && `, ${dice(taken.diceLeft)}`}
          </span>
        )}
        {meldLabels(turn.melds).map((label, i) => (
          <span key={i}>{label}</span>
        ))}
      </p>
      <p class={turn.fourTwos ? 'hint alarm' : 'hint'} data-testid="hint">
        {note}
      </p>
    </section>
  );
}

function standingsTitle({ phase, settings }: GameState): string {
  switch (phase) {
    case 'finalRound':
      return 'Final round: one last turn each';
    case 'lastSteal':
      return 'Final round: last chance to steal';
    case 'tiebreak':
      return 'Tied players';
    default:
      return `Standings, ${points(settings.target)} to win`;
  }
}

function Standings({ state }: { state: GameState }) {
  const { lastTurnsDue, players, currentPlayerId } = state;
  const list = useCurrentInView(currentPlayerId);
  return (
    <ul ref={list}>
      {players.map((p) => (
        <li key={p.id} aria-current={p.id === currentPlayerId}>
          <span class="name">{p.name}</span>
          {lastTurnsDue.includes(p.id) && <small>last turn</small>}
          {!p.onBoard && <small>not open</small>}
          <strong>{points(p.score)}</strong>
        </li>
      ))}
    </ul>
  );
}

function TiebreakPlayers({ state }: { state: GameState }) {
  const list = useCurrentInView(state.currentPlayerId);
  return (
    <ul ref={list}>
      {state.tiebreak!.players.map((p) => (
        <li key={p.id} aria-current={p.id === state.currentPlayerId} class={p.in ? '' : 'out'}>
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
