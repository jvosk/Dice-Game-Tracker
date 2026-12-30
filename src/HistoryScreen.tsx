import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { ChartScreen } from './ChartScreen';
import { points, summary, winnerText } from './describe';
import { colourOf } from './Plot';
import { RankedScores } from './ResultScreen';
import type { EventLog, GameState } from './rules';
import { deleteGame, listGames, type Store } from './storage';
import { turnLog, type LogEntry } from './turnLog';

interface Props {
  store: () => Store;
  /** When the game now being played started. It is left out, since it isn't a past game. */
  playing: number | null;
  onClose: () => void;
}

const dates = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' });

/** Past games. They can be looked at but not changed, and unfinished ones can be deleted. */
export function HistoryScreen({ store, playing, onClose }: Props) {
  const list = () => listGames(store).filter(({ at }) => at !== playing);
  const [games, setGames] = useState(list);
  const [openAt, setOpenAt] = useState<number | null>(null);
  const open = games.find(({ at }) => at === openAt);

  // A game opens at its top, and closing it returns to the same place in the list.
  const listScroll = useRef(0);
  useLayoutEffect(() => window.scrollTo(0, openAt === null ? listScroll.current : 0), [openAt]);

  if (open?.game) {
    const close = () => setOpenAt(null);
    const remove = () => {
      deleteGame(store, open.at);
      setGames(list);
      close();
    };
    return <Match at={open.at} {...open.game} onClose={close} onDelete={remove} />;
  }
  return (
    <main class="history">
      <div class="title">
        <h1>Match history</h1>
        <button type="button" onClick={onClose}>
          Back
        </button>
      </div>
      {games.length === 0 && <p class="note">No past games on this phone yet.</p>}
      <ul>
        {games.map(({ at, game }) => (
          <li key={at}>
            <button
              type="button"
              class="saved"
              disabled={!game}
              onClick={() => {
                listScroll.current = window.scrollY;
                setOpenAt(at);
              }}
            >
              <strong>{game ? outcome(game.state) : 'Can’t be opened'}</strong>
              <span>{game ? game.state.players.map((p) => p.name).join(', ') : 'Still stored on this phone'}</span>
              <span>{dates.format(at)}</span>
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}

const outcome = (state: GameState) => (state.phase === 'over' ? winnerText(state) : 'Not finished');

interface MatchProps {
  at: number;
  log: EventLog;
  state: GameState;
  onClose: () => void;
  onDelete: () => void;
}

function Match({ at, log, state, onClose, onDelete }: MatchProps) {
  const [entries] = useState(() => turnLog(log));
  const [chart, setChart] = useState(false);
  if (chart) return <ChartScreen state={state} onClose={() => setChart(false)} />;
  const over = state.phase === 'over';
  return (
    <main class="history">
      <div class="title">
        <h1>{outcome(state)}</h1>
        <button type="button" onClick={onClose}>
          Back
        </button>
      </div>
      <div class="note">
        <p>
          {dates.format(at)}
          {over && state.tiebreak && ', after a tiebreak'}
        </p>
        <p>
          {points(state.settings.target)} to win. {summary(state.settings)}.
        </p>
      </div>
      <section class="players" data-testid="standings">
        <h2>{over ? 'Final scores' : 'Scores so far'}</h2>
        <RankedScores state={state} />
      </section>
      <button type="button" class="wide" onClick={() => setChart(true)}>
        Score chart
      </button>
      {!over && <DeleteGame onDelete={onDelete} />}
      <section>
        <h2>Turn by turn</h2>
        {entries.length === 0 && <p class="note">No turns were played.</p>}
        <ul class="log" data-testid="log">
          {entries.map((entry, i) => (
            <Entry key={i} entry={entry} />
          ))}
        </ul>
      </section>
    </main>
  );
}

/** Asks first. The question takes the button's place, so a double tap can't answer it. */
function DeleteGame({ onDelete }: { onDelete: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" class="wide" onClick={() => setAsking(true)}>
        Delete game
      </button>
    );
  }
  return (
    <section class="confirm">
      <p role="alert">Delete this game for good? It can’t be recovered.</p>
      <div>
        <button type="button" onClick={() => setAsking(false)}>
          Keep
        </button>
        <button type="button" class="bust" onClick={onDelete}>
          Delete
        </button>
      </div>
    </section>
  );
}

function Entry({ entry }: { entry: LogEntry }) {
  switch (entry.kind) {
    case 'heading':
      return (
        <li class="note">
          <h3>{entry.text}</h3>
        </li>
      );
    case 'note':
      return <li class="note">{entry.text}</li>;
    case 'turn':
      return (
        <li>
          <i style={{ background: colourOf(entry) }} />
          <span class="name">{entry.name}</span>
          <span>{entry.result}</span>
          <strong>{entry.score}</strong>
          {entry.details.length > 0 && <small>{entry.details.join(' · ')}</small>}
        </li>
      );
  }
}
