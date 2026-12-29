import { useState } from 'preact/hooks';
import { lastAction } from './describe';
import { nextPlayerId } from './log';
import { RulesFields, TextField } from './RulesFields';
import {
  refusal,
  undoTarget,
  type EventLog,
  type GameState,
  type Request,
} from './rules';

interface Props {
  log: EventLog;
  state: GameState;
  onPress: (request: Request) => void;
  onUndo: () => void;
  onNewGame: () => void;
  onHistory: () => void;
  onClose: () => void;
}

/** Every change here is an event of its own, logged as soon as it is made. */
export function SettingsScreen(props: Props) {
  const { log, state, onPress, onUndo, onNewGame, onHistory, onClose } = props;
  // Undo here only reaches changes made since the screen was opened.
  const [openedAt] = useState(log.length);
  const changed = (undoTarget(log) ?? 0) > openedAt;

  return (
    <main class="settings">
      <div class="title">
        <h1>Settings</h1>
        <button type="button" onClick={onClose}>
          Back
        </button>
      </div>
      <Players log={log} state={state} onPress={onPress} />
      <p class="note" data-testid="when">
        {state.turn.last === null
          ? 'Changes never rescore earlier turns.'
          : 'A turn is in progress, so rule changes apply from the next turn. Earlier turns are never rescored.'}
      </p>
      {/* Changes made mid-turn wait for the next turn, but show here at once. */}
      <RulesFields
        settings={state.nextSettings ?? state.settings}
        onChange={(changes) => onPress({ type: 'settings', changes })}
      />
      <section>
        <button type="button" class="wide" onClick={onNewGame}>
          New game
        </button>
        <button type="button" class="wide" onClick={onHistory}>
          Match history
        </button>
      </section>
      {log.length > openedAt && (
        <footer>
          <p role="status">{lastAction(log)}</p>
          <button type="button" disabled={!changed} onClick={onUndo}>
            Undo
          </button>
        </footer>
      )}
    </main>
  );
}

function Players({ log, state, onPress }: Pick<Props, 'log' | 'state' | 'onPress'>) {
  const [added, setAdded] = useState('');
  const [problem, setProblem] = useState('');
  const { players } = state;

  /** True if the name can be used; otherwise says why not. */
  const accept = (name: string, ownId?: string) => {
    const taken = players.some(
      (p) => p.id !== ownId && p.name.toLowerCase() === name.toLowerCase(),
    );
    setProblem(taken ? `${name} is already playing` : '');
    return name !== '' && !taken;
  };
  const player = { id: nextPlayerId(log), name: added.trim() };
  const cannotJoin = refusal(state, { type: 'addPlayer', player });

  return (
    <section>
      <h2>Players</h2>
      <ul>
        {players.map(({ id, name }) => (
          <li key={id}>
            <TextField
              label={`Name of ${name}`}
              value={name}
              onCommit={(next) => {
                if (accept(next, id)) onPress({ type: 'renamePlayer', playerId: id, name: next });
              }}
            />
            <button
              type="button"
              aria-label={`Remove ${name}`}
              onClick={() => onPress({ type: 'removePlayer', playerId: id })}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
      {cannotJoin ? (
        <p class="note">{cannotJoin}.</p>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!accept(player.name)) return;
            onPress({ type: 'addPlayer', player });
            setAdded('');
          }}
        >
          <input
            aria-label="New player"
            placeholder="New player, joins last"
            value={added}
            maxLength={20}
            autocomplete="off"
            autocapitalize="words"
            enterkeyhint="done"
            onInput={(event) => setAdded(event.currentTarget.value)}
          />
          <button type="submit" disabled={!player.name}>
            Add
          </button>
        </form>
      )}
      {problem && (
        <p class="warning" role="alert">
          {problem}
        </p>
      )}
      <p class="note">
        Removing someone mid-turn discards that turn. Removing all but one makes them the winner.
      </p>
    </section>
  );
}
