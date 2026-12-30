import { expect, test, type Page } from '@playwright/test';
import { addPlayers, noSideways, open, press, seats } from './page';

const saved = (page: Page) => page.getByRole('group', { name: 'Saved players' }).getByRole('button');
const tap = (page: Page, name: string) => saved(page).getByText(name, { exact: true }).tap();
const people = (page: Page) => page.locator('.saved');

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/${name}-${page.viewportSize()!.width}.png`, fullPage: true });

/** Games as they were stored before the player list. */
async function saveOldGames(page: Page, games: string[][]) {
  await page.goto('/');
  await page.evaluate((games) => {
    games.forEach((names, day) => {
      const at = Date.UTC(2026, 11, 1 + day, 20);
      const players = names.map((name, i) => ({ id: `p${i + 1}`, name }));
      const start = { id: 1, at, type: 'start', players, settings: { target: 1000 } };
      localStorage.setItem(`marbles.game.${at}`, JSON.stringify([start]));
    });
  }, games);
  await page.reload();
}

const OLD = [
  ['Josh', 'Ann', 'Ben'],
  ['Joshua', 'Ann', 'Priyanka'],
  ['josh', 'Ben', 'Cat', 'Maximilian'],
];

test('saved names are tapped to choose and drop players', async ({ page }) => {
  await saveOldGames(page, OLD);
  await expect(saved(page)).toHaveText(['Ann', 'Ben', 'Cat', 'josh', 'Joshua', 'Maximilian', 'Priyanka']);
  const first = await saved(page).first().boundingBox();
  await tap(page, 'josh');
  await tap(page, 'Ann');
  await tap(page, 'Cat');
  await tap(page, 'Ann');
  await addPlayers(page, 'Dan', 'BEN');
  await expect(seats(page)).toHaveText(['josh', 'Cat', 'Dan', 'Ben']);
  // Names don't move under the finger as they are tapped.
  expect(await saved(page).first().boundingBox()).toEqual(first);
  await noSideways(page);
  await shot(page, 'people-setup');
  await open(page, 'Start game');

  // The next game offers everyone, with the same table chosen.
  await open(page, 'Settings');
  await open(page, 'New game');
  await expect(saved(page).getByText('Dan')).toHaveAttribute('aria-pressed', 'true');
  await expect(saved(page).getByText('Ann')).toHaveAttribute('aria-pressed', 'false');
  await expect(seats(page)).toHaveText(['josh', 'Cat', 'Dan', 'Ben']);
});

test('two spellings can be matched, corrected and separated, leaving old games alone', async ({ page }) => {
  await saveOldGames(page, OLD);
  const games = () =>
    page.evaluate(() =>
      JSON.stringify(Object.entries(localStorage).filter(([key]) => key.startsWith('marbles.game')).sort()),
    );
  const before = await games();
  await tap(page, 'Joshua');
  await tap(page, 'Ann');
  await open(page, 'Edit saved players');
  await people(page).getByText('josh', { exact: true }).tap();
  await page.getByLabel('Name', { exact: true }).fill('ann');
  await page.getByLabel('Name', { exact: true }).press('Enter');
  await expect(page.getByRole('alert')).toHaveText('Ann is already saved');
  await page.getByLabel('Name', { exact: true }).fill('Josh');
  await page.getByLabel('Name', { exact: true }).press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Josh');
  // Everyone else has played against Josh.
  const matches = page.getByRole('group', { name: 'Same person as Josh' }).getByRole('button');
  await expect(matches).toHaveText(['Joshua', 'Priyanka']);
  await shot(page, 'people-match');
  await matches.first().tap();
  // Joshua has played against Priyanka, so now Josh has too.
  await expect(matches).toHaveCount(0);
  await expect(page.getByLabel('Separate Joshua')).toBeVisible();
  await noSideways(page);
  await shot(page, 'people-matched');
  await open(page, 'Back');
  await expect(people(page).filter({ hasText: 'Also Joshua' })).toHaveCount(1);
  await shot(page, 'people-list');
  await open(page, 'Back');
  await expect(seats(page)).toHaveText(['Josh', 'Ann']);
  await expect(saved(page).getByText('Joshua')).toHaveCount(0);

  // It lasts, and typing the other spelling finds the same person.
  await page.getByLabel('Remove Josh').tap();
  await page.reload();
  await addPlayers(page, 'joshua');
  await expect(seats(page)).toHaveText(['Ann', 'Josh']);
  await open(page, 'Edit saved players');
  await people(page).getByText('Josh', { exact: true }).tap();
  await page.getByLabel('Separate Joshua').tap();
  await open(page, 'Back');
  await expect(people(page)).toHaveCount(7);
  expect(await games()).toBe(before);
});

test('a player can be left off the list for new games', async ({ page }) => {
  await saveOldGames(page, OLD);
  await open(page, 'Edit saved players');
  await people(page).getByText('Cat').tap();
  await page.getByLabel('Offer for new games').tap();
  await open(page, 'Back');
  await expect(people(page).filter({ hasText: 'Cat' })).toContainText('Not offered');
  await open(page, 'Back');
  await expect(saved(page).getByText('Cat')).toHaveCount(0);
});

test('a saved player can be tapped in mid-game', async ({ page }) => {
  await saveOldGames(page, OLD);
  await tap(page, 'Ann');
  await tap(page, 'Ben');
  await open(page, 'Start game');
  await open(page, 'Settings');
  await expect(saved(page)).toHaveText(['Cat', 'josh', 'Joshua', 'Maximilian', 'Priyanka']);
  await tap(page, 'Cat');
  await expect(page.getByRole('status')).toHaveText('Cat joined');
  await expect(saved(page).getByText('Cat')).toHaveCount(0);
  await noSideways(page);
  await shot(page, 'people-settings');
  await open(page, 'Undo');
  await expect(saved(page).getByText('Cat')).toBeVisible();
  await tap(page, 'Cat');
  await open(page, 'Back');
  await press(page, 'Bust', 'Bust');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cat');

  // After a reload the app still knows this is Cat, even once the saved name has changed.
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cat');
  await open(page, 'Settings');
  await open(page, 'New game');
  await open(page, 'Edit saved players');
  await people(page).getByText('Cat', { exact: true }).tap();
  await page.getByLabel('Name', { exact: true }).fill('Catherine');
  await page.getByLabel('Name', { exact: true }).press('Enter');
  await open(page, 'Back');
  await open(page, 'Back');
  await open(page, 'Back to the game');
  await page.reload();
  await open(page, 'Settings');
  await open(page, 'New game');
  await expect(seats(page)).toHaveText(['Ann', 'Ben', 'Catherine']);
});
