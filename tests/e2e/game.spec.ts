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

const open = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).tap();

async function newGame(page: Page) {
  await open(page, 'Settings');
  await open(page, 'New game');
}

/** Types into a field and finishes, as the phone keyboard's Done key does. */
async function set(page: Page, label: string, value: string) {
  await page.getByLabel(label, { exact: true }).fill(value);
  await page.getByLabel(label, { exact: true }).press('Enter');
}

const noSideways = async (page: Page) =>
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);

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
  await newGame(page);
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
  await press(page, '→');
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
  await press(page, '1', 'Bank', '444', '→', '5');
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
  await newGame(page);
  await page.getByRole('button', { name: 'Back to the game' }).tap();
  await expect(page.getByTestId('total')).toHaveText('100');
  await newGame(page);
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

test('the chart draws every line, hides busts and highlights a player', async ({ page }) => {
  await start(page, ['Ann', 'Ben', 'Cat']);
  await open(page, 'Chart');
  await expect(page.getByText('Lines appear as turns finish')).toBeVisible();
  await open(page, 'Back');
  await press(page, '666', '1', 'Bank', '1', '333', 'Bust', 'Straight', 'Bank');
  await press(page, '444', '+die', 'Bank', 'Steal', '1', 'Bank', '222', '+die', 'Bust');
  await press(page, '555', 'Bust');
  await open(page, 'Chart');

  await expect(page.getByTestId('bust')).toHaveCount(2);
  await expect(page.getByTestId('stolen')).toHaveCount(1);
  await expect(page.getByTestId('readout').getByRole('listitem')).toHaveText([
    'Ann700',
    'Ben900',
    'Cat0',
  ]);
  await shot(page, 'chart');
  await page.getByLabel('Show busts').tap();
  await expect(page.getByTestId('bust')).toHaveCount(0);
  await expect(page.getByTestId('stolen')).toHaveCount(1);

  await page.getByRole('button', { name: /^Ben/ }).tap();
  await expect(page.getByTestId('line-Ann')).toHaveClass(/faded/);
  await expect(page.getByTestId('line-Ben')).not.toHaveClass(/faded/);
  await page.getByRole('button', { name: /^Ben/ }).tap();
  await expect(page.getByTestId('line-Ann')).not.toHaveClass(/faded/);
});

test('tapping the chart shows what everyone did that turn', async ({ page }) => {
  await start(page, ['Ann', 'Ben']);
  await press(page, '666', '1', 'Bank', '1', 'Bust', '333', 'Bank', 'Steal', '5', 'Bank');
  await open(page, 'Chart');
  await open(page, 'Earlier turn');
  await expect(page.getByTestId('round')).toHaveText('Turn 2');
  await expect(page.getByTestId('readout').getByRole('listitem')).toHaveText([
    'Ann300 stolen700',
    'Benstole, +350350',
  ]);
  const box = (await page.locator('.plot').boundingBox())!;
  await page.touchscreen.tap(box.x + box.width * 0.33, box.y + box.height / 2);
  await expect(page.getByTestId('round')).toHaveText('Turn 1');
  await expect(page.getByTestId('readout')).toContainText('bust on 100');
  await shot(page, 'chart-turn');
});

test('rule changes apply from the next turn, and Undo reverses them', async ({ page }) => {
  await start(page, ['Ann', 'Ben']);
  await press(page, '1');
  await open(page, 'Settings');
  await expect(page.getByTestId('when')).toContainText('from the next turn');
  await shot(page, 'settings');
  await set(page, 'Single 1', '200');
  await expect(page.getByRole('status')).toHaveText('Single 1: 200');
  await set(page, 'Points to win', '');
  await expect(page.getByLabel('Points to win')).toHaveValue('11000');
  await set(page, 'Points to win', '0');
  await expect(page.getByLabel('Points to win')).toHaveValue('11000');
  await page.getByLabel('Four or more of a kind').selectOption('Fixed values');
  await set(page, 'Four of a kind', '1200');
  await page.getByLabel('Four 2s wipe the score').tap();
  await expect(page.getByLabel('Open again after a wipe')).toHaveCount(0);
  await noSideways(page);
  await open(page, 'Undo');
  await expect(page.getByLabel('Four 2s wipe the score')).toBeChecked();
  await open(page, 'Back');

  await expect(key(page, '1')).toContainText('100');
  await press(page, 'Bank');
  await expect(key(page, '1')).toContainText('200');
  await press(page, '333', '+die');
  await expect(page.getByTestId('total')).toHaveText('1,200');
  await expect(row(page, 'Ann')).toContainText('100');
});

