import { expect, test, type Page } from '@playwright/test';
import { pack } from '../../src/pack';
import { mississippiMarbles } from '../../src/rules';
import { addPlayers, addToGame, noSideways, open, press, seats } from './page';

const saved = (page: Page) => page.getByRole('group', { name: 'Saved players' }).getByRole('button');
const tap = (page: Page, name: string) => saved(page).getByText(name, { exact: true }).tap();
const people = (page: Page) => page.locator('.saved');

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/${name}-${page.viewportSize()!.width}.png`, fullPage: true });

/** Games as they were stored before the player list. */
async function saveOldGames(page: Page, tables: string[][]) {
  const games = tables.map((names, day) => {
    const at = Date.UTC(2026, 11, 1 + day, 20);
    const players = names.map((name, i) => ({ id: `p${i + 1}`, name }));
    const settings = { ...mississippiMarbles, target: 1000 };
    return [`marbles.game.${at}`, pack([{ id: 1, at, type: 'start', players, settings }])] as const;
  });
  await page.goto('/');
  await page.evaluate((games) => games.forEach(([key, game]) => localStorage.setItem(key, game)), games);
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

test('merging two names leaves one, everywhere and for good', async ({ page }) => {
  await saveOldGames(page, OLD);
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
  await expect(page.getByText('This can’t be undone')).toBeVisible();
  await noSideways(page);
  await shot(page, 'people-confirm');
  await open(page, 'Cancel');
  await matches.first().tap();
  await open(page, 'Merge');
  // Joshua has played against Priyanka, so now Josh has too.
  await expect(matches).toHaveCount(0);
  await open(page, 'Back');
  await expect(people(page)).toHaveText(['Ann', 'Ben', 'Cat', 'Josh', 'Maximilian', 'Priyanka']);
  await shot(page, 'people-list');
  await open(page, 'Back');
  await expect(seats(page)).toHaveText(['Josh', 'Ann']);
  await shot(page, 'people-after');
  await open(page, 'History');
  await expect(page.getByText('Josh, Ann, Priyanka')).toBeVisible();
  await shot(page, 'people-history');
  expect(await page.evaluate(() => JSON.stringify(Object.entries(localStorage)))).not.toMatch(/joshua/i);
});

test('merging someone in the game being played updates that game', async ({ page }) => {
  await saveOldGames(page, OLD);
  await tap(page, 'Joshua');
  await tap(page, 'Ann');
  await open(page, 'Start game');
  await press(page, '1');
  await open(page, 'Settings');
  await open(page, 'New game');
  await open(page, 'Edit saved players');
  await people(page).getByText('Maximilian').tap();
  await page.getByRole('group', { name: 'Same person as Maximilian' }).getByText('Joshua').tap();
  await open(page, 'Merge');
  await open(page, 'Back');
  await open(page, 'Back');
  await expect(seats(page)).toHaveText(['Maximilian', 'Ann']);
  await open(page, 'Back to the game');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Maximilian');
  await press(page, 'Bank');
  await page.reload();
  await expect(page.getByTestId('standings')).toContainText('Maximilian');
  await expect(page.getByTestId('standings')).not.toContainText('Joshua');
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

test('a typo corrected during a game leaves no name behind', async ({ page }) => {
  await page.goto('/');
  await addPlayers(page, 'Jsoh', 'Ann');
  await open(page, 'Start game');
  await open(page, 'Settings');
  const jsoh = page.getByLabel('Name of Jsoh');
  await jsoh.fill('Josh');
  await jsoh.press('Enter');
  await expect(page.getByLabel('Name of Josh')).toBeVisible();
  await expect(saved(page)).toHaveCount(0);

  // Removed and typed again, instead of renamed.
  await addPlayers(page, 'Bne');
  await page.getByLabel('Remove Bne').tap();
  await addPlayers(page, 'Ben');
  await expect(saved(page)).toHaveCount(0);

  // An undone name is only forgotten until it is typed again.
  await addPlayers(page, 'Cta');
  await open(page, 'Undo');
  await expect(saved(page)).toHaveCount(0);
  await open(page, 'New game');
  await expect(saved(page)).toHaveText(['Ann', 'Ben', 'Josh']);
});

test('a leftover name can be deleted, or merged with someone from the same game', async ({ page }) => {
  await page.goto('/');
  await addPlayers(page, 'Jsoh', 'Ann');
  await open(page, 'Start game');
  // As an older version left it: replaced by Josh in a new place, but still on the list.
  await addToGame(page, [
    { type: 'addPlayer', player: { id: 'p3', name: 'Josh', person: 'josh' } },
    { type: 'removePlayer', playerId: 'p1' },
  ]);
  await page.evaluate(() => {
    const list = ['Jsoh', 'Ann', 'Josh', 'Asdf'].map((name) => ({ id: name.toLowerCase(), name }));
    localStorage.setItem('marbles.people', JSON.stringify(list));
  });
  await page.reload();
  await open(page, 'Settings');
  await open(page, 'New game');
  await open(page, 'Edit saved players');

  await people(page).getByText('Ann').tap();
  await expect(page.getByRole('button', { name: 'Delete Ann' })).toHaveCount(0);
  await open(page, 'Back');
  await people(page).getByText('Asdf').tap();
  await noSideways(page);
  await shot(page, 'people-delete');
  await open(page, 'Delete Asdf');
  await expect(people(page)).toHaveText(['Ann', 'Josh', 'Jsoh']);
  await people(page).getByText('Josh').tap();
  await page.getByRole('group', { name: 'Same person as Josh' }).getByText('Jsoh').tap();
  await open(page, 'Merge');
  await open(page, 'Back');
  await expect(people(page)).toHaveText(['Ann', 'Josh']);
  await page.reload();
  await expect(saved(page)).toHaveText(['Ann', 'Josh']);
});
