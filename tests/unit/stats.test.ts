import { describe, expect, it } from 'vitest';
import { change, enrol } from '../../src/people';
import { exactWelfare, oddsFor, mississippiMarbles, replay, type EventLog } from '../../src/rules';
import { averageBank, bustRate, givenPerGame, playerStats, stolenPerGame, total, winRate } from '../../src/stats';
import { anySteal, Game } from './rules/game';
import version1 from './rules/saved/version1.json' with { type: 'json' };

const saved = (log: EventLog, at = log[0]!.at) => ({ at, game: { log, state: replay(log) } });
const { people } = enrol([], ['A', 'B', 'C']);

/** One player's sums over these games. */
const sums = (name: string, ...games: Game[]) =>
  total(playerStats(games.map((g, i) => saved(g.log, i)), people).players.find((p) => p.name === name)!.games);

/** Short enough to finish by hand, and without the tiebreak or the opening getting in the way. */
const short = { target: 2_000, openingScore: 0, ...anySteal } as const;
const two = ['a', 'b'];

describe('playerStats', () => {
  it('adds up games, wins, banks and busts', () => {
    const game = new Game(short, two).press('1 bank 6 bank 0 next bust 6 next bust 7 bank bust');
    const a = sums('A', game, game);
    expect(a).toMatchObject({ games: 2, wins: 2, turns: 6, busts: 2, banks: 4, banked: 5_000 });
    expect(winRate(a)).toBe(1);
    expect(averageBank(a)).toBe(1_250);
    expect(bustRate(a)).toBeCloseTo(1 / 3);
    expect(sums('B', game)).toMatchObject({ wins: 0, turns: 3, busts: 2, banks: 1, banked: 600 });
  });

  it('leaves out unfinished games, damaged ones and undone presses', () => {
    const game = new Game(short, two).press('1 bank').undo(2).press('7 bank').press('bust');
    const all = [saved(game.log, 3), saved(new Game(short, two).press('1 bank').log, 2), { at: 1, game: null }];
    const stats = playerStats(all, people);
    expect(stats.games).toBe(1);
    expect(stats.players[0]!.games).toMatchObject([{ at: 3, turns: 1, banked: 2_000 }]);
    expect(playerStats([], people)).toEqual({ players: [], games: 0, length: 0 });
  });

  it('has no rate for something that never happened', () => {
    const b = sums('B', new Game(short, two).press('7 bank bust'));
    expect(averageBank(b)).toBeNull();
    expect(winRate(b)).toBe(0);
  });

  it('follows a player to their new name, and counts someone missing from the list', () => {
    const list = change(people, 'a', { name: 'Anna' });
    const games = [saved(new Game(short, ['a', 'z']).press('7 bank bust').log)];
    expect(playerStats(games, list).players.map((p) => p.name)).toEqual(['Anna', 'Z']);
  });

  it('gives a place and its turns to whoever holds it at the end, and drops removed players', () => {
    const game = new Game(short).press('6 bank bust');
    game.add({ type: 'renamePlayer', playerId: 'a', name: 'Zed', person: 'z' }).remove('c');
    const { players } = playerStats([saved(game.press('7 bank bust').log)], people);
    expect(players.map((p) => [p.name, p.games[0]!.turns])).toEqual([['B', 2], ['Zed', 2]]);
  });

  it('leaves breaks out of the length of a game', () => {
    const { log } = new Game(short, two).press('7 bank bust');
    const later = log.map((e, i) => ({ ...e, at: e.at + (i > 1 ? 3 * 3_600_000 : 0) }));
    // Three presses a second apart, one of them after a three-hour dinner.
    expect(playerStats([saved(log)], people).length).toBe(3_000);
    expect(playerStats([saved(later)], people).length).toBe(2_000);
  });

  it('counts only a player’s own throws in the average bank, whoever ends up with the points', () => {
    // B takes A's 600 and adds 100, then A wins from scratch.
    const steal = new Game(short, two).press('6 bank steal 0 bank 7 bank bust');
    expect(sums('A', steal)).toMatchObject({ banks: 2, banked: 2_600, stealGames: 1, stolen: 0, lost: 600 });
    expect(sums('B', steal)).toMatchObject({ banks: 1, banked: 100, stolen: 600, lost: 0 });
    // Riding takes the points on too, but nobody loses them.
    const ride = { ...short, leftoverDice: 'ride', rideOpeningTurns: true } as const;
    const rode = new Game(ride, two).press('6 bank steal 0 bank 7 bank bust');
    expect(sums('B', rode)).toMatchObject({ banks: 1, banked: 100, stealGames: 0, stolen: 0 });
    expect(sums('A', rode)).toMatchObject({ lost: 0 });
    // A steal that busts takes nothing.
    const failed = new Game(short, two).press('6 bank steal bust 7 bank bust');
    expect(sums('A', failed)).toMatchObject({ lost: 0, stealGames: 1 });
  });

  it('adds up gifts, and averages steals and gifts over only the games that allowed them', () => {
    const exact = { ...exactWelfare, target: 1_000, openingScore: 0 };
    // A goes over and B gets the points, then lands on the target.
    const gift = new Game(exact, two).press('6 bank bust 5 bank 5 bank');
    const a = sums('A', gift, new Game(short, two).press('7 bank bust'));
    expect(a).toMatchObject({ games: 2, giftGames: 1, given: 500, received: 0, stealGames: 1 });
    expect(givenPerGame(a)).toBe(500);
    expect(stolenPerGame(a)).toBe(0);
    const b = sums('B', gift);
    expect(b).toMatchObject({ wins: 1, given: 0, received: 500, banked: 500 });
    expect(stolenPerGame(b)).toBeNull();
  });

  it('keeps tiebreak turns out of the averages', () => {
    const game = new Game({ target: 500 }, two).press('1 bank 1 bank').press('0 bank bust');
    expect(game.state.phase).toBe('over');
    expect(sums('A', game)).toMatchObject({ wins: 1, turns: 1, banked: 500 });
  });

  it('reads every saved game', () => {
    const { players } = playerStats(version1.map(({ log }, i) => saved(log as EventLog, i)), []);
    for (const { games } of players) {
      const t = total(games);
      expect(t.busts + t.banks).toBeLessThanOrEqual(t.turns);
      expect(t.goodChoices).toBeLessThanOrEqual(t.choices);
    }
  });
});

