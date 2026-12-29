import { expect, test, type Page } from '@playwright/test';

const keypad = (page: Page) => page.getByRole('region', { name: 'Scoring' });

/** Finds a scoring button by its label, ignoring the small print under it. */
const key = (page: Page, label: string) =>
  keypad(page)
    .getByRole('button')
    .filter({ has: page.locator(`xpath=self::*[text()="${label}"]`) });

const player = (page: Page, seat: number) => page.getByLabel(`Player ${seat}`, { exact: true });
const row = (page: Page, name: string) => page.getByRole('listitem').filter({ hasText: name });
const current = (page: Page) => page.getByRole('heading', { level: 1 });

async function start(page: Page, names: string[], target?: number) {
  await page.goto('/');
  for (let i = 2; i < names.length; i++) await page.getByText('Add player').tap();
  for (const [i, name] of names.entries()) await player(page, i + 1).fill(name);
  if (target) await page.getByLabel('Points to win').fill(String(target));
  await page.getByRole('button', { name: 'Start game' }).tap();
}

async function press(page: Page, ...labels: string[]) {
  for (const label of labels) await key(page, label).tap();
}

async function expectFits(page: Page) {
  const overflow = await page.evaluate(() => {
    const root = document.documentElement;
    return [root.scrollWidth - root.clientWidth, root.scrollHeight - root.clientHeight];
  });
  expect(overflow).toEqual([0, 0]);
  const buttons = await keypad(page).getByRole('button').all();
  expect(buttons).toHaveLength(15);
  for (const button of buttons) await expect(button).toBeInViewport({ ratio: 1 });
}

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/${name}-${page.viewportSize()!.width}.png` });

test('setup needs two different names, and keeps the seat order', async ({ page }) => {
  await page.goto('/');
  const begin = page.getByRole('button', { name: 'Start game' });
  await expect(begin).toBeDisabled();
  await player(page, 1).fill('Ann');
  await player(page, 2).fill('ann ');
  await expect(page.getByText('Two players have the same name')).toBeVisible();
  await player(page, 2).fill('Ben');
  await page.getByLabel('Move player 2 up').tap();
  await shot(page, 'setup');
  await begin.tap();
  await expect(current(page)).toHaveText('Ben');
  await expect(page.getByTestId('standings')).toContainText('11,000 to win');
});

test('setup keeps what was typed when the page reloads', async ({ page }) => {
  await page.goto('/');
  await player(page, 1).fill('Ann');
  await player(page, 2).fill('Ben');
  await page.getByText('Add player').tap();
  await player(page, 3).fill('Cat');
  await page.getByText('Add player').tap();
  await page.getByLabel('Points to win').fill('5000');
  await page.reload();
  await expect(player(page, 3)).toHaveValue('Cat');
  await expect(player(page, 4)).toHaveValue('');
  await expect(page.getByLabel('Points to win')).toHaveValue('5000');

  // Once the game starts, a reload opens the game.
  await page.getByRole('button', { name: 'Start game' }).tap();
  await page.reload();
  await expect(current(page)).toHaveText('Ann');

  // Mid-game, a reload returns to the unfinished setup, and going back drops it.
  await page.getByRole('button', { name: 'New game' }).tap();
  await player(page, 1).fill('Dan');
  await page.reload();
  await expect(player(page, 1)).toHaveValue('Dan');
  await page.getByRole('button', { name: 'Back to the game' }).tap();
  await expect(current(page)).toHaveText('Ann');
  await page.reload();
  await expect(current(page)).toHaveText('Ann');
});

test('setup is saved before the screen next redraws', async ({ page }) => {
  await page.goto('/');
  const saved = await player(page, 1).evaluate(async (input: HTMLInputElement) => {
    // A page being discarded gets no more frames, so nothing may wait for one.
    window.requestAnimationFrame = () => 0;
    input.value = 'Ann';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve));
    return localStorage.getItem('marbles.setup');
  });
  expect(saved).toContain('Ann');
});

test('scores a turn, banks it and moves on', async ({ page }) => {
  await start(page, ['Ann', 'Ben', 'Cat']);
  for (const label of ['Bank', '+die', 'Steal', 'Undo']) {
    await expect(key(page, label)).toBeDisabled();
  }
  await press(page, '666', '+die');
  await expect(page.getByTestId('total')).toHaveText('1,200');
  await expect(page.getByTestId('dice')).toHaveText('2');
  await expect(page.getByTestId('melds')).toHaveText('6666');
  await expect(key(page, '111')).toBeDisabled();
  await press(page, 'Next');
  await expect(key(page, 'Bank')).toBeDisabled();
  await press(page, '5');
  await shot(page, 'turn');
  await press(page, 'Bank');
  await expect(current(page)).toHaveText('Ben');
  await expect(page.getByTestId('last')).toHaveText('Ann banked 1,250');
  await expect(page.getByTestId('hint')).toContainText('can’t be stolen');
  await expect(key(page, 'Steal')).toBeDisabled();
});

test('steals a bank, and Undo gives it back', async ({ page }) => {
  await start(page, ['Ann', 'Ben']);
  await press(page, '1', 'Bank', '1', 'Bank', '333', 'Bank');
  await expect(key(page, 'Steal')).toContainText('300, 3 dice');
  await shot(page, 'steal');
  await press(page, 'Steal', '5', 'Bank');
  await expect(row(page, 'Ann')).toContainText('100');
  await expect(row(page, 'Ben')).toContainText('450');
  await press(page, 'Undo', 'Undo', 'Undo');
  await expect(row(page, 'Ann')).toContainText('400');
  await expect(row(page, 'Ben')).toContainText('100');
  await expect(page.getByTestId('last')).toHaveText('Undid: Ben stole 300 from Ann');
});

test('four 2s leaves only Bust and Undo', async ({ page }) => {
  await start(page, ['Ann', 'Ben']);
  await press(page, '222', '+die');
  await expect(page.getByTestId('hint')).toContainText('score wiped');
  await expect(keypad(page).locator('button:enabled')).toHaveText(['Undo', 'Bust']);
});

test('reloading mid-turn restores the same state, and Undo still works', async ({ page }) => {
  await start(page, ['Ann', 'Ben']);
  await press(page, '1', 'Bank', '444', 'Next', '5');
  const before = await page.locator('main').innerText();
  await page.reload();
  expect(await page.locator('main').innerText()).toBe(before);
  await press(page, 'Undo', 'Undo', 'Undo', 'Undo');
  await expect(current(page)).toHaveText('Ann');
  await expect(page.getByTestId('total')).toHaveText('100');
});

test('the last bank can be stolen or passed, and Undo reopens the game', async ({ page }) => {
  await start(page, ['Ann', 'Ben'], 1_000);
  await press(page, '1', 'Bank', '1', 'Bank', 'Straight', 'Bank', '5', 'Bank');
  await expect(page.getByTestId('standings')).toContainText('last chance to steal');
  await expect(key(page, 'Bust')).toHaveCount(0);
  await expect(key(page, '111')).toBeDisabled();
  await press(page, 'Pass');
  await expect(page.getByTestId('winner')).toHaveText('Ann wins');
  await shot(page, 'result');
  await page.reload();
  await page.getByRole('button', { name: 'Undo' }).tap();
  await expect(key(page, 'Pass')).toBeEnabled();
});

test('a tie for highest is played off', async ({ page }) => {
  await start(page, ['Ann', 'Ben', 'Cat'], 1_000);
  await press(page, 'Straight', 'Bank');
  await expect(page.getByTestId('standings')).toContainText('Final round');
  await press(page, 'Straight', 'Bank', 'Bust');
  await expect(page.getByTestId('banner')).toContainText('No high score yet');
  await expect(page.getByTestId('standings')).not.toContainText('Cat');
  await press(page, '1', '5', 'Bank');
  await expect(page.getByTestId('banner')).toContainText('Beat 150, held by Ann');
  await press(page, '1');
  await expect(page.getByTestId('header')).toContainText('Needs more than 50');
  await expect(key(page, 'Bank')).toBeDisabled();
  await expectFits(page);
  await shot(page, 'tiebreak');
  await press(page, '1');
  await expect(key(page, 'Bank')).toBeEnabled();
  await press(page, 'Bust');
  await expect(page.getByTestId('winner')).toHaveText('Ann wins');
  await expect(page.getByText('After a tiebreak')).toBeVisible();
});

test('a new game can be cancelled, and keeps the players and the old log', async ({ page }) => {
  await start(page, ['Ann', 'Ben'], 5_000);
  await press(page, '1');
  await page.getByRole('button', { name: 'New game' }).tap();
  await page.getByRole('button', { name: 'Back to the game' }).tap();
  await expect(page.getByTestId('total')).toHaveText('100');
  await page.getByRole('button', { name: 'New game' }).tap();
  await expect(player(page, 2)).toHaveValue('Ben');
  await page.getByRole('button', { name: 'Start game' }).tap();
  await expect(page.getByTestId('total')).toHaveText('0');
  await expect(page.getByTestId('standings')).toContainText('5,000 to win');
  const games = () => Object.keys(localStorage).filter((k) => k.startsWith('marbles.game.'));
  expect(await page.evaluate(games)).toHaveLength(2);
});

test('every button fits with many players, even below an address bar', async ({ page }) => {
  const names = ['Annabelle-Josephine X', 'Ben', 'Cat', 'Dan', 'Eve', 'Fay', 'Gus', 'Hal'];
  await start(page, names);
  await expectFits(page);
  await press(page, ...names.slice(1).map(() => 'Bust'));
  await expect(row(page, 'Hal')).toBeInViewport();
  await shot(page, 'eight-players');
  const { width, height } = page.viewportSize()!;
  await page.setViewportSize({ width, height: height - 150 });
  await expectFits(page);
  await shot(page, 'eight-players-short');
});

test('says so when the phone refuses to save', async ({ page }) => {
  await start(page, ['Ann', 'Ben']);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
  await press(page, '1');
  await expect(page.getByRole('alert')).toContainText('isn’t saving');
  await expect(page.getByTestId('total')).toHaveText('100');
  await expectFits(page);
});

test('the manifest asks for fullscreen and its icons exist', async ({ page, request }) => {
  await page.goto('/');
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest.display).toBe('fullscreen');
  for (const icon of manifest.icons) {
    const response = await request.get(`/${icon.src}`);
    expect(response.headers()['content-type']).toBe('image/png');
  }
});
