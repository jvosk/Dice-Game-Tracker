import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { BackupButtons } from './BackupButtons';
import { ChartScreen } from './ChartScreen';
import { points, summary, winnerText } from './describe';
import type { People } from './people';
import { colourOf } from './Plot';
import { RankedScores } from './ResultScreen';
import type { EventLog, GameState } from './rules';
import { StatsScreen } from './StatsScreen';
import { deleteGame, listGames, type SavedGame, type Store } from './storage';
import { turnLog, type LogEntry } from './turnLog';

interface Props {
  store: () => Store;
  /** When the game now being played started. It is left out, since it isn't a past game. */
  playing: number | null;
  people: People;
  /** Called after an import, which may have added to the game now being played. */
  onImport: () => void;
  onClose: () => void;
}

const dates = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' });

/** Past games. They can be looked at but not changed, and unfinished ones can be deleted. */
export function HistoryScreen({ store, playing, people, onImport, onClose }: Props) {
  const [all, setAll] = useState(() => listGames(store));
  const games = all.filter(({ at }) => at !== playing);
  const [openAt, setOpenAt] = useState<number | null>(null);
  const [stats, setStats] = useState(false);
  const open = games.find(({ at }) => at === openAt);

  // A game or the stats open at the top, and closing them returns to the same place in the list.
  const listScroll = useRef(0);
  const listed = openAt === null && !stats;
  useLayoutEffect(() => window.scrollTo(0, listed ? listScroll.current : 0), [listed]);

  if (open?.game) return <Match at={open.at} {...open.game} onClose={() => setOpenAt(null)} />;
  if (stats) return <StatsScreen saved={games} people={people} onClose={() => setStats(false)} />;
  const remove = (at: number) => {
    deleteGame(store, at);
    setAll(listGames(store));
  };
  const unfinished = (game: SavedGame['game']) => !!game && game.state.phase !== 'over';
  return (
    <main class="history">
      <div class="title">
        <h1>Match history</h1>
        <button type="button" onClick={onClose}>
          Back
        </button>
      </div>
      {games.length > 0 && (
        <button
          type="button"
          class="wide"
          onClick={() => {
            listScroll.current = window.scrollY;
            setStats(true);
          }}
        >
          Stats
        </button>
      )}
      <BackupButtons
        store={store}
        onImport={() => {
          setAll(listGames(store));
          onImport();
        }}
      />
      {games.length === 0 && <p class="note">No past games on this phone yet.</p>}
      {games.some(({ game }) => unfinished(game)) && (
        <p class="note">Swipe an unfinished game left to delete it for good.</p>
      )}
      <ul>
        {games.map(({ at, game }) => (
          <li key={at} class={unfinished(game) ? 'swipe' : ''}>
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
            {unfinished(game) && (
              <button type="button" class="bust" onClick={() => remove(at)}>
                Delete
              </button>
            )}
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
}

function Match({ at, log, state, onClose }: MatchProps) {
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
