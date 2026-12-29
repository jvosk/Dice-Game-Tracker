import { expect, test } from '@playwright/test';

test('fits the phone and reads physical numpad keys', async ({ page, viewport }) => {
  await page.goto('/');
  await expect(page.getByTestId('size')).toHaveText(`${viewport!.width} × ${viewport!.height}`);

  await page.keyboard.press('NumpadDecimal');
  await expect(page.getByTestId('key')).toHaveText('NumpadDecimal');

  const overflow = await page.evaluate(() => {
    const root = document.documentElement;
    return [root.scrollWidth - root.clientWidth, root.scrollHeight - root.clientHeight];
  });
  expect(overflow).toEqual([0, 0]);
  await page.screenshot({ path: `test-results/device-check-${viewport!.width}.png` });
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