describe('luck', () => {
  const { bust } = oddsFor(mississippiMarbles);

  it('compares busts with the odds for the dice thrown', () => {
    // A throws 6, 5 and 4 dice, then 6. B throws 6, then takes the 3 dice left with A's points.
    const game = new Game(short, two).press('0 next 0 next bust bust 6 bank steal bust 7 bank bust');
    const a = sums('A', game);
    expect(a).toMatchObject({ throws: 5, thrownBusts: 1 });
    expect(a.expectedBusts).toBeCloseTo(3 * bust(6) + bust(5) + bust(4));
    const b = sums('B', game);
    expect(b).toMatchObject({ throws: 3, thrownBusts: 3 });
    expect(b.expectedBusts).toBeCloseTo(2 * bust(6) + bust(3));
  });

  it('leaves out a game where Next wasn’t pressed', () => {
    const without = new Game(short, two).press('0 bust 0 next bust 7 bank bust');
    expect(sums('A', without)).toMatchObject({ turns: 2, throws: 0, choices: 0 });
    expect(sums('A', new Game(short, two).press('7 bank bust')).throws).toBe(0);
  });

  it('knows the throw after hot dice without Next', () => {
    const at = (keys: string) =>
      sums('A', new Game({ ...short, target: 9_000 }, two).press(`${keys} 0 next bust 7 7 7 7 7 bank bust`));
    for (const next of ['', ' next']) {
      const a = at(`7${next} 0 next bust`);
      expect(a).toMatchObject({ throws: 8, thrownBusts: 1, choices: 6 });
      expect(a.expectedBusts).toBeCloseTo(7 * bust(6) + bust(5));
      expect(at(`7${next} bust`)).toMatchObject({ throws: 7, thrownBusts: 1, choices: 5 });
    }
  });

  it('counts four 2s as a throw that scored', () => {
    const game = new Game(short, two).press('2 * bust 0 next bust 7 bank bust');
    expect(sums('A', game)).toMatchObject({ busts: 0, turns: 2, throws: 2, thrownBusts: 0 });
  });
});

describe('skill', () => {
  const calm = { ...short, target: 4_000, leftoverDice: 'none' } as const;
  /** Enough to win, and to show that Next is being pressed. */
  const end = ' 7 next 7 next 0 bank bust';

  it('judges each choice between banking and throwing again', () => {
    const judged = (keys: string) => {
      const { choices, goodChoices } = sums('A', new Game(calm, two).press(keys + ' bust' + end));
      const rest = sums('A', new Game(calm, two).press('bust bust' + end));
      return [choices - rest.choices, goodChoices - rest.goodChoices];
    };
    expect(judged('bust')).toEqual([0, 0]);
    // 1,000 with two dice left is worth banking, and 100 with five dice isn't.
    expect(judged('1 * bank')).toEqual([1, 1]);
    expect(judged('1 * next bust')).toEqual([1, 0]);
    expect(judged('0 next bust')).toEqual([1, 1]);
    expect(judged('0 bank')).toEqual([1, 0]);
  });

  it('skips turns without a real choice', () => {
    // Not enough to open yet, then enough to win.
    const game = new Game({ ...calm, openingScore: 700, target: 2_000 }, two);
    expect(sums('A', game.press('0 next bust bust 7 bank bust')).choices).toBe(0);
  });
});