test('players can be renamed, added and removed mid-game', async ({ page }) => {
  await start(page, ['Ann', 'Ben']);
  await press(page, '1');
  await open(page, 'Settings');
  await set(page, 'Name of Ann', 'ben');
  await expect(page.getByRole('alert')).toHaveText('ben is already playing');
  await expect(page.getByLabel('Name of Ann')).toHaveValue('Ann');
  await set(page, 'Name of Ann', 'Annie');
  await page.getByLabel('New player').fill('Cat');
  await open(page, 'Add');
  await expect(page.getByLabel('Name of Cat')).toBeVisible();
  await shot(page, 'players');
  await page.getByLabel('Remove Ben').tap();
  await expect(page.getByRole('status')).toHaveText('Ben removed');
  await open(page, 'Undo');
  await expect(page.getByLabel('Name of Ben')).toBeVisible();
  await page.getByLabel('Remove Ben').tap();
  await page.reload();
  await expect(current(page)).toHaveText('Annie');
  await expect(page.getByTestId('total')).toHaveText('100');
  await press(page, 'Bank');
  await expect(current(page)).toHaveText('Cat');

  // Down to one player ends the game, and Undo brings it back.
  await open(page, 'Settings');
  await page.getByLabel('Remove Cat').tap();
  await expect(page.getByTestId('winner')).toHaveText('Annie wins');
  await open(page, 'Undo');
  await expect(current(page)).toHaveText('Cat');
});

test('no one can join once the final round starts', async ({ page }) => {
  await start(page, ['Ann', 'Ben'], 1_000);
  await press(page, 'Straight', 'Bank');
  await open(page, 'Settings');
  await expect(page.getByText('No one can join once the final round has started.')).toBeVisible();
  await expect(page.getByLabel('New player')).toHaveCount(0);
});

test('house rules carry over to a new game, and can be reset', async ({ page }) => {
  await start(page, ['Ann', 'Ben']);
  await open(page, 'Settings');
  await expect(page.getByRole('button', { name: 'Use standard rules' })).toBeDisabled();
  await set(page, 'Single 5', '75');
  await open(page, 'New game');
  await open(page, 'Game settings');
  await expect(page.getByLabel('Single 5', { exact: true })).toHaveValue('75');
  await open(page, 'Back');
  await page.getByRole('button', { name: 'Start game' }).tap();
  await expect(key(page, '5')).toContainText('75');
  await open(page, 'Settings');
  await open(page, 'Use standard rules');
  await open(page, 'Back');
  await expect(key(page, '5')).toContainText('50');
});

test('a long game with a tiebreak still fits the chart screen', async ({ page }) => {
  const names = ['Annabelle-Josephine X', 'Ben', 'Cat', 'Dan', 'Eve', 'Fay', 'Gus', 'Hal'];
  await start(page, names);
  // Written straight to storage, because tapping this many turns takes too long.
  await page.evaluate(() => {
    const at = localStorage.getItem('marbles.current')!;
    const log = JSON.parse(localStorage.getItem(at)!);
    const add = (body: object) => log.push({ id: log.length + 1, at: 1, ...body });
    const meld = (face: number) => add({ type: 'meld', meld: { kind: 'triple', face } });
    for (let turn = 0; turn < 8 * 19; turn++) {
      const seat = turn % 8;
      const round = Math.floor(turn / 8);
      if ((seat * 3 + round * 5) % 7 < 2 && seat > 1) {
        meld(((turn * 5) % 4) + 3);
        add({ type: 'bust' });
        continue;
      }
      meld(seat < 2 ? 6 : ((turn * 7) % 4) + 3);
      add({ type: 'bank' });
    }
    localStorage.setItem(at, JSON.stringify(log));
  });
  await page.reload();
  await press(page, 'Pass');
  await expect(page.getByTestId('banner')).toBeVisible();
  await press(page, '666', '1', 'Bank', '666', 'Bust');
  await expect(page.getByTestId('winner')).toBeVisible();
  await open(page, 'Score chart');
  await expect(page.getByTestId('round')).toBeInViewport();
  await noSideways(page);
  await shot(page, 'chart-long');
});

const TEN = ['Annabelle-Josephine X', 'Ben', 'Cat', 'Dan', 'Eve', 'Fay', 'Gus', 'Hal', 'Ivy', 'Jo'];

