import type { Person } from './people';

interface NamesProps {
  label: string;
  people: readonly Person[];
  /** Ids of those chosen. Leave it out where a name disappears once tapped. */
  chosen?: readonly string[];
  /** Whether more can be chosen. */
  full?: boolean;
  onTap: (person: Person) => void;
}

/** Saved names to tap. They stay put, so several can be tapped quickly. */
export function Names({ label, people, chosen, full = false, onTap }: NamesProps) {
  return (
    <div class="names" role="group" aria-label={label}>
      {people.map((person) => {
        const pressed = chosen?.includes(person.id);
        return (
          <button
            key={person.id}
            type="button"
            aria-pressed={pressed}
            disabled={full && !pressed}
            onClick={() => onTap(person)}
          >
            {person.name}
          </button>
        );
      })}
    </div>
  );
}

interface NewPlayerProps {
  placeholder: string;
  value: string;
  disabled?: boolean;
  onInput: (name: string) => void;
  onAdd: () => void;
}

export function NewPlayer({ placeholder, value, disabled = false, onInput, onAdd }: NewPlayerProps) {
  const refused = disabled || !value.trim();
  return (
    <form
      class="new"
      onSubmit={(event) => {
        event.preventDefault();
        if (!refused) onAdd();
      }}
    >
      <input
        aria-label="New player"
        placeholder={placeholder}
        value={value}
        maxLength={20}
        autocomplete="off"
        autocapitalize="words"
        enterkeyhint="done"
        onInput={(event) => onInput(event.currentTarget.value)}
      />
      <button type="submit" disabled={refused}>
        Add
      </button>
    </form>
  );
}
