import { complete, replay, type EventLog, type Settings } from './rules';

/**
 * Each game's event log has its own key, named by when it started, so a new
 * game never overwrites an earlier one. CURRENT holds the key of the open game.
 */
const CURRENT = 'marbles.current';
const DRAFT = 'marbles.setup';
const gameKey = (log: EventLog) => `marbles.game.${log[0]!.at}`;

export type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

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
    const log = JSON.parse(saved) as EventLog;
    replay(log);
    return { status: 'game', log };
  } catch {
    return { status: 'unreadable' };
  }
}

/** Returns false if the browser refused, for example because storage is full. */
export function saveGame(store: () => Store, log: EventLog): boolean {
  try {
    store().setItem(gameKey(log), JSON.stringify(log));
    store().setItem(CURRENT, gameKey(log));
    return true;
  } catch {
    return false;
  }
}

/** What has been typed on the setup screen, including blank rows. */
export interface SetupDraft {
  names: string[];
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
    const { names, target, rules } = JSON.parse(store().getItem(DRAFT) ?? 'null');
    const valid =
      Array.isArray(names) &&
      names.length >= 2 &&
      names.every((name) => typeof name === 'string') &&
      typeof target === 'string';
    if (!valid) return null;
    return rules ? { names, target, rules: complete(rules) } : { names, target };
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
