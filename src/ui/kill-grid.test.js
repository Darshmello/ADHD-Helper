// @vitest-environment happy-dom
// @ts-check
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/** @type {{ dbName: string }} */
const testConfig = { dbName: 'test-ui-kill' };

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
import { renderKillTracker } from './kill-grid.js';
import { MIN_HOLD_MS_REF } from './cue.js';

describe('renderKillTracker smoke', () => {
  beforeEach(() => {
    testConfig.dbName = `ui-kill-${Math.random().toString(36).slice(2)}-${Date.now()}`;
    vi.spyOn(performance, 'now');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('click (80ms+ hold) → today count increments and heatmap cell shades', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);

    await renderKillTracker(container);

    expect(container.querySelector('[data-stat="today"]')?.textContent).toBe(
      '0'
    );

    const btn = /** @type {HTMLButtonElement | null} */ (
      container.querySelector('.kill-btn')
    );
    expect(btn).not.toBeNull();

    vi.mocked(performance.now).mockReturnValue(1000);
    btn?.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, pointerId: 1 })
    );
    vi.mocked(performance.now).mockReturnValue(1000 + MIN_HOLD_MS_REF);
    btn?.dispatchEvent(
      new PointerEvent('pointerup', { bubbles: true, pointerId: 1 })
    );

    // Allow async onKill handler to finish.
    await new Promise((r) => setTimeout(r, 0));

    expect(container.querySelector('[data-stat="today"]')?.textContent).toBe(
      '1'
    );

    const ds = localDate(new Date());
    const cell = container.querySelector(`rect[data-date="${ds}"]`);
    expect(cell?.getAttribute('data-count')).toBe('1');
    expect(Number(cell?.getAttribute('data-bucket'))).toBeGreaterThan(0);

    const store = await db(testConfig.dbName);
    const kills = /** @type {unknown[]} */ (await store.query('kills'));
    expect(kills).toHaveLength(1);

    container.remove();
  });

  it('remove today kill → count drops and record deleted from IndexedDB', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);

    await renderKillTracker(container);

    const btn = /** @type {HTMLButtonElement | null} */ (
      container.querySelector('.kill-btn')
    );

    vi.mocked(performance.now).mockReturnValue(2000);
    btn?.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, pointerId: 1 })
    );
    vi.mocked(performance.now).mockReturnValue(2000 + MIN_HOLD_MS_REF);
    btn?.dispatchEvent(
      new PointerEvent('pointerup', { bubbles: true, pointerId: 1 })
    );
    await new Promise((r) => setTimeout(r, 0));

    expect(container.querySelector('[data-stat="today"]')?.textContent).toBe('1');

    const removeBtn = /** @type {HTMLButtonElement | null} */ (
      container.querySelector('[data-action="delete-kill"]')
    );
    expect(removeBtn).not.toBeNull();
    removeBtn?.click();
    await new Promise((r) => setTimeout(r, 0));

    expect(container.querySelector('[data-stat="today"]')?.textContent).toBe('0');
    expect(container.querySelector('.today-kills-list .empty')).not.toBeNull();

    const store = await db(testConfig.dbName);
    const kills = /** @type {unknown[]} */ (await store.query('kills'));
    expect(kills).toHaveLength(0);

    container.remove();
  });
});

/**
 * @param {Date} d
 */
function localDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
