import { expect, test, type Page } from '@playwright/test';
import { pack } from '../../src/pack';
import type { EventLog } from '../../src/rules';
import { noSideways, open, press } from './page';
import version1 from '../unit/rules/saved/version1.json' with { type: 'json' };

const current = (page: Page) => page.getByRole('heading', { level: 1 });
const games = (page: Page) => page.locator('.saved');
const saved = (page: Page) => page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/${name}-${page.viewportSize()!.width}.png`, fullPage: true });

/** Saves whole games a day apart. */
async function saveGames(page: Page, logs: object[][]) {
  const games = logs.map((log, day) => {
    const at = Date.UTC(2026, 11, 1 + day, 20);
    return [`marbles.game.${at}`, pack([{ ...log[0], at }, ...log.slice(1)] as EventLog)] as const;
  });
  await page.goto('/');
  await page.evaluate((games) => games.forEach(([key, game]) => localStorage.setItem(key, game)), games);
}

test('with no past games, the history says so and leaves the setup alone', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Player 1', { exact: true }).fill('Ann');
  await open(page, 'History');
  await expect(page.getByText('No past games')).toBeVisible();
  await open(page, 'Back');
  await expect(page.getByLabel('Player 1', { exact: true })).toHaveValue('Ann');
});

test('games saved before the version stamp are listed, and open without changing', async ({ page }) => {
  await saveGames(page, version1.map(({ log }) => log));
  await page.evaluate(() => localStorage.setItem('marbles.game.1767000000001', '[{"type":'));
  const before = await saved(page);
  await open(page, 'History');
  await expect(games(page)).toHaveCount(version1.length + 1);
  await expect(games(page).first()).toContainText('Dec 9, 2026');
  await expect(games(page).last()).toContainText('Can’t be opened');
  await expect(games(page).last()).toBeDisabled();
  await noSideways(page);
  await shot(page, 'history');

  for (const [i, { scores }] of [...version1].reverse().entries()) {
    await games(page).nth(i).tap();
    const list = page.getByTestId('standings').getByRole('listitem');
    for (const [name, score] of Object.entries(scores)) {
      await expect(list.filter({ hasText: name })).toContainText(score!.toLocaleString('en-US'));
    }
    await noSideways(page);
    await shot(page, `match-${i}`);
    await open(page, 'Score chart');
    await expect(page.getByRole('heading', { name: 'Score chart' })).toBeVisible();
    await open(page, 'Back');
    await open(page, 'Back');
  }
  expect(await saved(page)).toBe(before);
});

test('closing a game returns to the same place in the list', async ({ page }) => {
  await saveGames(page, Array.from({ length: 20 }, () => version1[0]!.log));
  await open(page, 'History');
  await games(page).nth(15).scrollIntoViewIfNeeded();
  const at = await page.evaluate(() => window.scrollY);
  expect(at).toBeGreaterThan(0);
  await games(page).nth(15).tap();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await open(page, 'Back');
  expect(await page.evaluate(() => window.scrollY)).toBe(at);
});

test('the game being played joins the history once it ends or is replaced', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Player 1', { exact: true }).fill('Ann');
  await page.getByLabel('Player 2', { exact: true }).fill('Ben');
  await page.getByLabel('Points to win').fill('1000');
  await open(page, 'Start game');
  await press(page, '111');
  await open(page, 'Settings');
  await open(page, 'Match history');
  await expect(games(page)).toHaveCount(0);
  await open(page, 'Back');
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();

  // Replaced before it was finished.
  await open(page, 'New game');
  await open(page, 'Start game');
  await press(page, 'Straight', 'Bank', 'Bust');
  await expect(page.getByTestId('winner')).toHaveText('Ann wins');
  await shot(page, 'result-history');
  await open(page, 'Match history');
  await expect(games(page)).toHaveCount(2);
  await expect(games(page).first()).toContainText('Ann wins');
  await expect(games(page).last()).toContainText('Not finished');
  await games(page).last().tap();
  await expect(page.getByTestId('log')).toHaveText('Ann was on 500, not banked');
  await expect(page.getByRole('button')).toHaveText(['Back', 'Score chart', 'Delete game']);
});

test('an unfinished game can be deleted after confirming, but a finished one can’t', async ({ page }) => {
  const finished = version1[0]!.log;
  await saveGames(page, [finished, finished.slice(0, 20), finished.slice(0, 1)]);
  const before = await saved(page);
  await open(page, 'History');
  await games(page).last().tap();
  await expect(page.getByRole('button', { name: 'Delete game' })).toHaveCount(0);
  await open(page, 'Back');

  // A double tap asks, but doesn't delete.
  await games(page).nth(1).tap();
  await expect(current(page)).toHaveText('Not finished');
  const box = (await page.getByRole('button', { name: 'Delete game' }).boundingBox())!;
  for (let i = 0; i < 2; i++) {
    await page.touchscreen.tap(box.x + box.width * 0.75, box.y + box.height / 2);
  }
  await expect(page.getByRole('alert')).toContainText('can’t be recovered');
  await noSideways(page);
  await shot(page, 'delete');
  await open(page, 'Keep');
  await expect(page.getByRole('button', { name: 'Delete game' })).toBeVisible();
  expect(await saved(page)).toBe(before);

  await open(page, 'Delete game');
  await open(page, 'Delete');
  await expect(games(page)).toHaveCount(2);
  await expect(games(page).first()).toContainText('Dec 3, 2026');
  await expect(games(page).last()).toContainText('Dec 1, 2026');
  await page.reload();
  await open(page, 'History');
  await expect(games(page)).toHaveCount(2);
});
