import { describe, expect, it } from 'vitest';
import { mississippiMarbles, replay, specialsOn, type EventLog, type Special } from '../../../src/rules';
import { Game } from './game';

const allOn = { twoTriplesOn: true, fourAndPairOn: true, fullHouseOn: true } as const;
const meld = (kind: Special) => ({ type: 'meld', meld: { kind } }) as const;

describe('special combinations', () => {
  it.each([
    ['threePairs', 1_500, 6],
    ['twoTriples', 2_500, 6],
    ['fourAndPair', 1_500, 6],
    ['fullHouse', 1_500, 1],
  ] as const)('scores %s as %i, leaving %i to throw', (kind, total, diceLeft) => {
    const { turn } = new Game(allOn).special(kind).state;
    expect(turn).toMatchObject({ total, diceLeft, matching: null, fourTwos: false });
  });

  it('scores each at its own points', () => {
    const game = new Game({ ...allOn, fullHouse: 2_000 }).special('fullHouse').press('0 bank');
    expect(game.scores).toEqual({ a: 2_100, b: 0, c: 0 });
  });

  it('refuses any that is switched off, which is all but three pairs by default', () => {
    expect(specialsOn(mississippiMarbles)).toEqual(['threePairs']);
    const game = new Game();
    expect(game.allows(meld('threePairs'))).toBe(true);
    for (const kind of ['twoTriples', 'fourAndPair', 'fullHouse'] as const) {
      expect(game.allows(meld(kind)), kind).toBe(false);
    }
    expect(new Game({ threePairsOn: false }).allows(meld('threePairs'))).toBe(false);
  });

  it('needs the dice: five for a full house, six for the rest', () => {
    const game = new Game(allOn).press('0');
    expect(game.allows(meld('fullHouse'))).toBe(true);
    for (const kind of ['threePairs', 'twoTriples', 'fourAndPair'] as const) {
      expect(game.allows(meld(kind)), kind).toBe(false);
    }
    expect(game.press('0').allows(meld('fullHouse'))).toBe(false);
  });

  it('takes no extra die', () => {
    expect(new Game(allOn).special('fullHouse').accepts('*')).toBe(false);
  });

  it('keeps earlier scores when switched off, from the next turn', () => {
    const game = new Game().press('8').change({ threePairsOn: false });
    expect(game.allows({ type: 'bank' })).toBe(true);
    expect(game.allows(meld('threePairs'))).toBe(true);
    game.press('bank');
    expect(game.scores).toEqual({ a: 1_500, b: 0, c: 0 });
    expect(game.allows(meld('threePairs'))).toBe(false);
  });

  it('replays a game saved before these settings to the same scores', () => {
    // As main saved them: none of the later settings, and a whole preset in a settings event.
    const saved = {
      target: 11_000,
      openingScore: 700,
      single1: 100,
      single5: 50,
      triples: { 1: 500, 2: 200, 3: 300, 4: 400, 5: 500, 6: 600 },
      ofAKind: 'doubling',
      fixedOfAKind: [1_000, 3_000, 5_000],
      straight: 2_000,
      threePairs: 1_200,
      fourTwosWipe: true,
      reopenAfterWipe: true,
      mercyTurns: 3,
      stealOpeningTurns: false,
      tiebreak: 'cutThroat',
    };
    const players = [
      { id: 'p1', name: 'Ann' },
      { id: 'p2', name: 'Ben' },
    ];
    const log = [
      { type: 'start', players, settings: saved },
      meld('threePairs'),
      { type: 'bank' },
      { type: 'settings', changes: { ...saved, threePairs: 1_500 } },
      meld('threePairs'),
      { type: 'bank' },
    ].map((body, i) => ({ id: i + 1, at: i, ...body })) as unknown as EventLog;
    const state = replay(log);
    expect(state.players.map((p) => p.score)).toEqual([1_200, 1_500]);
    expect(specialsOn(state.settings)).toEqual(['threePairs']);
  });
});
