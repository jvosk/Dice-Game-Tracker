import { describe, expect, it } from 'vitest';
import { hint, lastAction, meldLabels, stillNeeds } from '../../src/describe';
import { anySteal, Game } from './rules/game';

const needs = (game: Game) => stillNeeds(game.state);
const hintFor = (game: Game) => hint(game.state);
const last = (game: Game) => lastAction(game.log);

describe('meldLabels', () => {
  it('joins extra dice to their triple', () => {
    expect(meldLabels(new Game().press('6 * * 0').state.turn.melds)).toEqual(['66666', '1']);
  });

  it('names special combinations', () => {
    const game = new Game({ fullHouseOn: true }).special('fullHouse').press('0');
    expect(meldLabels(game.state.turn.melds)).toEqual(['Full house', '1']);
  });
});

describe('stillNeeds', () => {
  it('counts down to opening, then to winning', () => {
    const game = new Game().press('6');
    expect(needs(game)).toBe('100 to open');
    expect(needs(game.press('0'))).toBe('Enough to open');
    expect(needs(game.press('bank bust bust'))).toBe('10,300 to win');
  });

  it('counts a stolen pool towards opening', () => {
    expect(needs(new Game(anySteal).press('6 bank steal'))).toBe('100 to open');
  });

  it('compares with the best score in the final round', () => {
    const game = new Game({ target: 500, openingScore: 0 }).press('0 bank 0 bank 0 bank 1 bank 0');
    expect(needs(game)).toBe('Needs more than 400 to lead');
    expect(needs(game.press('1'))).toBe('Enough to lead');
  });

  it('takes a stolen pool off the leader it came from', () => {
    const steal = new Game({ target: 500, openingScore: 0, ...anySteal }, ['a', 'b']);
    // A banks 500, B starts fresh and banks 600, then A steals that 600.
    steal.press('1 bank 0 1 bank steal');
    expect(steal.state.phase).toBe('lastSteal');
    expect(needs(steal)).toBe('Enough to lead');
  });

  it('needs the tiebreak high score to be strictly beaten', () => {
    const game = new Game({ target: 500, openingScore: 0 }, ['a', 'b']).press('1 bank 1 bank');
    game.press('0 bank 0');
    expect(needs(game)).toBe('Needs more than 0');
    expect(needs(game.press('.'))).toBe('High score beaten');
  });
});

describe('hint', () => {
  it('announces hot dice', () => {
    expect(hintFor(new Game().press('7'))).toMatch('Hot dice');
    expect(hintFor(new Game().press('6'))).toBeNull();
  });

  it('says an opening turn can’t be stolen, but only for the next player', () => {
    const game = new Game().press('6 0 bank');
    expect(hintFor(game)).toMatch('Opening turn');
    expect(hintFor(game.press('bust'))).toBeNull();
  });

  it('offers the mercy steal after three turns on the board', () => {
    const game = new Game({}, ['a', 'b']).press('0 bank bust').press('0 bank bust 0 bank bust');
    expect(game.press('0 bank').player('a').turnsOnBoard).toBe(3);
    expect(hintFor(game)).toBe('Mercy steal available');
  });

  it('does not offer it any earlier', () => {
    const game = new Game({}, ['a', 'b']).press('0 bank bust 0 bank bust 0 bank');
    expect(game.player('a').turnsOnBoard).toBe(2);
    expect(hintFor(game)).toBeNull();
  });

  it('explains four 2s', () => {
    expect(hintFor(new Game().press('2 *'))).toMatch('score wiped');
  });
});

describe('lastAction', () => {
  it('names the player who pressed, not the one now on turn', () => {
    expect(last(new Game().press('6 *'))).toBe('A kept 6666, +600');
    expect(last(new Game().press('6 0 bank'))).toBe('A banked 700');
    expect(last(new Game().press('6 bust'))).toBe('A bust, losing 600');
    expect(last(new Game(anySteal).press('6 bank steal'))).toBe('B stole 600 from A');
    expect(last(new Game().press('6 next'))).toBe('A throws 3 dice');
  });

  it('names a single changed setting', () => {
    expect(last(new Game().change({ target: 5_000 }))).toBe('Points to win: 5,000');
    expect(last(new Game().change({ fourTwosWipe: false }))).toBe('Four 2s wipe the score: off');
    expect(last(new Game().change({ fullHouseOn: true }))).toBe('Full house: on');
    expect(last(new Game().change({ fullHouse: 2_000 }))).toBe('Full house: 2,000');
    expect(last(new Game().change({ target: 1, single5: 0 }))).toBe('Settings changed');
  });

  it('describes what was undone', () => {
    const game = new Game().press('6 * bank').undo();
    expect(last(game)).toBe('Undid: A banked 1,200');
    expect(last(game.undo())).toBe('Undid: A kept 6666');
  });
});
