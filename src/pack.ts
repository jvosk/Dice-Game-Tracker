import type { Action, EventLog } from './rules';

/**
 * A game is saved as JSON: { start, presses, rest }. `start` is the start event.
 * `presses` has one entry for each later event, separated by spaces: a code from
 * this table, then the milliseconds since the event before, in base 36. An event
 * with no code is saved as OTHER, with its details next in line in `rest`.
 * Ids aren't saved, because they only count up from 1.
 *
 * Saved games depend on these codes: add new ones, but never change or reuse one.
 */
const CODES: Record<string, Action> = {
  1: { type: 'meld', meld: { kind: 'triple', face: 1 } },
  2: { type: 'meld', meld: { kind: 'triple', face: 2 } },
  3: { type: 'meld', meld: { kind: 'triple', face: 3 } },
  4: { type: 'meld', meld: { kind: 'triple', face: 4 } },
  5: { type: 'meld', meld: { kind: 'triple', face: 5 } },
  6: { type: 'meld', meld: { kind: 'triple', face: 6 } },
  0: { type: 'meld', meld: { kind: 'single', face: 1 } },
  '.': { type: 'meld', meld: { kind: 'single', face: 5 } },
  '*': { type: 'meld', meld: { kind: 'extra' } },
  7: { type: 'meld', meld: { kind: 'straight' } },
  8: { type: 'meld', meld: { kind: 'threePairs' } },
  t: { type: 'meld', meld: { kind: 'twoTriples' } },
  f: { type: 'meld', meld: { kind: 'fourAndPair' } },
  h: { type: 'meld', meld: { kind: 'fullHouse' } },
  '+': { type: 'next' },
  s: { type: 'steal' },
  B: { type: 'bank' },
  '-': { type: 'bust' },
  p: { type: 'pass' },
};
const OTHER = '!';

const codeOf = new Map(Object.entries(CODES).map(([code, body]) => [JSON.stringify(body), code]));

export function pack([start, ...events]: EventLog): string {
  let last = start!.at;
  const rest: object[] = [];
  const presses = events.map(({ id, at, ...body }) => {
    const code = codeOf.get(JSON.stringify(body)) ?? OTHER;
    if (code === OTHER) rest.push(body);
    const wait = (at - last).toString(36);
    last = at;
    return code + wait;
  });
  return JSON.stringify({ start, presses: presses.join(' '), rest });
}

/** Throws if the text is damaged. It doesn't check that the game can be replayed. */
export function unpack(saved: string): EventLog {
  const { start, presses, rest } = JSON.parse(saved);
  let at: number = start.at;
  const events = (presses as string).split(' ').filter(Boolean).map((press, i) => {
    const code = press[0]!;
    const body = code === OTHER ? rest.shift() : CODES[code];
    at += parseInt(press.slice(1), 36);
    if (!body || Number.isNaN(at)) throw new Error(`Cannot read event ${i + 2}: ${press}`);
    return { id: i + 2, at, ...body };
  });
  return [start, ...events];
}
