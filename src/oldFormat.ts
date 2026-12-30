import { pack, unpack } from './pack';
import { replay } from './rules';
import { gameKeys, type Store } from './storage';

/**
 * Games were once saved as the plain JSON of their event log. This repacks them,
 * once. A game that can't be opened, or wouldn't unpack exactly as it was, is left alone.
 *
 * Temporary: once every phone has run it, delete this file, its tests and its call in main.tsx.
 */
export function convertOldGames(store: () => Store): void {
  try {
    const all = store();
    for (const key of gameKeys(all)) convert(all, key);
  } catch {
    // Storage is blocked, so there is nothing to convert.
  }
}

function convert(all: Store, key: string): void {
  const saved = all.getItem(key)!;
  if (!saved.startsWith('[')) return;
  try {
    const packed = pack(JSON.parse(saved));
    const log = unpack(packed);
    replay(log);
    if (JSON.stringify(log) === saved) all.setItem(key, packed);
  } catch {
    // Left as it was.
  }
}
