import { expect, type Page } from '@playwright/test';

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
