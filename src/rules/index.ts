import type { Action, EventLog, GameState } from './types';

export * from './types';
export { mississippiMarbles } from './settings';

/** Replays the whole event log into the current game state. */
export function replay(log: EventLog): GameState {
  throw new Error('replay is not written yet');
}

/** Why the app must refuse this press, or null if it is accepted. */
export function refusal(state: GameState, action: Action): string | null {
  throw new Error('refusal is not written yet');
}
