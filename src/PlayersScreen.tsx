import { useLayoutEffect, useState } from 'preact/hooks';
import { change, everyone, merge, otherNames, personAt, separate, type People } from './people';
import { Names } from './PlayerPicker';
import { TextField } from './RulesFields';
import { listGames, type Store } from './storage';

interface Props {
  store: () => Store;
  people: People;
  onChange: (people: People) => void;
  onClose: () => void;
}

/** The saved players: their names, and which names are the same person. */
export function PlayersScreen({ store, people, onChange, onClose }: Props) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [problem, setProblem] = useState('');
  const [tables] = useState(() => listGames(store).map(({ game }) => game?.state.players ?? []));
  useLayoutEffect(() => window.scrollTo(0, 0), [openId]);

  const show = (id: string | null) => {
    setProblem('');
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
        <p class="note">Tap a name to change it, or to match it with another spelling.</p>
        <ul>
          {all.map(({ id, name, hidden }) => {
            const others = otherNames(people, id).map((p) => p.name);
            return (
              <li key={id}>
                <button type="button" class="saved" onClick={() => show(id)}>
                  <strong>{name}</strong>
                  {others.length > 0 && <span>Also {others.join(', ')}</span>}
                  {hidden && <span>Not offered for new games</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </main>
    );
  }

  const { id, name, hidden = false } = person;
  const others = otherNames(people, id);
  // Two people in one game can't be the same person.
  const opponents = new Set(
    tables
      .map((players) => players.map((player) => personAt(people, player)?.id))
      .filter((ids) => ids.includes(id))
      .flat(),
  );
  const matches = all.filter((p) => p.id !== id && !opponents.has(p.id));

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
      {others.length > 0 && (
        <section>
          <h2>Also counted as {name}</h2>
          <ul>
            {others.map((other) => (
              <li key={other.id} class="row">
                <span>{other.name}</span>
                <button
                  type="button"
                  aria-label={`Separate ${other.name}`}
                  onClick={() => onChange(separate(people, other.id))}
                >
                  Separate
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {matches.length > 0 && (
        <section>
          <h2>Same person as {name}?</h2>
          <p class="note">
            Tap another name to count both as {name}. Anyone who has played against {name} is left
            out.
          </p>
          <Names
            label={`Same person as ${name}`}
            people={matches}
            onTap={(other) => onChange(merge(people, other.id, id))}
          />
        </section>
      )}
    </main>
  );
}
