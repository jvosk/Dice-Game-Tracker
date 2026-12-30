import { expect, test } from '@playwright/test';
import version1 from '../unit/rules/saved/version1.json' with { type: 'json' };

test('a game saved before the packed format is still open after updating', async ({ page }) => {
  // The first four presses of a recorded game, so that it is still being played.
  const log = version1[0]!.log.slice(0, 5);
  await page.goto('/');
  await page.evaluate((log) => {
    localStorage.setItem('marbles.game.1', JSON.stringify(log));
    localStorage.setItem('marbles.current', 'marbles.game.1');
  }, log);
  await page.reload();
  await expect(page.getByTestId('standings')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('marbles.game.1'))).toContain('"presses":');
});
