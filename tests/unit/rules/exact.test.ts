import { describe, expect, it } from 'vitest';
import { hint, lastAction, stillNeeds } from '../../../src/describe';
import { chartLines, exactWelfare, overshoot, replay, type Settings } from '../../../src/rules';
import { Game } from './game';

const exact = (target: number, more: Partial<Settings> = {}, ids?: string[]) =>
  new Game({ ...exactWelfare, target, ...more }, ids);

describe('an exact ending', () => {
  it('is won at once by the first bank to land on the target', () => {
    const game = exact(600).press('6 bank');
    expect(game.state.phase).toBe('over');
    expect(game.state.winnerIds).toEqual(['a']);
    expect(game.undo().state.phase).toBe('play');
  });

  it('starts no final round, and leaves nothing to steal', () => {
    const game = exact(700, { leftoverDice: 'steal' }).press('0 bank 0 bank 0 bank 6 bank');
    expect(game.state.winnerIds).toEqual(['a']);
  });
});

describe('Welfare', () => {
  it('gives the whole turn to the lowest player, who then counts as opened', () => {
    const game = exact(1_000).press('6 bank 1 bank bust 5');
    expect(overshoot(game.state)).toEqual({ over: 100, to: ['c'], each: 500, choose: false, wins: false });
    game.press('bank');
    expect(game.scores).toEqual({ a: 600, b: 500, c: 500 });
    expect(game.player('c').onBoard).toBe(true);
    expect(game.state.currentPlayerId).toBe('b');
    expect(game.undo().scores).toEqual({ a: 600, b: 500, c: 0 });
    expect(game.player('c').onBoard).toBe(false);
  });

  it('lets the scorer pick between players tied for lowest under cut-throat', () => {
    const game = exact(1_000).press('6 bank bust bust 5');
    expect(game.accepts('bank')).toBe(false);
    expect(game.allows({ type: 'bank', to: 'a' })).toBe(false);
    game.add({ type: 'bank', to: 'c' });
    expect(game.scores).toEqual({ a: 600, b: 0, c: 500 });
  });

  it('refuses a pick when there is no choice', () => {
    const game = exact(1_000).press('6 bank 1 bank bust 5');
    expect(game.allows({ type: 'bank', to: 'c' })).toBe(false);
    expect(new Game().press('6').allows({ type: 'bank', to: 'b' })).toBe(false);
  });

  it('splits between them under casual, rounded down to 50', () => {
    const game = exact(1_000, { tiebreak: 'casual' }).press('6 bank bust bust 5 bank');
    expect(game.scores).toEqual({ a: 600, b: 250, c: 250 });
    const three = exact(1_000, { tiebreak: 'casual' }, ['a', 'b', 'c', 'd']);
    expect(three.press('6 bank bust bust bust 5 bank').scores).toEqual({ a: 600, b: 150, c: 150, d: 150 });
  });

  it('rounds shares down, and gives nothing when they round to zero', () => {
    const casual = { tiebreak: 'casual' } as const;
    // 150 split in two is 75, so each gets 50.
    expect(exact(500, casual).press('4 bank bust bust 0 . bank').scores).toEqual({ a: 400, b: 50, c: 50 });
    const zero = exact(450, { ...casual, single5: 60 }).press('4 bank bust bust . bank');
    expect(zero.scores).toEqual({ a: 400, b: 0, c: 0 });
    expect(zero.player('b').onBoard).toBe(false);
  });

  it('gives nobody the points when the scorer is lowest, or tied for lowest', () => {
    const alone = exact(1_000).press('3 bank 4 bank 5 bank 6 0 0 bank');
    expect(alone.scores).toEqual({ a: 300, b: 400, c: 500 });
    const tied = exact(500, { tiebreak: 'casual' }).press('6 bank');
    expect(tied.scores).toEqual({ a: 0, b: 0, c: 0 });
    expect(tied.player('a').onBoard).toBe(false);
  });

  it('gives nobody the points when they would take the lowest player over too', () => {
    const game = exact(1_000, {}, ['a', 'b']).press('6 bank 5 bank 6 bank');
    expect(game.scores).toEqual({ a: 600, b: 500 });
    expect(game.state.turns.at(-1)).toMatchObject({ outcome: 'over', gifts: [] });
  });

  it('wins the game for a player it lands exactly on the target', () => {
    const game = exact(1_000, {}, ['a', 'b']).press('6 bank 5 bank 5 bank');
    expect(game.state.winnerIds).toEqual(['b']);
    expect(game.scores).toEqual({ a: 600, b: 1_000 });
  });

  it('shares the win when a split lands several players on the target', () => {
    const game = exact(500, { tiebreak: 'casual' }).press('4 bank 2 bank 2 bank 6 bank');
    expect(game.state.winnerIds).toEqual(['b', 'c']);
  });

  it('leaves nothing to steal or ride', () => {
    for (const leftoverDice of ['steal', 'ride'] as const) {
      const game = exact(1_000, { leftoverDice }).press('6 bank 1 bank bust 5 bank');
      expect(game.state.pool).toBeNull();
    }
  });

  it('takes a banked steal from its holder before finding the lowest player', () => {
    const steal = { leftoverDice: 'steal', stealOpeningTurns: true } as const;
    const game = exact(1_000, steal).press('2 bank 6 bank 3 bank 5 bank steal 0 0 bank');
    // B had 600 and stole A's 500 with 200 more, so A is back on 200 and lowest.
    expect(game.scores).toEqual({ a: 900, b: 600, c: 300 });
    expect(game.state.turns.at(-2)).toMatchObject({ stolen: true, score: 200 });
    expect(game.undo().scores).toEqual({ a: 700, b: 600, c: 300 });
  });

  it('fails a steal like a bust when nobody can get the points', () => {
    const steal = { leftoverDice: 'steal', stealOpeningTurns: true } as const;
    // A would be left on 400 after the steal, and 700 more would take them over.
    const game = exact(1_000, steal, ['a', 'b']).press('4 bank 5 bank 5 bank steal 0 0');
    expect(hint(game.state)).toBe('Over by 200: the steal fails');
    game.press('bank');
    expect(game.scores).toEqual({ a: 900, b: 500 });
    expect(game.state.turns.at(-2)).toMatchObject({ stolen: false, score: 900 });
    expect(game.state.turns.at(-1)).toMatchObject({ outcome: 'over', gifts: [] });
    expect(game.state.pool).toBeNull();
  });

  it('says who gets the points, before and after', () => {
    const game = exact(1_000).press('6 bank 1 bank bust 4');
    expect(stillNeeds(game.state)).toBe('Exactly on target: Bank wins');
    game.press('.');
    expect(stillNeeds(game.state)).toBe('50 over the target');
    expect(hint(game.state)).toBe('Over by 50: C gets 450');
    expect(lastAction(game.press('bank').log)).toBe('A went over: C gets 450');
    expect(lastAction(game.undo().log)).toBe('Undid: A went over: C gets 450');
    const pick = exact(1_000).press('6 bank bust bust 5');
    expect(hint(pick.state)).toBe('Over by 100: pick who gets 500');
    expect(lastAction(pick.add({ type: 'bank', to: 'b' }).log)).toBe('A went over: B gets 500');
  });

  it('is charted halfway to the receiver’s next turn, and as a stub for the scorer', () => {
    const game = exact(1_000).press('6 bank 1 bank 0 bank 5 bank');
    const points = (id: string) =>
      chartLines(game.state)
        .find((l) => l.playerId === id)!
        .points.map((p) => [p.at, p.gift, p.solid, p.stub]);
    expect(points('a')).toEqual([
      [1, null, 600, null],
      [2, null, 600, 1_100],
    ]);
    expect(points('c')).toEqual([
      [1, null, 100, null],
      [1.5, 500, 600, null],
    ]);
    game.press('bust 0 bank');
    expect(points('c').at(-1)).toEqual([2, null, 700, null]);
  });

  it('spreads several gifts between the same two turns', () => {
    const game = exact(2_000, {}, ['a', 'b', 'c']).press('6 6 6 bank 6 6 6 bank 0 bank 3 bank 3 bank');
    const c = chartLines(game.state).find((l) => l.playerId === 'c')!;
    expect(c.points.map((p) => p.gift)).toEqual([null, 300, 300]);
    expect(c.points[1]!.at).toBeCloseTo(4 / 3);
    expect(c.points[2]!.at).toBeCloseTo(5 / 3);
  });
});

