import { useState } from 'preact/hooks';
import { choiceLabels, settingLabels } from './describe';
import { exactWelfare, mississippiMarbles, sameRules, type Face, type Settings, type Special } from './rules';

interface Props {
  settings: Settings;
  onChange: (changes: Partial<Settings>) => void;
}

/** Every rule that can be edited, for the setup screen and for a game in progress. */
export function RulesFields({ settings, onChange: change }: Props) {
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
  const special = (kind: Special) => (
    <div class="row special" role="group" aria-label={settingLabels[kind]}>
      <span>{settingLabels[kind]}</span>
      <NumberInput
        label={`${settingLabels[kind]} points`}
        value={settings[kind]}
        min={0}
        disabled={!settings[`${kind}On`]}
        onCommit={(value) => change({ [kind]: value })}
      />
      <span class="switch">
        <input
          type="checkbox"
          role="switch"
          aria-label={`Score ${settingLabels[kind].toLowerCase()}`}
          checked={settings[`${kind}On`]}
          onChange={(event) => change({ [`${kind}On`]: event.currentTarget.checked })}
        />
      </span>
    </div>
  );
  const choice = <K extends keyof typeof choiceLabels>(key: K) => (
    <Choice<string>
      label={settingLabels[key]}
      value={settings[key]}
      options={choiceLabels[key]}
      onChange={(value) => change({ [key]: value })}
    />
  );
  const standard =
    settings.target === mississippiMarbles.target && sameRules(settings, mississippiMarbles);
  const exact = (Object.keys(exactWelfare) as (keyof typeof exactWelfare)[]).every(
    (key) => settings[key] === exactWelfare[key],
  );

  return (
    <>
      <section>
        <h2>Presets</h2>
        <button
          type="button"
          class="wide"
          disabled={standard}
          onClick={() => change(mississippiMarbles)}
        >
          Use standard rules
        </button>
        <button type="button" class="wide" disabled={exact} onClick={() => change(exactWelfare)}>
          Use Exact target + Welfare
        </button>
        <p class="note">Exact target + Welfare keeps your dice points and four 2s rule.</p>
      </section>
      <section>
        <h2>Winning and opening</h2>
        {number('target', 1)}
        {number('openingScore')}
        {choice('targetMode')}
        {settings.targetMode === 'threshold' && toggle('finalRound')}
        <p class="note">{targetNote(settings)}</p>
        {/* Without a final round, the first to reach a threshold can't be tied. */}
        {(settings.targetMode === 'exact' || settings.finalRound) && (
          <>
            {choice('tiebreak')}
            <p class="note">{tieNotes[settings.targetMode][settings.tiebreak]}</p>
          </>
        )}
      </section>
      <section>
        <h2>Leftover dice</h2>
        {choice('leftoverDice')}
        <p class="note">{leftoverNotes[settings.leftoverDice]}</p>
        {settings.leftoverDice === 'ride' && toggle('rideOpeningTurns')}
        {settings.leftoverDice === 'steal' && toggle('stealOpeningTurns')}
        {settings.leftoverDice === 'steal' && number('mercyTurns')}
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
      </section>
      <section>
        <h2>Special combinations</h2>
        {special('threePairs')}
        {special('twoTriples')}
        {special('fourAndPair')}
        {special('fullHouse')}
        <p class="note">
          With two or more on, they share a Special button.
          {settings.fourTwosWipe && ' If one includes four 2s, whether that wipes is up to you.'}
        </p>
      </section>
    </>
  );
}

function targetNote({ targetMode, finalRound, leftoverDice }: Settings): string {
  if (targetMode === 'exact') {
    return 'The first to bank exactly the target wins at once. Points from a bank that goes over go to the lowest player, unless that takes them over too.';
  }
  if (finalRound) {
    return 'Once someone reaches the target, everyone else gets one last turn. The highest score wins.';
  }
  return leftoverDice === 'steal'
    ? 'The first to bank the target or more wins, unless the next player steals that bank.'
    : 'The first to bank the target or more wins at once.';
}

const tieNotes = {
  threshold: {
    cutThroat: 'A tie for highest is played off.',
    casual: 'A tie for highest shares the win.',
  },
  exact: {
    cutThroat: 'If players tie for lowest, whoever went over picks who gets the points.',
    casual: 'If players tie for lowest, they split the points, rounded down to the nearest 50.',
  },
};

const leftoverNotes = {
  none: 'Every turn starts with six dice.',
  ride: 'The next player can add to the points and throw the dice left. Both players keep their points.',
  steal: 'The next player can take the points and throw the dice left.',
};

type KeysOf<T> = { [K in keyof Settings]: Settings[K] extends T ? K : never }[keyof Settings];
type NumberKey = KeysOf<number>;
type ToggleKey = KeysOf<boolean>;

interface TextFieldProps {
  label: string;
  value: string;
  numeric?: boolean;
  disabled?: boolean;
  /** Called with new text when the player finishes typing. Ignoring it puts the old value back. */
  onCommit: (text: string) => void;
}

export function TextField({ label, value, numeric = false, disabled = false, onCommit }: TextFieldProps) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <input
      aria-label={label}
      value={typed ?? value}
      disabled={disabled}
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
  disabled?: boolean;
  onCommit: (value: number) => void;
}

function NumberField(props: NumberFieldProps) {
  return (
    <label class="row">
      <span>{props.label}</span>
      <NumberInput {...props} />
    </label>
  );
}

function NumberInput({ label, value, min, disabled, onCommit }: NumberFieldProps) {
  return (
    <TextField
      label={label}
      value={String(value)}
      numeric
      disabled={disabled}
      onCommit={(text) => {
        const next = Number(text);
        if (/^\d{1,7}$/.test(text) && next >= min && next !== value) onCommit(next);
      }}
    />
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
