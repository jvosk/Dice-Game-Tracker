export type DisplayMode = 'fullscreen' | 'standalone' | 'browser';

/** `matches` answers a media query, so this can be tested without a browser. */
export function displayMode(matches: (query: string) => boolean): DisplayMode {
  if (matches('(display-mode: fullscreen)')) return 'fullscreen';
  if (matches('(display-mode: standalone)')) return 'standalone';
  return 'browser';
}
