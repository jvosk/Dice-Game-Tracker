import { expect, type Page } from '@playwright/test';
import { pack, unpack } from '../../src/pack';
import type { EventBody, EventLog } from '../../src/rules';

export const keypad = (page: Page) => page.getByRole('region', { name: 'Scoring' });

/** Finds a scoring button by its label, ignoring the small print under it. */
export const key = (page: Page, label: string) =>
  keypad(page)
    .getByRole('button')
    .filter({ has: page.locator(`xpath=self::*[text()="${label}"]`) });

export async function press(page: Page, ...labels: string[]) {
  for (const label of labels) await key(page, label).tap();
}

export const open = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).tap();

export const noSideways = async (page: Page) =>
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);

/** Types new names on the setup screen, or in the settings during a game. */
export async function addPlayers(page: Page, ...names: string[]) {
  for (const name of names) {
    await page.getByLabel('New player').fill(name);
    await open(page, 'Add');
  }
}

/** The names on the setup screen, in seat order. */
export const seats = (page: Page) => page.locator('ol .name');

/** Adds events to the open game straight in storage, because tapping many turns takes too long. */
export async function addToGame(page: Page, bodies: EventBody[]) {
  const read = () => localStorage.getItem(localStorage.getItem('marbles.current')!)!;
  const log = unpack(await page.evaluate(read));
  const added = bodies.map((body, i) => ({ id: log.length + 1 + i, at: log[0]!.at, ...body }));
  const write = (saved: string) => localStorage.setItem(localStorage.getItem('marbles.current')!, saved);
  await page.evaluate(write, pack([...log, ...added] as EventLog));
  await page.reload();
}

/** Saves whole games a day apart. */
export async function saveGames(page: Page, logs: readonly object[][]) {
  const games = logs.map((log, day) => {
    const at = Date.UTC(2026, 11, 1 + day, 20);
    return [`marbles.game.${at}`, pack([{ ...log[0], at }, ...log.slice(1)] as EventLog)] as const;
  });
  await page.goto('/');
  await page.evaluate((games) => games.forEach(([key, game]) => localStorage.setItem(key, game)), games);
}
