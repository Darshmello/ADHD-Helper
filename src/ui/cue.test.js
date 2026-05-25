// @ts-check
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { heldLongEnough, MIN_HOLD_MS_REF } from './cue.js';

describe('heldLongEnough', () => {
  beforeEach(() => {
    vi.spyOn(performance, 'now');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns false when hold is shorter than MIN_HOLD_MS', () => {
    vi.mocked(performance.now).mockReturnValue(1000);
    expect(heldLongEnough(1000 - MIN_HOLD_MS_REF + 1)).toBe(false);
  });

  it('returns true when hold equals MIN_HOLD_MS', () => {
    vi.mocked(performance.now).mockReturnValue(1080);
    expect(heldLongEnough(1000)).toBe(true);
  });

  it('returns true when hold exceeds MIN_HOLD_MS', () => {
    vi.mocked(performance.now).mockReturnValue(1200);
    expect(heldLongEnough(1000)).toBe(true);
  });
});
