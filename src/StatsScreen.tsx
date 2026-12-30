import { useEffect, useLayoutEffect, useState } from 'preact/hooks';
import { points } from './describe';
import type { People } from './people';
import {
  averageBank,
  bustRate,
  givenPerGame,
  lostPerGame,
  playerStats,
  receivedPerGame,
  stolenPerGame,
  total,
  winRate,
} from './stats';
import type { SkillProgress, SkillRequest } from './skillWorker';
import type { PlayedGame, PlayerStats, Tally } from './stats';
import type { SavedGame } from './storage';
import { Trend } from './Trend';

interface Props {
  saved: readonly SavedGame[];
  people: People;
  onClose: () => void;
}

const dash = (show: (n: number) => string) => (n: number | null) => (n === null ? '–' : show(n));
const percent = dash((n) => `${Math.round(n * 100)}%`);
const average = dash((n) => points(Math.round(n)));
const count = (n: number, one: string) => `${points(n)} ${n === 1 ? one : `${one}s`}`;

/** Everyone's figures from the finished games. Tapping a player shows more. */
export function StatsScreen({ saved, people, onClose }: Props) {
  const [stats] = useState(() => playerStats(saved, people));
  const [openId, setOpenId] = useState<string | null>(null);
  useLayoutEffect(() => window.scrollTo(0, 0), [openId]);
  const open = stats.players.find((p) => p.id === openId);
  if (open) return <Player {...open} onClose={() => setOpenId(null)} />;

  const minutes = Math.round(stats.length / 60_000);
  return (
    <main class="history">
      <div class="title">
        <h1>Stats</h1>
        <button type="button" onClick={onClose}>
          Back
        </button>
      </div>
      {stats.games === 0 ? (
        <p class="note">Stats appear once a game is finished.</p>
      ) : (
        <>
          <table class="stats">
            <thead>
              <tr>
                <th scope="col">Player</th>
                <th scope="col">Games</th>
                <th scope="col">Win rate</th>
                <th scope="col">Average bank</th>
                <th scope="col">Bust rate</th>
              </tr>
            </thead>
            <tbody>
              {stats.players.map(({ id, name, games }) => {
                const sum = total(games);
                return (
                  <tr key={id}>
                    <th scope="row">
                      <button type="button" onClick={() => setOpenId(id)}>
                        {name}
                      </button>
                    </th>
                    <td>{points(sum.games)}</td>
                    <td>{percent(winRate(sum))}</td>
                    <td>{average(averageBank(sum))}</td>
                    <td>{percent(bustRate(sum))}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p class="note">
            {count(stats.games, 'finished game')}
            {minutes > 0 && `, ${duration(minutes)}${stats.games > 1 ? ' on average' : ''}`}. Tap a
            player for more.
          </p>
        </>
      )}
    </main>
  );
}

function duration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  return [hours && `${hours} h`, minutes % 60 && `${minutes % 60} min`].filter(Boolean).join(' ');
}

const dates = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' });

const TRENDS = [
  { label: 'Win rate', figure: winRate, show: percent, top: 1 },
  { label: 'Average bank', figure: averageBank, show: average },
  { label: 'Bust rate', figure: bustRate, show: percent, top: 1 },
];

const SWAPS = [
  { label: 'Points stolen', figure: stolenPerGame },
  { label: 'Lost to steals', figure: lostPerGame },
  { label: 'Gifts given', figure: givenPerGame },
  { label: 'Gifts received', figure: receivedPerGame },
];

function Player({ name, games, onClose }: PlayerStats & { onClose: () => void }) {
  // The game picked on the charts, or null for all of them.
  const [picked, setPicked] = useState<number | null>(null);
  const sum = total(games);
  const game = picked === null ? null : games[picked]!;
  const several = games.length > 1;
  const step = (by: number) => {
    const next = (picked ?? games.length) + by;
    setPicked(next >= games.length ? null : Math.max(0, next));
  };
  return (
    <main class="history">
      <div class="title">
        <h1>{name}</h1>
        <button type="button" onClick={onClose}>
          Back
        </button>
      </div>
      <section class="trends">
        <div class="heading">
          {several && (
            <button type="button" aria-label="Earlier game" disabled={picked === 0} onClick={() => step(-1)}>
              ‹
            </button>
          )}
          <h2 data-testid="picked">
            {game
              ? `${dates.format(game.at)}, ${game.wins ? 'won' : 'lost'}`
              : `${count(games.length, 'game')}, ${points(sum.wins)} won`}
          </h2>
          {several && (
            <button type="button" aria-label="Later game" disabled={picked === null} onClick={() => step(1)}>
              ›
            </button>
          )}
        </div>
        {TRENDS.map(({ label, figure, show, top }) => (
          <figure key={label} aria-label={label}>
            <figcaption>
              <span>{label}</span>
              <strong>{show(figure(game ?? sum))}</strong>
            </figcaption>
            {several && (
              <Trend games={games} figure={figure} show={show} top={top} picked={picked} onPick={setPicked} />
            )}
          </figure>
        ))}
        {several && (
          <p class="note">Each dot is a game. The line is the average of the latest 10.</p>
        )}
      </section>
      <Swaps sum={sum} game={game} />
      <Luck sum={sum} />
      <Skill games={games} />
    </main>
  );
}

/** Points that changed hands. A figure is left out if no game's settings allowed it. */
function Swaps({ sum, game }: { sum: Tally; game: Tally | null }) {
  const shown = SWAPS.filter(({ figure }) => figure(sum) !== null);
  if (!shown.length) return null;
  return (
    <section class="swaps" aria-label="Steals and gifts">
      <h2>{shown.length === SWAPS.length ? 'Steals and gifts' : stolenPerGame(sum) === null ? 'Gifts' : 'Steals'}</h2>
      <dl>
        {shown.map(({ label, figure }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{average(figure(game ?? sum))}</dd>
          </div>
        ))}
      </dl>
      {!game && <p class="note">Average points a game, from the games that allowed it.</p>}
    </section>
  );
}

const NEEDS_NEXT = 'This needs games where Next was pressed between throws.';

function Luck({ sum }: { sum: Tally }) {
  const { throws, thrownBusts, expectedBusts, variance } = sum;
  const fewer = expectedBusts - thrownBusts;
  // Two in three players with ordinary luck land within one standard deviation.
  const verdict = Math.abs(fewer) <= Math.sqrt(variance) ? 'About even' : fewer > 0 ? 'Lucky' : 'Unlucky';
  return (
    <section class="verdict" aria-label="Luck">
      <h2>Luck</h2>
      {throws > 0 && <strong>{verdict}</strong>}
      <p class="note">
        {throws > 0
          ? `Bust on ${points(thrownBusts)} of ${count(throws, 'throw')}. With average luck it would be about ${points(Math.round(expectedBusts))}.`
          : NEEDS_NEXT}
      </p>
    </section>
  );
}

function Skill({ games }: { games: readonly PlayedGame[] }) {
  const [rated, setRated] = useState<SkillProgress | null>(null);
  useEffect(() => {
    const worker = new Worker(new URL('./skillWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<SkillProgress>) => setRated(data);
    worker.postMessage(games.map(({ log, seats }): SkillRequest => ({ log, seats })));
    return () => worker.terminate();
  }, [games]);

  const { choices, good, games: done } = rated ?? { choices: 0, good: 0, games: 0 };
  const text =
    done < games.length
      ? `Working it out: ${done} of ${count(games.length, 'game')}.`
      : choices
        ? `Made the choice more likely to win ${points(good)} of the ${count(choices, 'time')} it mattered: to bank or throw again, and to steal or start fresh. This is an estimate, under each game’s own rules.`
        : NEEDS_NEXT;
  return (
    <section class="verdict" aria-label="Skill">
      <h2>Skill</h2>
      {done === games.length && choices > 0 && <strong>{percent(good / choices)}</strong>}
      <p class="note">{text}</p>
    </section>
  );
}
