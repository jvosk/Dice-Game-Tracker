import { lastAction, nameOf, points } from './describe';
import type { ScreenProps } from './GameScreen';

interface Props extends ScreenProps {
  onNewGame: () => void;
}

export function ResultScreen({ log, state, onUndo, onChart, onNewGame }: Props) {
  const winners = state.winnerIds.map((id) => nameOf(state, id));
  const ranked = [...state.players].sort((a, b) => b.score - a.score);
  return (
    <main class="game result">
      <header>
        <h1 data-testid="winner">
          {winners.length === 1
            ? `${winners[0]} wins`
            : `${new Intl.ListFormat('en').format(winners)} share the win`}
        </h1>
        {state.tiebreak && <p>After a tiebreak</p>}
      </header>
      <section class="players" data-testid="standings">
        <h2>Final scores</h2>
        <ul>
          {ranked.map((p) => (
            <li key={p.id} aria-current={state.winnerIds.includes(p.id)}>
              <span class="name">{p.name}</span>
              <strong>{points(p.score)}</strong>
            </li>
          ))}
        </ul>
      </section>
      <p class="last" data-testid="last">
        {lastAction(log)}
      </p>
      <button type="button" class="wide" onClick={onChart}>
        Score chart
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