describe('leftover dice', () => {
  it('offers nothing when set to none', () => {
    const game = new Game({ leftoverDice: 'none' }, ['a', 'b']).press('0 bank 0 bank 6 bank');
    expect(game.state.pool).toBeNull();
    expect(game.accepts('steal')).toBe(false);
  });

  it('refuses to ride an opening turn by default, but not later turns', () => {
    const game = new Game({ leftoverDice: 'ride' }, ['a', 'b']).press('6 bank');
    expect(game.accepts('steal')).toBe(false);
    expect(hint(game.state)).toBe('Opening turn: can’t be ridden');
    game.press('bust 6 bank');
    expect(game.accepts('steal')).toBe(true);
  });

  it('leaves both players their points after a banked ride, and an opening turn if set', () => {
    const game = new Game({ leftoverDice: 'ride', rideOpeningTurns: true }).press('6 bank steal 0 bank');
    expect(game.scores).toEqual({ a: 600, b: 700, c: 0 });
    expect(game.player('a').onBoard).toBe(true);
    expect(game.state.turns).toMatchObject([
      { stolen: false },
      { ride: true, steal: false, stolen: false },
    ]);
    expect(game.state.pool).toMatchObject({ points: 700, diceLeft: 2 });
    expect(game.press('steal bust').scores).toEqual({ a: 600, b: 700, c: 0 });
  });

  it('starts the final round at once, since a ride can’t undo a winning bank', () => {
    const ride = new Game({ leftoverDice: 'ride', rideOpeningTurns: true, target: 500 }, ['a', 'b']).press('5 bank');
    expect(ride.state.phase).toBe('finalRound');
    ride.press('steal 0 bank');
    expect(ride.state.winnerIds).toEqual(['b']);
    expect(ride.scores).toEqual({ a: 500, b: 600 });
  });

  it('ends the game after the last turn when nothing can be stolen', () => {
    const game = new Game({ leftoverDice: 'none', target: 500 }, ['a', 'b']).press('0 bank 0 bank');
    expect(game.press('5 bank 0 bank').state.winnerIds).toEqual(['a']);
  });
});