/** Plays whole rounds, straight into storage because tapping them takes too long. */
async function playRounds(page: Page, players: number, rounds: number) {
  await page.evaluate(
    ([players, rounds]) => {
      const at = localStorage.getItem('marbles.current')!;
      const log = JSON.parse(localStorage.getItem(at)!);
      const add = (body: object) => log.push({ id: log.length + 1, at: 1, ...body });
      for (let turn = 0; turn < players! * rounds!; turn++) {
        const face = ((turn * 5 + Math.floor(turn / players!)) % 4) + 3;
        add({ type: 'meld', meld: { kind: 'triple', face } });
        add({ type: (turn * 3) % 7 < 2 ? 'bust' : 'bank' });
      }
      localStorage.setItem(at, JSON.stringify(log));
    },
    [players, rounds],
  );
  await page.reload();
}

for (const count of [3, 5, 6, 10]) {
  test(`the live chart fits under the standings with ${count} players`, async ({ page }) => {
    await start(page, TEN.slice(0, count));
    await playRounds(page, count, 9);
    await press(page, '333', '5');
    await expectFits(page);
    const live = page.getByRole('button', { name: 'Open the score chart' });
    await expect(live.locator('polyline')).toHaveCount(count);
    expect((await live.boundingBox())!.height).toBeGreaterThan(110);
    // Nobody is scrolled out of sight or hidden behind the chart.
    const list = page.getByTestId('standings').getByRole('list');
    expect(await list.evaluate((ul) => ul.scrollHeight - ul.clientHeight)).toBeLessThanOrEqual(0);
    for (const item of await list.getByRole('listitem').all()) {
      await expect(item).toBeInViewport({ ratio: 1 });
    }
    await shot(page, `live-${count}`);
    await live.tap();
    await expect(page.getByRole('heading', { name: 'Score chart' })).toBeVisible();
  });
}

test('the live chart follows each turn, and shows only tied players in a tiebreak', async ({
  page,
}) => {
  await start(page, ['Ann', 'Ben', 'Cat'], 1_000);
  await expect(page.getByText('Lines appear as turns finish')).toBeVisible();
  await expect(page.locator('.live .target')).toHaveCount(0);
  await press(page, 'Straight', 'Bank');
  await expect(page.locator('.live .target')).toHaveCount(1);
  await expect(page.locator('.live circle')).toHaveCount(1);
  await press(page, 'Undo');
  await expect(page.locator('.live circle')).toHaveCount(0);
  await press(page, 'Bank', 'Straight', 'Bank', 'Bust');
  await expect(page.getByTestId('banner')).toBeVisible();
  await expect(page.locator('.live polyline')).toHaveCount(2);
  await expectFits(page);
  await shot(page, 'live-tiebreak');
});

test('a game takes at most ten players', async ({ page }) => {
  await page.goto('/');
  for (let i = 2; i < 10; i++) await page.getByText('Add player').tap();
  await expect(page.getByText('Add player')).toBeDisabled();
  for (const [i, name] of TEN.entries()) await player(page, i + 1).fill(name);
  await page.getByRole('button', { name: 'Start game' }).tap();
  await open(page, 'Settings');
  await expect(page.getByText('A game has at most 10 players.')).toBeVisible();
  await page.getByLabel('Remove Cat').tap();
  await expect(page.getByLabel('New player')).toBeVisible();
});

async function startExact(page: Page, names: string[], target: number, ties = 'Cut-throat') {
  await page.goto('/');
  for (let i = 2; i < names.length; i++) await page.getByText('Add player').tap();
  for (const [i, name] of names.entries()) await player(page, i + 1).fill(name);
  await open(page, 'Game settings');
  await open(page, 'Use Exact target + Welfare');
  await page.getByLabel('Ties').selectOption(ties);
  await set(page, 'Points to win', String(target));
  await open(page, 'Back');
  await page.getByRole('button', { name: 'Start game' }).tap();
}

