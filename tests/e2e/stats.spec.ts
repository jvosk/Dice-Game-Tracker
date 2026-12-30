import { expect, test, type Page } from '@playwright/test';
import { Game } from '../unit/rules/game';
import { noSideways, open, saveGames } from './page';

const short = { target: 2_000, openingScore: 0 };
const played = (ids: string[], presses: string) => new Game(short, ids).press(presses).log;

/** Ann wins twice, then Ben once. The last game was never finished. */
const GAMES = [
  played(['Ann', 'Ben'], '6 next 0 bank 0 next bust 7 bank bust'),
  played(['Ann', 'Ben', 'Maximilian-Alexander'], '0 next bust 0 bank bust 7 bank bust bust'),
  played(['Ben', 'Ann'], '1 bank 0 next bust 7 bank bust'),
  played(['Ann', 'Cat'], '1 bank'),
];

const row = (page: Page, name: string) => page.getByRole('row').filter({ hasText: name });
const figure = (page: Page, name: string) => page.getByRole('figure', { name }).getByRole('strong');

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/${name}-${page.viewportSize()!.width}.png`, fullPage: true });

async function openStats(page: Page) {
  await open(page, 'History');
  await open(page, 'Stats');
}

test('stats list everyone from the finished games', async ({ page }) => {
  await saveGames(page, GAMES);
  await openStats(page);
  await expect(page.getByRole('row')).toHaveCount(4);
  await expect(row(page, 'ANN').getByRole('cell')).toHaveText(['3', '67%', '1,567', '50%']);
  await expect(row(page, 'BEN').getByRole('cell')).toHaveText(['3', '33%', '867', '50%']);
  await expect(row(page, 'MAXIMILIAN').getByRole('cell')).toHaveText(['1', '0%', '–', '100%']);
  await expect(page.getByText('3 finished games')).toBeVisible();
  await noSideways(page);
  await shot(page, 'stats');
  await open(page, 'Back');
  await expect(page.getByRole('heading', { name: 'Match history' })).toBeVisible();
});

test('a player’s page steps through their games', async ({ page }) => {
  await saveGames(page, GAMES);
  await openStats(page);
  // The whole row can be tapped, not just the name.
  await row(page, 'ANN').tap({ position: { x: 300, y: 25 } });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('ANN');
  const picked = page.getByTestId('picked');
  await expect(picked).toHaveText('3 games, 2 won');
  await expect(figure(page, 'Win rate')).toHaveText('67%');
  await expect(page.getByRole('region', { name: 'Steals and gifts' })).toContainText('Points stolen');
  await expect(page.getByRole('region', { name: 'Luck' })).toContainText('Bust on 3 of');
  await expect(page.getByRole('region', { name: 'Skill' })).toContainText('Made the choice more likely to win');
  await noSideways(page);
  await shot(page, 'stats-player');

  await page.getByLabel('Earlier game').tap();
  await expect(picked).toHaveText('Dec 3, 2026, lost');
  await expect(figure(page, 'Win rate')).toHaveText('0%');
  await page.getByLabel('Later game').tap();
  await expect(picked).toHaveText('3 games, 2 won');
  // Tapping the far left of a chart picks the first game.
  await page.locator('.trend').nth(1).tap({ position: { x: 45, y: 40 } });
  await expect(picked).toHaveText('Dec 1, 2026, won');
  await expect(figure(page, 'Average bank')).toHaveText('1,350');
  await expect(page.getByLabel('Earlier game')).toBeDisabled();

  await open(page, 'Back');
  await row(page, 'MAXIMILIAN').getByRole('button').tap();
  await expect(picked).toHaveText('1 game, 0 won');
  await expect(page.locator('.trend')).toHaveCount(0);
  await noSideways(page);
});

test('without a finished game, the stats say so', async ({ page }) => {
  await saveGames(page, GAMES.slice(3));
  await openStats(page);
  await expect(page.getByText('Stats appear once a game is finished.')).toBeVisible();
});
