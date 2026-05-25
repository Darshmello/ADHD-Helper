// @ts-check
import { describe, it, expect } from 'vitest';
import { quoteAt, ANCHOR_QUOTES, ROTATE_EVERY_MS } from './anchor-quote.js';

describe('quoteAt', () => {
  it('returns the first quote at session start', () => {
    expect(quoteAt(1000, 1000)).toBe(ANCHOR_QUOTES[0]);
  });

  it('rotates to the next quote every 20 seconds', () => {
    expect(quoteAt(0, ROTATE_EVERY_MS)).toBe(ANCHOR_QUOTES[1]);
    expect(quoteAt(0, ROTATE_EVERY_MS * 2)).toBe(ANCHOR_QUOTES[2]);
    expect(quoteAt(0, ROTATE_EVERY_MS * 3)).toBe(ANCHOR_QUOTES[0]);
  });
});
