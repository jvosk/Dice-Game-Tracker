import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { addPlayers, noSideways, open, press, seats } from './page';

const games = (page: Page) => page.locator('.saved');
const saved = (page: Page) => page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/${name}-${page.viewportSize()!.width}.png`, fullPage: true });

async function exportGames(page: Page) {
  const waiting = page.waitForEvent('download');
  await open(page, 'Export games');
  const download = await waiting;
  expect(download.suggestedFilename()).toMatch(/^marbles-\d{4}-\d\d-\d\d\.json$/);
  return readFile(await download.path());
}

async function importGames(page: Page, buffer: Buffer) {
  const waiting = page.waitForEvent('filechooser');
  await open(page, 'Import games');
  // Android can forget the type, so the app must not need it.
  await (await waiting).setFiles({ name: 'backup', mimeType: 'application/octet-stream', buffer });
}

test('games move to another phone through a file, and a bad file changes nothing', async ({ page, browser }) => {
  await page.goto('/');
  await open(page, 'History');
  await open(page, 'Export games');
  await expect(page.getByRole('status')).toHaveText('There are no games to export.');
  await open(page, 'Back');
  await addPlayers(page, 'Ann', 'Ben');
  await page.getByLabel('Points to win').fill('1000');
  await open(page, 'Start game');
  await press(page, 'Straight', 'Bank', 'Bust');
  await open(page, 'Match history');
  const file = await exportGames(page);
  await expect(page.getByRole('status')).toContainText('1 game exported');
  await noSideways(page);
  await shot(page, 'exported');

  const { viewport, isMobile, hasTouch, deviceScaleFactor, baseURL } = test.info().project.use;
  const other = await browser.newContext({ viewport, isMobile, hasTouch, deviceScaleFactor, baseURL });
  const second = await other.newPage();
  await second.goto('http://localhost:4173/');
  await open(second, 'History');
  await expect(games(second)).toHaveCount(0);
  await importGames(second, file);
  await expect(second.getByRole('status')).toHaveText('1 game added.');
  await expect(games(second)).toHaveCount(1);
  await expect(games(second)).toContainText('Ann wins');
  await shot(second, 'imported');

  await importGames(second, file);
  await expect(second.getByRole('status')).toHaveText('1 game already here.');
  await expect(games(second)).toHaveCount(1);

  const before = await saved(second);
  await importGames(second, file.subarray(0, -9));
  await expect(second.getByRole('alert')).toContainText('Nothing was changed.');
  await noSideways(second);
  await shot(second, 'refused');
  expect(await saved(second)).toBe(before);

  // The players came too, ready to tap.
  await open(second, 'Back');
  await open(second, 'Ben');
  await open(second, 'Ann');
  await expect(seats(second)).toHaveText(['Ben', 'Ann']);
  await other.close();
});

test('an import that takes the open game further is followed, and play goes on from there', async ({ page }) => {
  await page.goto('/');
  await addPlayers(page, 'Ann', 'Ben');
  await open(page, 'Start game');
  const early = await page.evaluate(() => Object.entries(localStorage));
  await press(page, 'Straight');
  await open(page, 'Settings');
  await open(page, 'Match history');
  const file = await exportGames(page);

  await page.evaluate((all) => {
    for (const [key, value] of all) localStorage.setItem(key, value);
  }, early);
  await page.reload();
  await open(page, 'Settings');
  await open(page, 'Match history');
  await importGames(page, file);
  await expect(page.getByRole('status')).toHaveText('1 game brought up to date.');
  await open(page, 'Back');
  await open(page, 'Back');
  await press(page, 'Bank');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Ben');
});
