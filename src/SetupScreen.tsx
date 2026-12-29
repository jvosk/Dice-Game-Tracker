import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { MAX_PLAYERS } from './rules';
import type { SetupDraft } from './storage';

interface Props {
  /** Read once, when the screen opens. */
  initial: SetupDraft;
  onChange: (draft: SetupDraft) => void;
  unreadable: boolean;
  /** The other rules differ from the standard ones, and will carry over. */
  houseRules: boolean;
  inProgress: boolean;
  onStart: (names: string[], target: number) => void;
  onCancel: (() => void) | null;
}

export function SetupScreen(props: Props) {
  const { initial, onChange, unreadable, houseRules, inProgress, onStart, onCancel } = props;
  // Each row keeps its own id, so an input follows its name when rows move.
  const [rows, setRows] = useState(() => initial.names.map((name, id) => ({ id, name })));
  const [targetText, setTargetText] = useState(initial.target);

  // Saved on every change, because a phone may discard the page without warning.
  // A plain effect would wait for the next frame, which may never come.
  const opened = useRef(false);
  useLayoutEffect(() => {
    if (opened.current) onChange({ names: rows.map((row) => row.name), target: targetText });
    opened.current = true;
  }, [rows, targetText]);

  const players = rows.map((row) => row.name.trim()).filter(Boolean);
  const targetValue = /^\d{1,7}$/.test(targetText) ? Number(targetText) : 0;
  const problem =
    players.length < 2
      ? 'Enter at least two names'
      : players.length > MAX_PLAYERS
        ? `A game has at most ${MAX_PLAYERS} players`
      : new Set(players.map((name) => name.toLowerCase())).size < players.length
        ? 'Two players have the same name'
        : targetValue === 0
          ? 'Enter a target score'
          : null;

  const rename = (id: number, name: string) =>
    setRows((all) => all.map((row) => (row.id === id ? { id, name } : row)));
  const remove = (id: number) => setRows((all) => all.filter((row) => row.id !== id));
  const add = () =>
    setRows((all) => [...all, { id: Math.max(-1, ...all.map((row) => row.id)) + 1, name: '' }]);
  const moveUp = (index: number) =>
    setRows((all) => all.with(index - 1, all[index]!).with(index, all[index - 1]!));

  return (
    <main class="setup">
      <h1>{inProgress ? 'New game' : 'Mississippi Marbles'}</h1>
      {unreadable && (
        <p class="warning" role="alert">
          The saved game couldn’t be opened. It is still stored on this phone.
        </p>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!problem) onStart(players, targetValue);
        }}
      >
        <h2>Players, in seat order</h2>
        <ol>
          {rows.map(({ id, name }, index) => (
            <li key={id}>
              <input
                aria-label={`Player ${index + 1}`}
                placeholder={`Player ${index + 1}`}
                value={name}
                maxLength={20}
                autocomplete="off"
                autocapitalize="words"
                enterkeyhint="done"
                onInput={(event) => rename(id, event.currentTarget.value)}
              />
              <button
                type="button"
                aria-label={`Move player ${index + 1} up`}
                disabled={index === 0}
                onClick={() => moveUp(index)}
              >
                ↑
              </button>
              <button
                type="button"
                aria-label={`Remove player ${index + 1}`}
                disabled={rows.length <= 2}
                onClick={() => remove(id)}
              >
                ✕
              </button>
            </li>
          ))}
        </ol>
        <button type="button" class="wide" disabled={rows.length >= MAX_PLAYERS} onClick={add}>
          Add player
        </button>

        <label>
          <h2>Points to win</h2>
          <input
            inputMode="numeric"
            autocomplete="off"
            value={targetText}
            onInput={(event) => setTargetText(event.currentTarget.value.replace(/\D/g, ''))}
          />
        </label>

        {houseRules && (
          <p>Your other rule changes carry over. Edit them under Settings in the game.</p>
        )}

        <footer>
          <p>{problem ?? (inProgress ? 'Starting ends the game in progress.' : '')}</p>
          <button type="submit" class="wide bank" disabled={problem !== null}>
            Start game
          </button>
          {onCancel && (
            <button type="button" class="wide" onClick={onCancel}>
              Back to the game
            </button>
          )}
        </footer>
      </form>
    </main>
  );
}
