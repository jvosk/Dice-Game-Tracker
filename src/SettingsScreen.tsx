import { useState } from 'preact/hooks';
import { lastAction } from './describe';
import { nextPlayerId } from './log';
import { everyone, named, personAt, type People, type Seat } from './people';
import { Names, NewPlayer } from './PlayerPicker';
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
  people: People;
  /** Finds names on the saved list, adding any new ones. */
  onSeat: (names: string[]) => Seat[];
  onPress: (request: Request) => void;
  onUndo: () => void;
  onNewGame: () => void;
  onHistory: () => void;
  onClose: () => void;
}

/** Every change here is an event of its own, logged as soon as it is made. */
export function SettingsScreen(props: Props) {
  const { log, state, people, onSeat, onPress, onUndo, onNewGame, onHistory, onClose } = props;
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
      <Players {...{ log, state, people, onSeat, onPress }} />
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

type PlayersProps = Pick<Props, 'log' | 'state' | 'people' | 'onSeat' | 'onPress'>;

function Players({ log, state, people, onSeat, onPress }: PlayersProps) {
  const [added, setAdded] = useState('');
  const [problem, setProblem] = useState('');
  const { players } = state;

  /** Seats this name, unless it is blank or belongs to another player here. */
  const seat = (name: string, ownId?: string): Seat | null => {
    if (!name.trim()) return null;
    const person = named(people, name);
    const taken = players.find(
      (p) =>
        p.id !== ownId &&
        (p.name.toLowerCase() === name.trim().toLowerCase() ||
          (person && personAt(people, p) === person)),
    );
    setProblem(taken ? `${taken.name} is already playing` : '');
    return taken ? null : onSeat([name])[0]!;
  };
  const join = (name: string) => {
    const seated = seat(name);
    if (!seated) return;
    onPress({ type: 'addPlayer', player: { id: nextPlayerId(log), ...seated } });
    setAdded('');
  };
  const player = { id: nextPlayerId(log), name: added };
  const cannotJoin = refusal(state, { type: 'addPlayer', player });
  const free = everyone(people).filter(
    (p) => !p.hidden && !players.some((other) => personAt(people, other) === p),
  );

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
                const seated = seat(next, id);
                if (seated && seated.name !== name) {
                  onPress({ type: 'renamePlayer', playerId: id, ...seated });
                }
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
        <>
          <NewPlayer
            placeholder="New player, joins last"
            value={added}
            onInput={setAdded}
            onAdd={() => join(added)}
          />
          {free.length > 0 && (
            <Names label="Saved players" people={free} onTap={({ name }) => join(name)} />
          )}
        </>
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
