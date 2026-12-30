import { describe, expect, it } from 'vitest';
import { startLog } from '../../../src/log';
import { RULES_VERSION, replay, type EventLog, type GameState } from '../../../src/rules';
import version1 from './saved/version1.json';

/**
 * Whole games with the results they had when they were saved. Never edit a file in
 * `saved/`: if one of these fails, the change needs a new rules version, with the
 * old behaviour kept for the older games.
 */
const results = (state: GameState) => ({
  winners: state.winnerIds,
  scores: Object.fromEntries(state.players.map((p) => [p.name, p.score])),
  turns: state.turns.map((t) => `${t.playerId} ${t.outcome} ${t.total} ${t.score}`),
});

describe('games saved under rules version 1', () => {
  it.each(version1)('keep their results: $name', ({ log, winners, scores, turns }) => {
    // They were saved before the stamp, as the games already on the phone were.
    expect(log[0]).not.toHaveProperty('rulesVersion');
    expect(results(replay(log as unknown as EventLog))).toEqual({ winners, scores, turns });
  });
});

describe('the rules version', () => {
  const log = startLog([{ name: 'Ann' }, { name: 'Ben' }], 5_000, 1);

  it('is stamped on a new game', () => {
    expect(log[0]).toMatchObject({ type: 'start', rulesVersion: RULES_VERSION });
  });

  it('refuses a game from a newer version instead of misreading it', () => {
    const newer = [{ ...log[0]!, rulesVersion: RULES_VERSION + 1 }] as EventLog;
    expect(() => replay(newer)).toThrow(/rules version/);
  });
});