test('rules can be changed from the setup screen, and survive a reload', async ({ page }) => {
  await page.goto('/');
  await player(page, 1).fill('Ann');
  await player(page, 2).fill('Ben');
  await open(page, 'Game settings');
  await expect(page.getByRole('button', { name: 'Use standard rules' })).toBeDisabled();
  await set(page, 'Single 5', '75');
  await open(page, 'Use Exact target + Welfare');
  await expect(page.getByLabel('Points to win')).toHaveValue('10000');
  await expect(page.getByLabel('Single 5', { exact: true })).toHaveValue('75');
  await expect(page.getByLabel('Four 2s wipe the score')).toBeChecked();
  await expect(page.getByLabel('Opening turns can be stolen')).toHaveCount(0);
  await noSideways(page);
  await shot(page, 'setup-settings');
  await open(page, 'Back to players');
  await expect(player(page, 2)).toHaveValue('Ben');
  await expect(page.getByLabel('Points to win')).toHaveValue('10000');
  await page.reload();
  await expect(page.getByTestId('rules')).toHaveText(
    'Exact + Welfare, 500 to open, no stealing or riding',
  );
  await noSideways(page);
  await shot(page, 'setup-exact');
  await page.getByRole('button', { name: 'Start game' }).tap();
  await expect(page.getByTestId('standings')).toContainText('Exactly 10,000 to win');
  await expect(key(page, '5')).toContainText('75');
});

test('with leftover dice off, the third button is always Next', async ({ page }) => {
  await startExact(page, ['Ann', 'Ben'], 10_000);
  await expect(key(page, '→')).toBeDisabled();
  await press(page, '1', 'Bank');
  await expect(key(page, '→')).toBeDisabled();
  await expect(key(page, 'Steal')).toHaveCount(0);
  await press(page, '1');
  await expect(key(page, '→')).toBeEnabled();
});

test('a bank over the target warns first, then goes to the lowest player', async ({ page }) => {
  await startExact(page, ['Ann', 'Ben', 'Cat'], 1_000);
  await press(page, '666', 'Bank', '333', 'Bank', '1', 'Bank', '555');
  await expect(page.getByTestId('hint')).toHaveText('Over by 100: Cat gets 500');
  await expect(key(page, 'Bank')).toContainText('over by 100');
  await expectFits(page);
  await shot(page, 'over');
  await press(page, 'Bank');
  await expect(page.getByTestId('last')).toHaveText('Ann went over: Cat gets 500');
  await expect(row(page, 'Cat')).toContainText('600');
  await expect(row(page, 'Ann')).toContainText('600');
  await expect(page.locator('.live .gift')).toHaveCount(1);
  await press(page, '1', 'Bank');
  await open(page, 'Chart');
  await expect(page.getByTestId('gift')).toHaveCount(1);
  await expect(page.getByTestId('over')).toHaveCount(1);
  await noSideways(page);
  await shot(page, 'chart-gift');
  await open(page, 'Earlier turn');
  await open(page, 'Earlier turn');
  await expect(page.getByTestId('readout')).toContainText('+100, gift +500');
  await open(page, 'Back');
  await press(page, 'Undo', 'Undo', 'Undo');
  await expect(row(page, 'Cat')).toContainText('100');
});

test('the scorer picks who gets the points when players tie for lowest', async ({ page }) => {
  await startExact(page, TEN, 1_000);
  await press(page, '666', 'Bank', ...TEN.slice(1).map(() => 'Bust'), '555', 'Bank');
  const picker = page.getByRole('region', { name: 'Who gets the points' });
  await expect(picker.getByRole('button')).toHaveCount(10);
  for (const button of await picker.getByRole('button').all()) {
    await expect(button).toBeInViewport({ ratio: 1 });
  }
  await shot(page, 'picker');
  await open(page, 'Cancel');
  await expect(page.getByTestId('total')).toHaveText('500');
  await press(page, 'Bank');
  await open(page, 'Jo');
  await expect(page.getByTestId('last')).toHaveText('Annabelle-Josephine went over: Jo gets 500');
  await press(page, 'Undo');
  await expect(page.getByTestId('total')).toHaveText('500');
  await expect(keypad(page)).toBeVisible();
});

test('landing exactly on the target wins at once', async ({ page }) => {
  await startExact(page, ['Ann', 'Ben', 'Cat'], 500, 'Casual');
  await press(page, '444', 'Bank', '222', 'Bank', '222', 'Bank', '666');
  await expect(page.getByTestId('hint')).toHaveText('Over by 500: Ben and Cat get 300 each and win');
  await press(page, 'Bank');
  await expect(page.getByTestId('winner')).toHaveText('Ben and Cat share the win');
  await open(page, 'Undo');
  await press(page, 'Undo', '1', 'Bank');
  await expect(page.getByTestId('winner')).toHaveText('Ann wins');
});

