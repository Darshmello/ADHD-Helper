// @vitest-environment happy-dom
// @ts-check
/**
 * Smoke test — tap a value, verify IndexedDB + UI highlight. One path only.
 */
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/** @type {{ dbName: string }} */
const testConfig = { dbName: 'test-checkin-ui' };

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

import { db } from '../storage/db.js';
import { renderDailyCheckin } from './daily-checkin.js';
import { localDateString } from '../core/dates.js';

describe('renderDailyCheckin smoke', () => {
  beforeEach(() => {
    testConfig.dbName = `checkin-${Math.random().toString(36).slice(2)}`;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('seeds Happiness, tap overwrites today, persists to IndexedDB', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);

    await renderDailyCheckin(container);

    expect(container.textContent).toContain('Happiness');

    container
      .querySelector('.metric-day-row:not(.retro) .metric-value-btn[data-value="2"]')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    container
      .querySelector('.metric-day-row:not(.retro) .metric-value-btn[data-value="5"]')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    const store = await db(testConfig.dbName);
    const entries = /** @type {Array<{ value: number }>} */ (
      await store.query('daily_metric_entries')
    );
    expect(entries).toHaveLength(1);
    expect(entries[0].value).toBe(5);

    const today = localDateString(new Date());
    expect(
      container.querySelector(
        `.metric-value-btn.selected[data-date="${today}"][data-value="5"]`
      )
    ).not.toBeNull();

    container.remove();
  });
});
