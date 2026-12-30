import { pack, unpack } from './pack';
import { replay, type EventLog } from './rules';
import { gameKey, gameKeys, type Store } from './storage';

/**
 * A backup file is JSON: { marblesBackup, games }. `marblesBackup` is the version
 * of this format, and each game is the packed text that `pack` makes.
 */
const VERSION = 1;
const LAST_DATE = 8.64e15;

export interface Backup {
  text: string;
  games: number;
  /** Games that can't be opened, so aren't in the file. */
  leftOut: number;
}

export function makeBackup(store: () => Store): Backup {
  const all = store();
  const saved = gameKeys(all).map((key) => all.getItem(key)!);
  const games = saved.filter((game) => {
    try {
      open(game);
      return true;
    } catch {
      return false;
    }
  });
  return {
    text: JSON.stringify({ marblesBackup: VERSION, games }),
    games: games.length,
    leftOut: saved.length - games.length,
  };
}

/** How many of a file's games were handled in each way. */
export interface Restored {
  added: number;
  /** Already here, but the file had more presses, which were added. */
  extended: number;
  /** Already here, with everything the file has. */
  same: number;
  /** Already here, but not the same. The one here was kept. */
  different: number;
}

/** A backup that was refused. The message is for the person. */
export class RefusedBackup extends Error {}

/**
 * Adds a backup's games to the ones here. No press saved here is ever lost, and
 * it's all or nothing: if anything is wrong, it throws and nothing has changed.
 */
export function restoreBackup(store: () => Store, text: string): Restored {
  const logs = readBackup(text);
  const count: Restored = { added: 0, extended: 0, same: 0, different: 0 };
  const undo: (() => void)[] = [];
  try {
    const all = store();
    for (const log of logs) {
      const key = gameKey(log);
      const here = all.getItem(key);
      const outcome = here === null ? 'added' : compare(here, log);
      count[outcome]++;
      if (outcome === 'same' || outcome === 'different') continue;
      undo.unshift(() => (here === null ? all.removeItem(key) : all.setItem(key, here)));
      all.setItem(key, pack(log));
    }
  } catch {
    for (const step of undo) step();
    throw new RefusedBackup('This phone couldn’t save the games. Its storage may be full.');
  }
  return count;
}

function readBackup(text: string): EventLog[] {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    // Reported below, like any other file that isn't a backup.
  }
  if (typeof file?.marblesBackup !== 'number' || !Array.isArray(file.games)) {
    throw new RefusedBackup('That file isn’t a Marbles backup, or it is damaged.');
  }
  if (file.marblesBackup > VERSION) {
    throw new RefusedBackup('That backup is from a newer version of the app. Update this one first.');
  }
  return file.games.map((game: string, i: number) => {
    try {
      return open(game);
    } catch {
      throw new RefusedBackup(
        `Game ${i + 1} of ${file.games.length} in that file can’t be opened. It is damaged, or from a newer version of the app.`,
      );
    }
  });
}

/** Throws unless the game can be replayed and shown in the history. */
function open(saved: string): EventLog {
  const log = unpack(saved);
  replay(log);
  const { at } = log[0]!;
  if (!Number.isInteger(at) || Math.abs(at) > LAST_DATE) throw new Error(`Not a time: ${at}`);
  return log;
}

/** Logs only ever grow, so two copies of one game match for the length of the shorter. */
function compare(here: string, log: EventLog): 'extended' | 'same' | 'different' {
  let mine: EventLog;
  try {
    mine = unpack(here);
  } catch {
    return 'different';
  }
  const shared = Math.min(mine.length, log.length);
  const start = (events: EventLog) => JSON.stringify(events.slice(0, shared));
  if (start(mine) !== start(log)) return 'different';
  return log.length > mine.length ? 'extended' : 'same';
}
