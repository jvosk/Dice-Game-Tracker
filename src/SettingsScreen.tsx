import { useState } from 'preact/hooks';
import { lastAction, settingLabels } from './describe';
import { nextPlayerId } from './log';
import {
  mississippiMarbles,
  refusal,
  sameRules,
  undoTarget,
  type EventLog,
  type Face,
  type GameState,
  type Request,
  type Settings,
} from './rules';

interface Props {
  log: EventLog;
  state: GameState;
  onPress: (request: Request) => void;
  onUndo: () => void;
  onNewGame: () => void;
  onClose: () => void;
}

/** Every change here is an event of its own, logged as soon as it is made. */
export function SettingsScreen({ log, state, onPress, onUndo, onNewGame, onClose }: Props) {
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
      <Rules state={state} onPress={onPress} />
      <section>
        <button type="button" class="wide" onClick={onNewGame}>
          New game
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

function Rules({ state, onPress }: Pick<Props, 'state' | 'onPress'>) {
  // Changes made mid-turn wait for the next turn, but show here at once.
  const settings = state.nextSettings ?? state.settings;
  const change = (changes: Partial<Settings>) => onPress({ type: 'settings', changes });

  const number = (key: NumberKey, min = 0) => (
    <NumberField
      label={settingLabels[key]}
      value={settings[key]}
      min={min}
      onCommit={(value) => change({ [key]: value })}
    />
  );
  const toggle = (key: ToggleKey) => (
    <label class="switch">
      <span>{settingLabels[key]}</span>
      <input
        type="checkbox"
        role="switch"
        checked={settings[key]}
        onChange={(event) => change({ [key]: event.currentTarget.checked })}
      />
    </label>
  );
  const standard =
    settings.target === mississippiMarbles.target && sameRules(settings, mississippiMarbles);

  return (
    <>
      <p class="note" data-testid="when">
        {state.turn.last === null
          ? 'Changes never rescore earlier turns.'
          : 'A turn is in progress, so rule changes apply from the next turn. Earlier turns are never rescored.'}
      </p>
      <section>
        <h2>Winning and opening</h2>
        {number('target', 1)}
        {number('openingScore')}
        <Choice
          label={settingLabels.tiebreak}
          value={settings.tiebreak}
          options={{ cutThroat: 'Play off', casual: 'Share the win' }}
          onChange={(tiebreak) => change({ tiebreak })}
        />
      </section>
      <section>
        <h2>Stealing</h2>
        {toggle('stealOpeningTurns')}
        {number('mercyTurns')}
      </section>
      <section>
        <h2>Four 2s</h2>
        {toggle('fourTwosWipe')}
        {settings.fourTwosWipe && toggle('reopenAfterWipe')}
      </section>
      <section>
        <h2>Points</h2>
        {number('single1')}
        {number('single5')}
        {([1, 2, 3, 4, 5, 6] as Face[]).map((face) => (
          <NumberField
            key={face}
            label={`Three ${face}s`}
            value={settings.triples[face]}
            min={0}
            onCommit={(value) => change({ triples: { ...settings.triples, [face]: value } })}
          />
        ))}
        <Choice
          label={settingLabels.ofAKind}
          value={settings.ofAKind}
          options={{ doubling: 'Double each die', linear: 'Add the triple', fixed: 'Fixed values' }}
          onChange={(ofAKind) => change({ ofAKind })}
        />
        {settings.ofAKind === 'fixed' &&
          ['Four of a kind', 'Five of a kind', 'Six of a kind'].map((label, i) => (
            <NumberField
              key={label}
              label={label}
              value={settings.fixedOfAKind[i]!}
              min={0}
              onCommit={(value) => {
                const [four, five, six] = settings.fixedOfAKind.with(i, value);
                change({ fixedOfAKind: [four!, five!, six!] });
              }}
            />
          ))}
        {number('straight')}
        {number('threePairs')}
      </section>
      <section>
        <button
          type="button"
          class="wide"
          disabled={standard}
          onClick={() => change(mississippiMarbles)}
        >
          Use standard rules
        </button>
      </section>
    </>
  );
}

type KeysOf<T> = { [K in keyof Settings]: Settings[K] extends T ? K : never }[keyof Settings];
type NumberKey = KeysOf<number>;
type ToggleKey = KeysOf<boolean>;

interface TextFieldProps {
  label: string;
  value: string;
  numeric?: boolean;
  /** Called with new text when the player finishes typing. Ignoring it puts the old value back. */
  onCommit: (text: string) => void;
}

function TextField({ label, value, numeric = false, onCommit }: TextFieldProps) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <input
      aria-label={label}
      value={typed ?? value}
      inputMode={numeric ? 'numeric' : 'text'}
      maxLength={numeric ? 7 : 20}
      autocomplete="off"
      autocapitalize="words"
      enterkeyhint="done"
      onInput={(event) => setTyped(event.currentTarget.value)}
      onChange={(event) => {
        const text = event.currentTarget.value.trim();
        if (text !== value) onCommit(text);
        setTyped(null);
      }}
      onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
    />
  );
}

interface NumberFieldProps {
  label: string;
  value: number;
  min: number;
  onCommit: (value: number) => void;
}

function NumberField({ label, value, min, onCommit }: NumberFieldProps) {
  return (
    <label class="row">
      <span>{label}</span>
      <TextField
        label={label}
        value={String(value)}
        numeric
        onCommit={(text) => {
          const next = Number(text);
          if (/^\d{1,7}$/.test(text) && next >= min && next !== value) onCommit(next);
        }}
      />
    </label>
  );
}

interface ChoiceProps<T extends string> {
  label: string;
  value: T;
  options: Record<T, string>;
  onChange: (value: T) => void;
}

function Choice<T extends string>({ label, value, options, onChange }: ChoiceProps<T>) {
  return (
    <label class="row">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.currentTarget.value as T)}>
        {(Object.keys(options) as T[]).map((option) => (
          <option key={option} value={option}>
            {options[option]}
          </option>
        ))}
      </select>
    </label>
  );
}
