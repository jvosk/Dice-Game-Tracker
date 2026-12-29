import { lastAction, points, winnerText } from './describe';
import type { ScreenProps } from './GameScreen';
import { colourOf } from './Plot';
import type { GameState } from './rules';

interface Props extends ScreenProps {
  onNewGame: () => void;
  onHistory: () => void;
}

export function ResultScreen({ log, state, onUndo, onChart, onNewGame, onHistory }: Props) {
  return (
    <main class="game result">
      <header>
        <h1 data-testid="winner">{winnerText(state)}</h1>
        {state.tiebreak && <p>After a tiebreak</p>}
      </header>
      <section class="players" data-testid="standings">
        <h2>Final scores</h2>
        <RankedScores state={state} />
      </section>
      <p class="last" data-testid="last">
        {lastAction(log)}
      </p>
      <button type="button" class="wide" onClick={onChart}>
        Score chart
      </button>
      <button type="button" class="wide" onClick={onHistory}>
        Match history
      </button>
      <button type="button" class="wide" onClick={onUndo}>
        Undo
      </button>
      <button type="button" class="wide bank" onClick={onNewGame}>
        New game
      </button>
    </main>
  );
}

/** Highest first, with any winner marked. */
export function RankedScores({ state }: { state: GameState }) {
  const ranked = [...state.players].sort((a, b) => b.score - a.score);
  return (
    <ul>
      {ranked.map((p) => (
        <li key={p.id} aria-current={state.winnerIds.includes(p.id)}>
          <i style={{ background: colourOf(p) }} />
          <span class="name">{p.name}</span>
          <strong>{points(p.score)}</strong>
        </li>
      ))}
    </ul>
  );
}
