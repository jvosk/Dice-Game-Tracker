import {
  mississippiMarbles,
  refusal,
  replay,
  undoTarget,
  type EventBody,
  type EventLog,
  type GameEvent,
  type Request,
} from './rules';

const event = (log: EventLog, at: number, body: EventBody): GameEvent => ({
  id: log.length + 1,
  at,
  ...body,
});

export function startLog(names: readonly string[], target: number, at: number): EventLog {
  const players = names.map((name, i) => ({ id: `p${i + 1}`, name }));
  const settings = { ...mississippiMarbles, target };
  return [event([], at, { type: 'start', players, settings })];
}

/** The log with this press added, or the same log if the press is refused. */
export function addRequest(log: EventLog, at: number, request: Request): EventLog {
  return refusal(replay(log), request) ? log : [...log, event(log, at, request)];
}

/** The log with its latest applied event undone, or the same log if there is none. */
export function addUndo(log: EventLog, at: number): EventLog {
  const undoes = undoTarget(log);
  return undoes === null ? log : [...log, event(log, at, { type: 'undo', undoes })];
}
