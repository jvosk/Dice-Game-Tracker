import { useLayoutEffect, useMemo, useState } from 'preact/hooks';
import { change, everyone, hasPlayed, opponents, type People, type Person } from './people';
import { Names } from './PlayerPicker';
import { TextField } from './RulesFields';
import { listGames, type Store } from './storage';

interface Props {
  store: () => Store;
  people: People;
  onChange: (people: People) => void;
  /** Returns false if it couldn't be saved. */
  onMerge: (id: string, into: Person) => boolean;
  onClose: () => void;
}

/** The saved players: their names, and merging two that are one person. */
export function PlayersScreen({ store, people, onChange, onMerge, onClose }: Props) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [problem, setProblem] = useState('');
  const [merging, setMerging] = useState<Person | null>(null);
  // Read again after a merge, which changes them, or a deletion.
  const logs = useMemo(
    () => listGames(store).flatMap(({ game }) => (game ? [game.log] : [])),
    [people.length],
  );
  useLayoutEffect(() => window.scrollTo(0, 0), [openId]);

  const show = (id: string | null) => {
    setProblem('');
    setMerging(null);
    setOpenId(id);
  };
  const all = everyone(people);
  const person = all.find((p) => p.id === openId);

  if (!person) {
    return (
      <main class="history">
        <div class="title">
          <h1>Saved players</h1>
          <button type="button" onClick={onClose}>
            Back
          </button>
        </div>
        <p class="note">Tap a name to change it, merge it with another name, or delete it if it was never used.</p>
        <ul>
          {all.map(({ id, name, hidden }) => (
            <li key={id}>
              <button type="button" class="saved" onClick={() => show(id)}>
                <strong>{name}</strong>
                {hidden && <span>Not offered for new games</span>}
              </button>
            </li>
          ))}
        </ul>
      </main>
    );
  }

  const { id, name, hidden = false } = person;
  // Two people in one game can't be the same person.
  const met = opponents(logs, id);
  const matches = all.filter((p) => p.id !== id && !met.has(p.id));

  return (
    <main class="settings">
      <div class="title">
        <h1>{name}</h1>
        <button type="button" onClick={() => show(null)}>
          Back
        </button>
      </div>
      <section>
        <h2>Name</h2>
        <TextField
          key={id}
          label="Name"
          value={name}
          onCommit={(next) => {
            const taken = people.find((p) => p.id !== id && p.name.toLowerCase() === next.toLowerCase());
            setProblem(taken ? `${taken.name} is already saved` : '');
            if (next && !taken) onChange(change(people, id, { name: next }));
          }}
        />
        {problem && (
          <p class="warning" role="alert">
            {problem}
          </p>
        )}
        <p class="note">Past games keep the name that was used at the time.</p>
        <label class="switch">
          <span>Offer for new games</span>
          <input
            type="checkbox"
            role="switch"
            checked={!hidden}
            onChange={() => onChange(change(people, id, { hidden: !hidden }))}
          />
        </label>
      </section>
      {!hasPlayed(logs, id) && (
        <section>
          <p class="note">{name} isn’t in any saved game.</p>
          <button
            type="button"
            class="wide bust"
            onClick={() => {
              onChange(people.filter((p) => p.id !== id));
              show(null);
            }}
          >
            Delete {name}
          </button>
        </section>
      )}
      {merging ? (
        <section>
          <h2>
            Merge {merging.name} into {name}?
          </h2>
          <p>
            Every saved game will say {name} instead of {merging.name}. This can’t be undone.
          </p>
          <button
            type="button"
            class="wide bust"
            onClick={() => {
              const saved = onMerge(merging.id, person);
              setProblem(saved ? '' : 'This phone couldn’t save the merge. Try again.');
              setMerging(null);
            }}
          >
            Merge
          </button>
          <button type="button" class="wide" onClick={() => setMerging(null)}>
            Cancel
          </button>
        </section>
      ) : (
        matches.length > 0 && (
          <section>
            <h2>Same person as {name}?</h2>
            <p class="note">
              Tap a name to merge it into {name}. Anyone who has played against {name} is left out.
            </p>
            <Names label={`Same person as ${name}`} people={matches} onTap={setMerging} />
          </section>
        )
      )}
    </main>
  );
}
