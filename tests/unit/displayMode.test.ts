import { describe, expect, it } from 'vitest';
import { displayMode } from '../../src/displayMode';

describe('displayMode', () => {
  it('reports fullscreen when installed with the fullscreen manifest', () => {
    expect(displayMode((query) => query.includes('fullscreen'))).toBe('fullscreen');
  });

  it('falls back to browser in an ordinary tab', () => {
    expect(displayMode(() => false)).toBe('browser');
  });
});
