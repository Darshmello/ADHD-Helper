// @vitest-environment happy-dom
// @ts-check
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/** @type {{ dbName: string }} */
const testConfig = { dbName: 'test-ui-review' };

vi.mock('../storage/db.js', async () => {
  const actual = /** @type {typeof import('../storage/db.js')} */ (
    await vi.importActual('../storage/db.js')
  );
  return {
    ...actual,
    db: (/** @type {string | undefined} */ name) =>
      actual.db(testConfig.dbName || name),
  };
});

vi.mock('../integrations/groq.js', () => ({
  requestCoachReview: vi.fn().mockResolvedValue(
    '## Past Week Analysis\nGood week.\n## Present State\nTired.\n## Future Week Plan\n1. Block deep work\n2. Walk\n3. Sleep'
  ),
}));

vi.mock('./calendar.js', () => ({
  calendarEventsForWeek: vi.fn().mockResolvedValue([
    { date: '2026-05-25', summary: 'Lab', time: '14:00', completed: true },
  ]),
}));

import { db } from '../storage/db.js';
import { renderWeeklyReview, isCoachReviewAvailable } from './weekly-review.js';
import { requestCoachReview } from '../integrations/groq.js';

describe('isCoachReviewAvailable', () => {
  it('opens Friday through Sunday', () => {
    expect(isCoachReviewAvailable(new Date(2026, 4, 29, 12), false)).toBe(true); // Fri
    expect(isCoachReviewAvailable(new Date(2026, 4, 30, 12), false)).toBe(true); // Sat
    expect(isCoachReviewAvailable(new Date(2026, 4, 31, 12), false)).toBe(true); // Sun
    expect(isCoachReviewAvailable(new Date(2026, 4, 28, 12), false)).toBe(false); // Thu
  });
});

describe('renderWeeklyReview smoke', () => {
  beforeEach(() => {
    testConfig.dbName = `ui-review-${Math.random().toString(36).slice(2)}-${Date.now()}`;
    vi.stubEnv('VITE_DEV_WEEKEND_OVERRIDE', '1');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('check-in complete → generate saves coach review', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);

    const store = await db(testConfig.dbName);
    await store.put('settings', { key: 'groq.apiKey', value: 'test-key' });

    await renderWeeklyReview(container);

    for (const field of ['energy', 'anxiety', 'focus', 'sleep']) {
      const btn = container.querySelector(
        `[data-action="scale"][data-field="${field}"][data-value="3"]`
      );
      btn?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    }

    const generateBtn = /** @type {HTMLButtonElement | null} */ (
      container.querySelector('[data-action="generate"]')
    );
    expect(generateBtn?.disabled).toBe(false);

    generateBtn?.click();
    await vi.waitFor(() => {
      expect(requestCoachReview).toHaveBeenCalled();
    });

    const reviews = /** @type {unknown[]} */ (await store.query('coach_reviews'));
    expect(reviews).toHaveLength(1);

    const output = container.querySelector('.review-markdown');
    expect(output?.textContent).toContain('Past Week Analysis');

    container.remove();
  });
});
