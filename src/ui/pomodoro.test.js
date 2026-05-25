// @vitest-environment happy-dom
// @ts-check
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/** @type {{ dbName: string }} */
const testConfig = { dbName: 'test-pomo-ui' };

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
import {
  renderPomodoro,
  pomodoroTestHooks,
  circleProgress,
  formatRemainingMs,
} from './pomodoro.js';
import { ANCHOR_QUOTES } from './anchor-quote.js';

describe('pomodoro helpers', () => {
  it('circleProgress returns remaining fraction', () => {
    expect(
      circleProgress({
        phase: 'work',
        id: 'x',
        startedAt: 0,
        phaseStartedAt: 0,
        workMs: 1000,
        breakMs: 500,
        elapsedPhaseMs: 250,
        remainingMs: 750,
        phaseDurationMs: 1000,
        isPhaseComplete: false,
      })
    ).toBe(0.75);
  });

  it('formatRemainingMs renders M:SS', () => {
    expect(formatRemainingMs(125_000)).toBe('2:05');
    expect(formatRemainingMs(1000)).toBe('0:01');
  });
});

describe('renderPomodoro smoke', () => {
  beforeEach(async () => {
    testConfig.dbName = `pomo-ui-${Math.random().toString(36).slice(2)}`;
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    Element.prototype.requestFullscreen = vi.fn().mockResolvedValue(undefined);
    document.exitFullscreen = vi.fn().mockResolvedValue(undefined);

    document.querySelector('.pomodoro-focus')?.remove();

    const store = await db(testConfig.dbName);
    await store.put('settings', { key: 'pomodoro.workMinutes', value: 1 / 60 });
    await store.put('settings', { key: 'pomodoro.breakMinutes', value: 0 });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('start 1s Rep → quote visible → Rep written to IndexedDB', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);

    await renderPomodoro(container);

    const quoteEl = container.querySelector('.pomodoro-anchor-quote');
    expect(quoteEl?.textContent).toMatch(/ready/i);

    /** @type {HTMLButtonElement} */ (
      container.querySelector('[data-action="start"]')
    ).click();

    expect(ANCHOR_QUOTES).toContain(quoteEl?.textContent);

    const focusOverlay = /** @type {HTMLElement} */ (
      document.querySelector('.pomodoro-focus')
    );
    expect(focusOverlay?.hidden).toBe(false);
    expect(focusOverlay?.querySelector('.pomodoro-focus-quote')?.textContent).toBe(
      quoteEl?.textContent
    );

    const hooks = pomodoroTestHooks.get(container);
    expect(hooks?.getSession()).not.toBeNull();

    await new Promise((r) => setTimeout(r, 1100));

    await hooks?.runFrame();
    await hooks?.runFrame();

    expect(hooks?.getSession()).toBeNull();

    const store = await db(testConfig.dbName);
    const reps = /** @type {unknown[]} */ (await store.query('reps'));
    expect(reps).toHaveLength(1);

    container.remove();
  });

  it('abort writes aborted_rep and friction_point', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);

    await renderPomodoro(container);

    /** @type {HTMLButtonElement} */ (
      container.querySelector('[data-action="start"]')
    ).click();

    await new Promise((r) => setTimeout(r, 300));

    /** @type {HTMLButtonElement} */ (
      container.querySelector('[data-action="abort"]')
    ).click();

    const store = await db(testConfig.dbName);
    const aborted = /** @type {unknown[]} */ (
      await store.query('aborted_reps')
    );
    const friction = /** @type {unknown[]} */ (
      await store.query('friction_points')
    );
    expect(aborted).toHaveLength(1);
    expect(friction).toHaveLength(1);

    container.remove();
  });
});
