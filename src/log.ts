import {
  RULES_VERSION,
  mississippiMarbles,
  refusal,
  replay,
  undoTarget,
  type EventBody,
  type EventLog,
  type GameEvent,
  type NewPlayer,
  type Request,
  type Settings,
} from './rules';

const event = (log: EventLog, at: number, body: EventBody): GameEvent => ({
  id: log.length + 1,
  at,
  ...body,
});

export function startLog(
  seats: readonly Omit<NewPlayer, 'id'>[],
  target: number,
  at: number,
  rules: Settings = mississippiMarbles,
): EventLog {
  const players = seats.map((seat, i) => ({ id: `p${i + 1}`, ...seat }));
  const settings = { ...rules, target };
  return [event([], at, { type: 'start', rulesVersion: RULES_VERSION, players, settings })];
}

/** The next free player id. Ids are never reused, even after an undo or a removal. */
export function nextPlayerId(log: EventLog): string {
  const joined = log.flatMap((e) =>
    e.type === 'start' ? e.players : e.type === 'addPlayer' ? [e.player] : [],
  );
  return `p${joined.length + 1}`;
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
