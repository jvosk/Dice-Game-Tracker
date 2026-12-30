import { expect, test, type Page } from '@playwright/test';
import { pack } from '../../src/pack';
import type { EventLog } from '../../src/rules';
import { noSideways, open, press } from './page';
import version1 from '../unit/rules/saved/version1.json' with { type: 'json' };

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
  await expect(page.getByRole('button')).toHaveText(['Back', 'Score chart']);
});

/** Drags a finger left across a game, as a real touch, so the browser does the scrolling. */
async function swipe(page: Page, index: number) {
  const box = (await games(page).nth(index).boundingBox())!;
  const x = box.x + box.width * 0.7;
  const y = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: { x: number; y: number }[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  await touch('touchStart', [{ x, y }]);
  for (let moved = 10; moved <= 120; moved += 10) await touch('touchMove', [{ x: x - moved, y }]);
  await touch('touchEnd', []);
}

test('swiping an unfinished game shows Delete, but a finished one stays put', async ({ page }) => {
  const finished = version1[0]!.log;
  await saveGames(page, [finished, finished.slice(0, 20), finished.slice(0, 1)]);
  const before = await saved(page);
  await open(page, 'History');
  const remove = page.getByRole('button', { name: 'Delete', exact: true });
  await expect(remove).toHaveCount(2);
  for (const button of await remove.all()) await expect(button).not.toBeInViewport();
  await noSideways(page);

  const { x } = (await games(page).last().boundingBox())!;
  await swipe(page, 2);
  expect((await games(page).last().boundingBox())!.x).toBe(x);

  // The swipe alone neither deletes the game nor opens it.
  await swipe(page, 1);
  await expect(remove.last()).toBeInViewport({ ratio: 1 });
  await expect(remove.first()).not.toBeInViewport();
  expect(await saved(page)).toBe(before);
  await shot(page, 'delete');

  await remove.last().tap();
  await expect(games(page)).toHaveCount(2);
  await expect(games(page).first()).toContainText('Dec 3, 2026');
  await expect(games(page).last()).toContainText('Dec 1, 2026');
  await page.reload();
  await open(page, 'History');
  await expect(games(page)).toHaveCount(2);
});
