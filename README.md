# Marbles Tracker

An installable, fullscreen score tracker for Mississippi Marbles.

## Set up

Needs Node.js 24 or later and Git.

```
npm ci
npx playwright install chromium
npm run check
```

## Run

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server at http://localhost:5173 |
| `npm test` | Rules tests |
| `npm run e2e` | Screen tests at 384 x 854 and 412 x 915 |
| `npm run check` | Types, rules tests and screen tests |
| `npm run build` | Production build in `dist/` |

## Publish

In the GitHub repository, set Settings > Pages > Source to "GitHub Actions".
Every push to `main` is then tested and published.
