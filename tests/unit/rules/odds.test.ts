import { describe, expect, it } from 'vitest';
import { bustChance, mississippiMarbles, outcomesFor, type Settings } from '../../../src/rules';

const odds = (changes: Partial<Settings> = {}) => {
  const outcomes = outcomesFor({ ...mississippiMarbles, ...changes });
  return { bust: (dice: number) => bustChance(outcomes[dice]!) };
};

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

describe('what a throw offers', () => {
  it('lists every way to keep dice, with the chances adding up', () => {
    const outcomes = outcomesFor(mississippiMarbles);
    for (const all of outcomes.slice(1)) {
      expect(all.reduce((sum, { chance }) => sum + chance, 0)).toBeCloseTo(1);
    }
    // A 1 and a 5: either one, or both.
    const both = outcomes[2]!.find(({ keeps }) => keeps.length === 3)!;
    expect(both.chance).toBeCloseTo(2 / 36);
    expect(both.keeps).toEqual([
      { dice: 1, points: 50 },
      { dice: 1, points: 100 },
      { dice: 2, points: 150 },
    ]);
  });

  it('scores a special combination only while it is on', () => {
    const six = (changes: Partial<Settings>) =>
      outcomesFor({ ...mississippiMarbles, fourTwosWipe: false, ...changes })[6]!;
    const offers = (points: number, changes: Partial<Settings>) =>
      six(changes)
        .filter(({ keeps }) => keeps.some((k) => k.points === points))
        .reduce((sum, { chance }) => sum + chance, 0);
    // 300 throws are two different triples, and 1,234 is no other score.
    expect(offers(1_234, { twoTriples: 1_234 })).toBe(0);
    expect(offers(1_234, { twoTriples: 1_234, twoTriplesOn: true })).toBeCloseTo(300 / 6 ** 6);
    expect(offers(1_234, { fullHouse: 1_234, fullHouseOn: true })).toBeGreaterThan(0);
  });
});
