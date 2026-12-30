import { pack, unpack } from './pack';
import { complete, replay, type EventLog, type GameState, type Settings } from './rules';

/**
 * Each game's event log has its own key, named by when it started, so a new
 * game never overwrites an earlier one. CURRENT holds the key of the open game.
 */
const CURRENT = 'marbles.current';
const DRAFT = 'marbles.setup';
const GAME = 'marbles.game.';
export const gameKey = (log: EventLog) => `${GAME}${log[0]!.at}`;

export type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

export type Loaded =
  | { status: 'none' }
  | { status: 'game'; log: EventLog }
  /** The saved game is left where it is, but it can't be replayed. */
  | { status: 'unreadable' };

export function loadGame(store: () => Store): Loaded {
  try {
    const key = store().getItem(CURRENT);
    const saved = key && store().getItem(key);
    if (!saved) return { status: 'none' };
    const log = unpack(saved);
    replay(log);
    return { status: 'game', log };
  } catch {
    return { status: 'unreadable' };
  }
}

export interface SavedGame {
  /** When it started, which also identifies it. */
  at: number;
  /** Null if it can't be replayed. It stays stored either way. */
  game: { log: EventLog; state: GameState } | null;
}

export const gameKeys = (all: Store): string[] =>
  Array.from({ length: all.length }, (_, i) => all.key(i)!).filter((key) => key.startsWith(GAME));

/** Every game on this phone, newest first. */
export function listGames(store: () => Store): SavedGame[] {
  try {
    const all = store();
    return gameKeys(all)
      .map((key) => ({ at: Number(key.slice(GAME.length)), game: readGame(all.getItem(key)!) }))
      .sort((a, b) => b.at - a.at);
  } catch {
    return [];
  }
}

/** One damaged game must not hide the others. */
function readGame(saved: string): SavedGame['game'] {
  try {
    const log = unpack(saved);
    return { log, state: replay(log) };
  } catch {
    return null;
  }
}

/** Removes a game for good. The history only offers this for unfinished games. */
export function deleteGame(store: () => Store, at: number): void {
  store().removeItem(`${GAME}${at}`);
}

/** Returns false if the browser refused, for example because storage is full. */
export function saveGame(store: () => Store, log: EventLog): boolean {
  try {
    store().setItem(gameKey(log), pack(log));
    store().setItem(CURRENT, gameKey(log));
    return true;
  } catch {
    return false;
  }
}

/** Replaces a saved game, leaving the open game as it is. Returns false if the browser refused. */
export function resaveGame(store: () => Store, at: number, log: EventLog): boolean {
  try {
    store().setItem(`${GAME}${at}`, pack(log));
    return true;
  } catch {
    return false;
  }
}

/** What has been chosen and typed on the setup screen. */
export interface SetupDraft {
  names: string[];
  /** A new name, typed but not added yet. */
  adding?: string;
  target: string;
  /** The other rules. Missing from drafts saved by older versions. */
  rules?: Settings;
}

/**
 * Phones discard pages in the background, so an unfinished setup is saved too.
 * There is only a draft while the setup screen is open with changes on it.
 */
export function loadDraft(store: () => Store): SetupDraft | null {
  try {
    const { names, adding, target, rules } = JSON.parse(store().getItem(DRAFT) ?? 'null');
    const valid =
      Array.isArray(names) &&
      names.every((name) => typeof name === 'string') &&
      typeof target === 'string';
    if (!valid) return null;
    return {
      // Older versions kept blank rows.
      names: names.map((name) => name.trim()).filter(Boolean),
      ...(typeof adding === 'string' && { adding }),
      target,
      ...(rules && { rules: complete(rules) }),
    };
  } catch {
    return null;
  }
}

/** Null clears the draft. Losing one is minor, so a refusal is ignored. */
export function saveDraft(store: () => Store, draft: SetupDraft | null): void {
  try {
    if (draft) store().setItem(DRAFT, JSON.stringify(draft));
    else store().removeItem(DRAFT);
  } catch {
    // Setup still works; it just won't survive a reload.
  }
}
