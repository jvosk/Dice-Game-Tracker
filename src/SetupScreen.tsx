import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { summary } from './describe';
import { everyone, named, personAt, type People, type Person } from './people';
import { Names, NewPlayer } from './PlayerPicker';
import { PlayersScreen } from './PlayersScreen';
import { MAX_PLAYERS, type Settings } from './rules';
import { RulesFields } from './RulesFields';
import type { SetupDraft, Store } from './storage';

interface Props {
  /** Read once, when the screen opens. */
  initial: Required<SetupDraft>;
  onChange: (draft: SetupDraft) => void;
  store: () => Store;
  people: People;
  onPeople: (people: People) => void;
  onMerge: (id: string, into: Person) => boolean;
  unreadable: boolean;
  inProgress: boolean;
  onStart: (names: string[], target: number, rules: Settings) => void;
  onHistory: () => void;
  onCancel: (() => void) | null;
}

export function SetupScreen(props: Props) {
  const { initial, onChange, unreadable, inProgress, onStart, onHistory, onCancel } = props;
  const { store, people, onPeople, onMerge } = props;
  const [names, setNames] = useState(initial.names);
  const [adding, setAdding] = useState(initial.adding);
  const [targetText, setTargetText] = useState(initial.target);
  const [rules, setRules] = useState(initial.rules);
  const [editing, setEditing] = useState<'rules' | 'people' | null>(null);

  // Saved on every change, because a phone may discard the page without warning.
  // A plain effect would wait for the next frame, which may never come.
  const opened = useRef(false);
  useLayoutEffect(() => {
    if (opened.current) onChange({ names, adding, target: targetText, rules });
    opened.current = true;
  }, [names, adding, targetText, rules]);

  // Each screen opens at its top, wherever the other was scrolled to.
  useLayoutEffect(() => window.scrollTo(0, 0), [editing]);

  // A name still in the box plays too, so Add can be skipped for the last one.
  const typed = named(people, adding)?.name ?? adding.trim();
  const players = typed ? [...names, typed] : names;
  const targetValue = /^\d{1,7}$/.test(targetText) ? Number(targetText) : 0;
  const problem =
    players.length < 2
      ? 'Choose at least two players'
      : players.length > MAX_PLAYERS
        ? `A game has at most ${MAX_PLAYERS} players`
      : new Set(players.map((name) => name.toLowerCase())).size < players.length
        ? 'Two players have the same name'
        : targetValue === 0
          ? 'Enter a target score'
          : null;

  const typedTwice = names.some((name) => name.toLowerCase() === typed.toLowerCase());
  const remove = (name: string) => setNames((all) => all.filter((other) => other !== name));
  const moveUp = (index: number) =>
    setNames((all) => all.with(index - 1, all[index]!).with(index, all[index - 1]!));
  const tap = ({ name }: Person) =>
    setNames((all) => (all.includes(name) ? all.filter((other) => other !== name) : [...all, name]));

  /** Follows anyone already chosen to their new name. */
  const changePeople = (next: People) => {
    const renamed = names.map((name) => {
      const person = named(people, name);
      return (person && personAt(next, { name, person: person.id })?.name) ?? name;
    });
    setNames(renamed);
    onPeople(next);
  };
  const merge = (id: string, into: Person) => {
    const old = people.find((p) => p.id === id)!.name;
    if (!onMerge(id, into)) return false;
    setNames((all) => [...new Set(all.map((name) => (name === old ? into.name : name)))]);
    return true;
  };

  const changeRules = ({ target, ...changes }: Partial<Settings>) => {
    if (target !== undefined) setTargetText(String(target));
    setRules((all) => ({ ...all, ...changes }));
  };

  if (editing === 'people') {
    return (
      <PlayersScreen
        store={store}
        people={people}
        onChange={changePeople}
        onMerge={merge}
        onClose={() => setEditing(null)}
      />
    );
  }

  if (editing === 'rules') {
    return (
      <main class="settings">
        <div class="title">
          <h1>Game settings</h1>
          <button type="button" onClick={() => setEditing(null)}>
            Back
          </button>
        </div>
        <RulesFields
          settings={{ ...rules, target: targetValue || rules.target }}
          onChange={changeRules}
        />
        <button type="button" class="wide" onClick={() => setEditing(null)}>
          Back to players
        </button>
      </main>
    );
  }

  const offered = everyone(people).filter((p) => !p.hidden);
  return (
    <main class="setup">
      <div class="title">
        <h1>{inProgress ? 'New game' : 'Mississippi Marbles'}</h1>
        <button type="button" onClick={onHistory}>
          History
        </button>
      </div>
      {unreadable && (
        <p class="warning" role="alert">
          The saved game couldn’t be opened. It is still stored on this phone.
        </p>
      )}
      <section>
        <div class="heading">
          <h2>Who’s playing?</h2>
          {people.length > 0 && (
            <button type="button" onClick={() => setEditing('people')}>
              Edit saved players
            </button>
          )}
        </div>
        {offered.length > 0 && (
          <Names
            label="Saved players"
            people={offered}
            chosen={offered.filter((p) => names.includes(p.name)).map((p) => p.id)}
            full={names.length >= MAX_PLAYERS}
            onTap={tap}
          />
        )}
        <NewPlayer
          placeholder="New player"
          value={adding}
          disabled={typedTwice || names.length >= MAX_PLAYERS}
          onInput={setAdding}
          onAdd={() => {
            setNames((all) => [...all, typed]);
            setAdding('');
          }}
        />
      </section>

      {names.length > 0 && (
        <section>
          <h2>Seat order</h2>
          <ol>
            {names.map((name, index) => (
              <li key={name}>
                <span class="name">{name}</span>
                <button
                  type="button"
                  aria-label={`Move ${name} up`}
                  disabled={index === 0}
                  onClick={() => moveUp(index)}
                >
                  ↑
                </button>
                <button type="button" aria-label={`Remove ${name}`} onClick={() => remove(name)}>
                  ✕
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}

      <label>
        <h2>Points to win</h2>
        <input
          inputMode="numeric"
          autocomplete="off"
          value={targetText}
          onInput={(event) => setTargetText(event.currentTarget.value.replace(/\D/g, ''))}
        />
      </label>

      <section>
        <h2>Rules</h2>
        <p data-testid="rules">{summary(rules)}</p>
        <button type="button" class="wide" onClick={() => setEditing('rules')}>
          Game settings
        </button>
      </section>

      <footer>
        <p>{problem ?? (inProgress ? 'Starting ends the game in progress.' : '')}</p>
        <button
          type="button"
          class="wide bank"
          disabled={problem !== null}
          onClick={() => onStart(players, targetValue, rules)}
        >
          Start game
        </button>
        {onCancel && (
          <button type="button" class="wide" onClick={onCancel}>
            Back to the game
          </button>
        )}
      </footer>
    </main>
  );
}