test('riding leaves both players their points', async ({ page }) => {
  await start(page, ['Ann', 'Ben']);
  await open(page, 'Settings');
  await page.getByLabel('Leftover dice').selectOption('Ride');
  await expect(page.getByLabel('Opening turns can be ridden')).not.toBeChecked();
  await page.getByLabel('Opening turns can be ridden').tap();
  await open(page, 'Back');
  await press(page, '666', 'Bank');
  await expect(page.getByTestId('melds')).toContainText('Can ride 600 from Ann, 3 dice');
  await press(page, 'Ride');
  await expect(page.getByTestId('last')).toHaveText('Ben is riding 600 from Ann');
  await press(page, '1', 'Bank');
  await expect(row(page, 'Ann')).toContainText('600');
  await expect(row(page, 'Ben')).toContainText('700');
});

test('one special combination has its own button; more share a list', async ({ page }) => {
  await start(page, ['Ann', 'Ben']);
  await expect(key(page, '3 pairs')).toContainText('1,500');

  await open(page, 'Settings');
  const points = page.getByLabel('Full house points');
  await expect(points).toBeDisabled();
  await page.getByLabel('Score full house').tap();
  await expect(page.getByRole('status')).toHaveText('Full house: on');
  await set(page, 'Full house points', '1750');
  await page.getByLabel('Score three pairs').tap();
  await open(page, 'Back');
  await expect(key(page, 'Full house')).toContainText('1,750');
  await expectFits(page);
  await shot(page, 'special-one');

  await open(page, 'Settings');
  for (const name of ['three pairs', 'two triples', 'four of a kind + pair']) {
    await page.getByLabel(`Score ${name}`).tap();
  }
  await noSideways(page);
  await page.getByRole('heading', { name: 'Special combinations' }).scrollIntoViewIfNeeded();
  await shot(page, 'special-settings');
  await open(page, 'Back');
  await expectFits(page);
  await shot(page, 'special-button');

  const list = page.getByRole('region', { name: 'Special combinations' });
  await press(page, 'Special');
  await expect(list.getByRole('button')).toHaveText([
    'Three pairs1,500',
    'Two triples2,500',
    'Four of a kind + pair1,500',
    'Full house1,750',
    'Cancel',
  ]);
  for (const button of await list.getByRole('button').all()) {
    await expect(button).toBeInViewport({ ratio: 1 });
  }
  await open(page, 'Cancel');
  await expect(page.getByTestId('total')).toHaveText('0');

  // With five dice left, only the full house fits.
  await press(page, '1', 'Special');
  await expect(list.locator('button:enabled')).toHaveText(['Full house1,750', 'Cancel']);
  await shot(page, 'special-list');
  await list.getByRole('button', { name: 'Full house' }).tap();
  await expect(page.getByTestId('melds')).toHaveText('1Full house');
  await expect(page.getByTestId('last')).toHaveText('Ann kept Full house, +1,750');
  await expect(page.getByTestId('hint')).toContainText('Hot dice');
  await press(page, '1', '1');
  await expect(key(page, 'Special')).toBeDisabled();
});

test('with every special combination off, the button stays but is greyed out', async ({ page }) => {
  await start(page, ['Ann', 'Ben']);
  await open(page, 'Settings');
  await page.getByLabel('Score three pairs').tap();
  await open(page, 'Back');
  await expect(key(page, '3 pairs')).toBeDisabled();
  await expectFits(page);
});

test('the final round can be switched off, and is hidden under an exact target', async ({ page }) => {
  await start(page, ['Ann', 'Ben'], 1_000);
  await open(page, 'Settings');
  await expect(page.getByLabel('Final round')).toBeChecked();
  await page.getByLabel('Target').selectOption('Exact');
  await expect(page.getByLabel('Final round')).toHaveCount(0);
  await expect(page.getByRole('status')).toHaveText('Target: Exact');
  await page.getByLabel('Target').selectOption('Threshold');
  await page.getByLabel('Final round').tap();
  await expect(page.getByLabel('Ties')).toHaveCount(0);
  await noSideways(page);
  await shot(page, 'target-settings');
  await open(page, 'Back');
  // An opening turn can't be stolen, so the second bank is the one that waits.
  await press(page, '1', 'Bank', 'Bust', 'Straight', 'Bank');
  await expect(page.getByTestId('standings')).toContainText('Steal, or Ann wins');
  await expect(key(page, '1')).toBeDisabled();
  await expectFits(page);
  await press(page, 'Steal', 'Bust');
  await expect(page.getByTestId('winner')).toHaveText('Ann wins');
});