describe('a threshold target with the final round off', () => {
  const instant = { finalRound: false, target: 500, stealOpeningTurns: true } as const;

  it('is won at once by meeting or passing the target when the bank can’t be stolen', () => {
    for (const rules of [{ leftoverDice: 'none' }, { leftoverDice: 'ride' }] as const) {
      const game = new Game({ ...instant, ...rules }).press('4 bank bust bust 4 bank');
      expect(game.state.winnerIds).toEqual(['a']);
      expect(game.scores.a).toBe(800);
    }
    const opening = new Game({ ...instant, stealOpeningTurns: false }).press('5 bank');
    expect(opening.state.winnerIds).toEqual(['a']);
  });

  it('waits for the next player to steal or pass when it can be stolen', () => {
    const game = new Game(instant).press('5 bank');
    expect(game.state).toMatchObject({ phase: 'lastSteal', winningUnlessStolen: 'a', winnerIds: [] });
    expect(game.accepts('0')).toBe(false);
    expect(game.press('pass').state.winnerIds).toEqual(['a']);
    expect(game.undo().press('steal bust').state.winnerIds).toEqual(['a']);
  });

  it('gives the win to the bank that reached the target, not the highest score', () => {
    const game = new Game({ ...instant, target: 5_000 }, ['a', 'b']).press('6 bank 0 bank');
    game.change({ target: 500 }).press('0 bust 4 bank pass');
    expect(game.state.winnerIds).toEqual(['b']);
    expect(game.scores).toEqual({ a: 600, b: 500 });
  });

  it('goes on after a banked steal, which can win in the same way', () => {
    const won = new Game(instant).press('5 bank steal 0 bank');
    expect(won.state).toMatchObject({ winningUnlessStolen: 'b', currentPlayerId: 'c' });
    expect(won.press('pass').state.winnerIds).toEqual(['b']);

    // B stops A, but only gets to 350.
    const stopped = new Game(instant).press('3 bank bust bust 2 . bank');
    expect(stopped.state.winningUnlessStolen).toBe('a');
    stopped.press('steal 0 bank');
    expect(stopped.state).toMatchObject({ phase: 'play', winningUnlessStolen: null });
    expect(stopped.scores).toEqual({ a: 300, b: 350, c: 0 });
    expect(stopped.press('0 bust').state.phase).toBe('play');
  });

  it('handles a player being removed during the choice', () => {
    const owner = new Game(instant).press('5 bank').remove('a');
    expect(owner.state).toMatchObject({ phase: 'play', winningUnlessStolen: null });
    const chooser = new Game(instant).press('5 bank').remove('b');
    expect(chooser.state).toMatchObject({ phase: 'lastSteal', currentPlayerId: 'c' });
    expect(chooser.press('pass').state.winnerIds).toEqual(['a']);
  });

  it('is ignored under an exact target, which never has a final round', () => {
    for (const finalRound of [true, false]) {
      expect(exact(500, { finalRound }).press('5 bank').state.phase).toBe('over');
      expect(exact(500, { finalRound }).press('4 bank 6 bank').state.phase).toBe('play');
    }
  });

  it('does not call off a final round when switched off during one', () => {
    const game = new Game({ target: 500 }, ['a', 'b']).press('5 bank').change({ finalRound: false });
    expect(game.state.phase).toBe('finalRound');
    expect(game.press('6 bank').state.winnerIds).toEqual(['b']);
  });
});

describe('changing these settings mid-game', () => {
  it('lets a final round that is on carry on', () => {
    const game = new Game({ target: 500 }, ['a', 'b']).press('5 bank');
    expect(game.state.phase).toBe('finalRound');
    game.change({ targetMode: 'exact' });
    expect(game.state.phase).toBe('finalRound');
    expect(game.press('6 bank').state.winnerIds).toEqual(['b']);
  });

  it('starts no final round for a bank from before the ending changed', () => {
    const game = new Game({ target: 500, stealOpeningTurns: true }).press('6 bank');
    game.change({ targetMode: 'exact' }).press('0 bank');
    expect(game.state.phase).toBe('play');
  });
});

describe('a game saved before these settings', () => {
  it('still opens with the same scores, stealing and final round', () => {
    const game = new Game({ stealOpeningTurns: true, target: 700 }, ['a', 'b']);
    game.press('6 bank steal 0 bank');
    const [start, ...rest] = game.log;
    if (start?.type !== 'start') throw new Error('No start');
    const { targetMode, finalRound, leftoverDice, rideOpeningTurns, ...old } = start.settings;
    const state = replay([{ ...start, settings: old as Settings }, ...rest]);
    expect(state).toEqual(game.state);
    expect(state.players.map((p) => p.score)).toEqual([0, 700]);
  });
});
