import { replay, type EventLog } from './rules';

/**
 * Each game's event log has its own key, named by when it started, so a new
 * game never overwrites an earlier one. CURRENT holds the key of the open game.
 */
const CURRENT = 'marbles.current';
const gameKey = (log: EventLog) => `marbles.game.${log[0]!.at}`;

export type Store = Pick<Storage, 'getItem' | 'setItem'>;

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
