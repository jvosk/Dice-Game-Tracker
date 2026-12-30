import { describe, expect, it } from 'vitest';
import { mississippiMarbles, oddsFor, type Settings } from '../../../src/rules';

const odds = (changes: Partial<Settings> = {}) => oddsFor({ ...mississippiMarbles, ...changes });

describe('the odds of a bust', () => {
  it('counts every throw that scores nothing', () => {
    const { bust } = odds();
    expect(bust(1)).toBeCloseTo(4 / 6);
    expect(bust(2)).toBeCloseTo(16 / 36);
    // No 1s or 5s, and not three of a kind.
    expect(bust(3)).toBeCloseTo((4 ** 3 - 4) / 6 ** 3);
    // Also not three pairs.
    expect(bust(6)).toBeCloseTo(1_080 / 6 ** 6);
  });

  it('follows the settings', () => {
    // Three pairs of 2s, 3s, 4s and 6s can be thrown 360 ways.
    expect(odds({ threePairsOn: false }).bust(6)).toBeCloseTo((1_080 + 360) / 6 ** 6);
    expect(odds({ single5: 0 }).bust(1)).toBeCloseTo(5 / 6);
    // Four 2s are a wipe or a score, but never a bust.
    expect(odds({ fourTwosWipe: false }).bust(4)).toBeCloseTo(odds().bust(4));
  });
});

describe('banking or throwing again', () => {
  const rolls = (total: number, dice: number, stealable = false, changes: Partial<Settings> = {}) => {
    const { bank, roll } = odds(changes).choice(total, dice, stealable);
    return roll > bank;
  };

  it('is worth the risk with many dice or few points', () => {
    expect(rolls(200, 1)).toBe(true);
    expect(rolls(600, 1)).toBe(false);
    expect(rolls(600, 3)).toBe(false);
    expect(rolls(600, 4)).toBe(true);
    expect(rolls(3_000, 5)).toBe(false);
    expect(rolls(3_000, 6)).toBe(true);
  });

  it('works out a last die exactly when the turn is nearly over', () => {
    // With so little to gain from six more dice, one die is worth its points and nothing else.
    const dull = { single5: 0, single1: 100, straight: 0, threePairsOn: false };
    const triples = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
    const { choice } = odds({ ...dull, triples, fourTwosWipe: false });
    // Any turn this big is banked, so throwing means a 1 in 6 chance of 100 more.
    expect(choice(5_000, 1, false).roll).toBeCloseTo(5_100 / 6);
    expect(choice(5_000, 1, false).bank).toBe(5_000);
  });

  it('allows for a steal, which leaving many dice invites', () => {
    expect(rolls(3_000, 5, true)).toBe(true);
    expect(rolls(600, 1, true)).toBe(false);
    // The next player takes the points unless they bust straight away.
    const { bust, choice } = odds();
    expect(choice(3_000, 5, true).bank).toBeCloseTo(3_000 * bust(5));
  });
});
