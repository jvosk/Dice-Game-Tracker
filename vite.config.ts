import { defineConfig } from 'vitest/config';

// Vite compiles Preact's JSX itself, using the jsx settings in tsconfig.json.
export default defineConfig({
  // Relative URLs, so the build works at a domain root or under /repo-name/.
  base: './',
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  test: { include: ['tests/unit/**/*.test.ts'] },
});
