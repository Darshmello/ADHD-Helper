// @vitest-environment happy-dom
// @ts-check
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach } from 'vitest';

/** @type {{ dbName: string }} */
const testConfig = { dbName: 'test-ui-settings' };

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
import { renderSettings } from './settings.js';

describe('renderSettings smoke', () => {
  beforeEach(() => {
    testConfig.dbName = `ui-settings-${Math.random().toString(36).slice(2)}-${Date.now()}`;
  });

  it('changes Pomodoro work minutes → persisted to IndexedDB', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);

    await renderSettings(container);

    const workInput = /** @type {HTMLInputElement} */ (
      container.querySelector('.pomo-work')
    );
    workInput.value = '40';

    const saveBtn = /** @type {HTMLButtonElement} */ (
      container.querySelector('[data-action="pomo-save"]')
    );
    saveBtn.click();

    await vi.waitFor(async () => {
      const store = await db(testConfig.dbName);
      const row = /** @type {{ value: number } | undefined} */ (
        await store.get('settings', 'pomodoro.workMinutes')
      );
      expect(row?.value).toBe(40);
    });

    container.remove();
  });
});
