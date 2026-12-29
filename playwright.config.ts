import { defineConfig } from '@playwright/test';

const phone = { isMobile: true, hasTouch: true } as const;

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'test-results',
  forbidOnly: !!process.env.CI,
  use: { baseURL: 'http://localhost:4173', browserName: 'chromium' },
  projects: [
    {
      name: 's21-ultra-384',
      use: { ...phone, viewport: { width: 384, height: 854 }, deviceScaleFactor: 3.75 },
    },
    {
      name: 's21-ultra-412',
      use: { ...phone, viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625 },
    },
  ],
  webServer: {
    command: 'npm run build && npm run preview',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
  },
});
