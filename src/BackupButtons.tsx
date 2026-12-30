import { useRef, useState } from 'preact/hooks';
import { makeBackup, RefusedBackup, restoreBackup, type Restored } from './backup';
import type { Store } from './storage';

interface Props {
  store: () => Store;
  /** Called after an import, when the saved games may have changed. */
  onImport: () => void;
}

/** Saves every game to a file, and adds the games from one. */
export function BackupButtons({ store, onImport }: Props) {
  const [message, setMessage] = useState<{ text: string; failed?: boolean } | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  const exportGames = () => {
    try {
      const { text, games, leftOut } = makeBackup(store);
      if (games > 0) download(text);
      const missing = leftOut > 0 ? ` ${count(leftOut)} can’t be opened, so left out.` : '';
      setMessage({
        text:
          games > 0
            ? `${count(games)} exported to this phone’s downloads.${missing} Keep a copy somewhere else too.`
            : `There are no games to export.${missing}`,
      });
    } catch {
      setMessage({ text: 'The games couldn’t be exported.', failed: true });
    }
  };

  const importGames = async (file: File) => {
    try {
      const restored = restoreBackup(store, await file.text());
      onImport();
      setMessage({ text: describe(restored) });
    } catch (error) {
      const reason = error instanceof RefusedBackup ? error.message : 'That file couldn’t be read.';
      setMessage({ text: `${reason} Nothing was changed.`, failed: true });
    }
  };

  return (
    <section class="backup">
      <button type="button" onClick={exportGames}>
        Export games
      </button>
      <button type="button" onClick={() => picker.current!.click()}>
        Import games
      </button>
      {/* It takes any file, because Android greys out a backup whose type it has forgotten. */}
      <input
        ref={picker}
        type="file"
        hidden
        aria-label="Backup file"
        onChange={(event) => {
          const input = event.currentTarget;
          const file = input.files?.[0];
          if (file) void importGames(file);
          // Otherwise picking the same file again would do nothing.
          input.value = '';
        }}
      />
      {message && (
        <p class={message.failed ? 'warning' : 'note'} role={message.failed ? 'alert' : 'status'}>
          {message.text}
        </p>
      )}
    </section>
  );
}

const count = (games: number) => (games === 1 ? '1 game' : `${games} games`);

function describe({ added, extended, same, different }: Restored): string {
  const parts = [
    added && `${count(added)} added.`,
    extended && `${count(extended)} brought up to date.`,
    same && `${count(same)} already here.`,
    different && `${count(different)} didn’t match the copy on this phone, which was kept.`,
  ];
  return parts.filter(Boolean).join(' ') || 'There are no games in that file.';
}

function download(text: string): void {
  const now = new Date();
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  link.download = `marbles-${day}.json`;
  link.click();
  // The browser may still be reading it when click() returns.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
