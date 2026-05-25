// @ts-check
/**
 * @file Pomodoro UI — shrinking circle, rAF polling, DB persistence.
 */
import { db } from '../storage/db.js';
import {
  startRep,
  tickSession,
  finishSession,
  abortSession,
  deepWorkMinutes,
  DEFAULT_CONFIG,
} from '../core/pomodoro.js';
import { ANCHOR_QUOTES, quoteAt, renderAnchorQuote } from './anchor-quote.js';

/** @typedef {import('../core/pomodoro.js').Session} Session */
/** @typedef {import('../core/pomodoro.js').TickedSession} TickedSession */
/** @typedef {import('../core/pomodoro.js').PomodoroConfig} PomodoroConfig */

const SETTINGS = 'settings';
const KEY_WORK = 'pomodoro.workMinutes';
const KEY_BREAK = 'pomodoro.breakMinutes';
const KEY_QUOTES = 'anchor.quotesPool';
const REPS_STORE = 'reps';
const ABORTED_STORE = 'aborted_reps';
const FRICTION_STORE = 'friction_points';

const RADIUS = 80;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const SVG_SIZE = 200;
const CENTER = SVG_SIZE / 2;

const FOCUS_RADIUS = 168;
const FOCUS_CIRCUMFERENCE = 2 * Math.PI * FOCUS_RADIUS;
const FOCUS_SVG_SIZE = 420;
const FOCUS_CENTER = FOCUS_SVG_SIZE / 2;

/**
 * @param {HTMLElement} container
 */
export async function renderPomodoro(container) {
  const handle = await db();
  const config = await loadConfig(handle);
  const quotesPool = await loadQuotesPool(handle);

  container.innerHTML = `
    <section class="card pomodoro-card" aria-labelledby="pomodoro-heading">
      <h2 id="pomodoro-heading">Pomodoro</h2>
      <div class="pomodoro-layout">
        <div class="pomodoro-timer-wrap">
          <svg class="pomodoro-svg" width="${SVG_SIZE}" height="${SVG_SIZE}" viewBox="0 0 ${SVG_SIZE} ${SVG_SIZE}" aria-hidden="true">
            <circle class="pomodoro-ring-bg" cx="${CENTER}" cy="${CENTER}" r="${RADIUS}" />
            <circle
              class="pomodoro-ring-fg"
              cx="${CENTER}"
              cy="${CENTER}"
              r="${RADIUS}"
              stroke-dasharray="${CIRCUMFERENCE}"
              stroke-dashoffset="0"
            />
          </svg>
          <div class="pomodoro-timer-center">
            <span class="pomodoro-time" aria-live="polite">25:00</span>
            <span class="pomodoro-phase-label">Ready</span>
          </div>
        </div>
        <div class="pomodoro-side">
          <p class="pomodoro-anchor-quote idle">Press Start when you are ready.</p>
          <div class="pomodoro-controls">
            <button type="button" class="primary-btn" data-action="start">Start Rep</button>
            <button type="button" class="ghost-btn" data-action="abort" hidden>Abort</button>
            <button type="button" class="ghost-btn" data-action="expand-focus" hidden>Focus mode</button>
          </div>
          <p class="pomodoro-deep-work">Deep work today: <strong data-deep-work>0</strong> min</p>
        </div>
      </div>
    </section>
  `;

  /** @type {HTMLElement | null} */
  let focusOverlay = document.querySelector('.pomodoro-focus');
  if (!focusOverlay) {
    focusOverlay = document.createElement('div');
    focusOverlay.className = 'pomodoro-focus';
    focusOverlay.hidden = true;
    focusOverlay.innerHTML = `
      <div class="pomodoro-focus-toolbar">
        <span class="pomodoro-focus-badge">Focus</span>
        <button type="button" class="ghost-btn" data-action="minimize-focus" title="Minimize — timer keeps running">
          Minimize
        </button>
      </div>
      <div class="pomodoro-focus-body">
        <p class="pomodoro-focus-phase">Deep work</p>
        <div class="pomodoro-focus-timer-wrap">
          <svg class="pomodoro-focus-svg" viewBox="0 0 ${FOCUS_SVG_SIZE} ${FOCUS_SVG_SIZE}" aria-hidden="true">
            <circle class="pomodoro-ring-bg" cx="${FOCUS_CENTER}" cy="${FOCUS_CENTER}" r="${FOCUS_RADIUS}" />
            <circle
              class="pomodoro-ring-fg pomodoro-focus-ring"
              cx="${FOCUS_CENTER}"
              cy="${FOCUS_CENTER}"
              r="${FOCUS_RADIUS}"
              stroke-dasharray="${FOCUS_CIRCUMFERENCE}"
              stroke-dashoffset="0"
            />
          </svg>
          <div class="pomodoro-focus-center">
            <span class="pomodoro-focus-time" aria-live="polite">25:00</span>
          </div>
        </div>
        <blockquote class="pomodoro-focus-quote"></blockquote>
        <button type="button" class="ghost-btn pomodoro-focus-abort" data-action="abort" hidden>Abort Rep</button>
      </div>
    `;
    document.body.appendChild(focusOverlay);
  }

  /** @type {HTMLElement} */
  const focusEl = focusOverlay;

  const ring = /** @type {SVGCircleElement} */ (
    container.querySelector('.pomodoro-ring-fg')
  );
  const timeEl = /** @type {HTMLElement} */ (
    container.querySelector('.pomodoro-time')
  );
  const phaseEl = /** @type {HTMLElement} */ (
    container.querySelector('.pomodoro-phase-label')
  );
  const quoteEl = /** @type {HTMLElement} */ (
    container.querySelector('.pomodoro-anchor-quote')
  );
  const startBtn = /** @type {HTMLButtonElement} */ (
    container.querySelector('[data-action="start"]')
  );
  const abortBtn = /** @type {HTMLButtonElement} */ (
    container.querySelector('[data-action="abort"]')
  );
  const expandBtn = /** @type {HTMLButtonElement} */ (
    container.querySelector('[data-action="expand-focus"]')
  );
  const deepWorkEl = /** @type {HTMLElement} */ (
    container.querySelector('[data-deep-work]')
  );

  const focusRing = /** @type {SVGCircleElement} */ (
    focusEl.querySelector('.pomodoro-focus-ring')
  );
  const focusTimeEl = /** @type {HTMLElement} */ (
    focusEl.querySelector('.pomodoro-focus-time')
  );
  const focusPhaseEl = /** @type {HTMLElement} */ (
    focusEl.querySelector('.pomodoro-focus-phase')
  );
  const focusQuoteEl = /** @type {HTMLElement} */ (
    focusEl.querySelector('.pomodoro-focus-quote')
  );
  const focusAbortBtn = /** @type {HTMLButtonElement} */ (
    focusEl.querySelector('.pomodoro-focus-abort')
  );

  /** @type {Session | null} */
  let session = null;
  /** @type {number | null} */
  let rafId = null;
  /** User minimized focus overlay; timer still runs in compact card. */
  let focusMinimized = false;

  void refreshDeepWork();

  /** @param {Event} e */
  async function onActionClick(e) {
    const target = /** @type {HTMLElement | null} */ (
      e.target instanceof Element ? e.target.closest('[data-action]') : null
    );
    const action = target?.getAttribute('data-action');
    if (!action) return;

    if (action === 'start' && !session) {
      session = startRep(config, new Date());
      focusMinimized = false;
      quoteEl.classList.remove('idle');
      startBtn.disabled = true;
      abortBtn.hidden = false;
      expandBtn.hidden = true;
      focusAbortBtn.hidden = false;
      const ticked = tickSession(session, new Date());
      applyTick(ticked, Date.now());
      enterFocusMode();
      scheduleFrame();
    } else if (action === 'abort' && session?.phase === 'work') {
      await handleAbort();
    } else if (action === 'minimize-focus') {
      minimizeFocusMode();
    } else if (action === 'expand-focus' && session) {
      focusMinimized = false;
      enterFocusMode();
    }
  }

  container.addEventListener('click', onActionClick);
  focusEl.addEventListener('click', onActionClick);

  document.addEventListener('visibilitychange', onVisibility);
  document.addEventListener('fullscreenchange', onFullscreenChange);

  function onVisibility() {
    if (document.visibilityState === 'visible' && session) {
      void runFrame();
    }
  }

  function onFullscreenChange() {
    if (!session) return;
    if (!document.fullscreenElement && !focusMinimized && !focusEl.hidden) {
      minimizeFocusMode();
    }
  }

  function enterFocusMode() {
    focusEl.hidden = false;
    focusEl.setAttribute('aria-hidden', 'false');
    document.body.classList.add('pomodoro-focus-active');
    expandBtn.hidden = true;
    void focusEl.requestFullscreen?.().catch(() => {
      // Overlay still works windowed — e.g. drag to 2nd monitor and maximize.
    });
  }

  function minimizeFocusMode() {
    focusMinimized = true;
    focusEl.hidden = true;
    focusEl.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('pomodoro-focus-active');
    if (session) expandBtn.hidden = false;
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {});
    }
  }

  function exitFocusMode() {
    focusMinimized = false;
    focusEl.hidden = true;
    focusEl.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('pomodoro-focus-active');
    expandBtn.hidden = true;
    focusAbortBtn.hidden = true;
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {});
    }
  }

  function scheduleFrame() {
    stopLoop();
    rafId = requestAnimationFrame(() => void runFrame());
  }

  function stopLoop() {
    if (rafId != null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  async function runFrame() {
    if (!session) return;
    const now = new Date();
    const ticked = tickSession(session, now);
    applyTick(ticked, now.getTime());

    if (ticked.isPhaseComplete) {
      await onPhaseComplete(ticked);
    } else {
      scheduleFrame();
    }
  }

  /**
   * @param {TickedSession} ticked
   * @param {number} nowMs
   */
  function applyTick(ticked, nowMs) {
    const progress = circleProgress(ticked);
    const offset = CIRCUMFERENCE * (1 - progress);
    const focusOffset = FOCUS_CIRCUMFERENCE * (1 - progress);
    const isBreak = ticked.phase === 'break';
    const phaseLabel = isBreak ? 'Break' : 'Deep work';
    const quote = quoteAt(ticked.startedAt, nowMs, quotesPool);
    const time = formatRemainingMs(ticked.remainingMs);

    ring.setAttribute('stroke-dashoffset', String(offset));
    ring.classList.toggle('phase-break', isBreak);
    timeEl.textContent = time;
    phaseEl.textContent = phaseLabel;
    renderAnchorQuote(quoteEl, quote);

    focusRing.setAttribute('stroke-dashoffset', String(focusOffset));
    focusRing.classList.toggle('phase-break', isBreak);
    focusTimeEl.textContent = time;
    focusPhaseEl.textContent = phaseLabel;
    focusQuoteEl.textContent = quote;

    focusAbortBtn.hidden = isBreak;
    abortBtn.hidden = isBreak;
  }

  /**
   * @param {TickedSession} ticked
   */
  async function onPhaseComplete(ticked) {
    if (ticked.phase === 'work') {
      const { rep, nextPhase } = finishSession(ticked, new Date());
      if (rep) await handle.put(REPS_STORE, rep);
      session = nextPhase;
      if (session && !focusMinimized) {
        enterFocusMode();
      }
      if (session) scheduleFrame();
      await refreshDeepWork();
      return;
    }

    finishSession(ticked, new Date());
    session = null;
    showIdle(config);
    await refreshDeepWork();
  }

  async function handleAbort() {
    if (!session || session.phase !== 'work') return;
    const { abortedRep } = abortSession(session, new Date());
    await handle.put(ABORTED_STORE, abortedRep);
    await handle.put(FRICTION_STORE, {
      id: makeId(),
      date: abortedRep.date,
      type: 'aborted-rep',
      loggedAt: abortedRep.abortedAt,
    });
    session = null;
    showIdle(config);
  }

  /**
   * @param {PomodoroConfig} cfg
   */
  function showIdle(cfg) {
    stopLoop();
    exitFocusMode();
    startBtn.disabled = false;
    abortBtn.hidden = true;
    ring.classList.remove('phase-break');
    ring.setAttribute('stroke-dashoffset', '0');
    focusRing.setAttribute('stroke-dashoffset', '0');
    focusRing.classList.remove('phase-break');
    timeEl.textContent = formatRemainingMs(cfg.workMinutes * 60_000);
    phaseEl.textContent = 'Ready';
    quoteEl.classList.add('idle');
    renderAnchorQuote(quoteEl, 'Press Start when you are ready.');
  }

  async function refreshDeepWork() {
    const reps = /** @type {import('../core/pomodoro.js').Rep[]} */ (
      await handle.query(REPS_STORE)
    );
    const today = new Date();
    deepWorkEl.textContent = String(deepWorkMinutes(reps, today, today));
  }

  showIdle(config);

  /** @type {PomodoroTestHooks} */
  const hooks = { runFrame, getSession: () => session };
  pomodoroTestHooks.set(container, hooks);
}

/** @typedef {{ runFrame: () => Promise<void>, getSession: () => Session | null }} PomodoroTestHooks */

/** WeakMap for smoke tests — not used in production UI. */
export const pomodoroTestHooks = new WeakMap();

/**
 * Remaining fraction for the shrinking ring (1 = full, 0 = empty).
 * @param {TickedSession} ticked
 * @returns {number}
 */
export function circleProgress(ticked) {
  if (ticked.phaseDurationMs <= 0) return 0;
  return ticked.remainingMs / ticked.phaseDurationMs;
}

/**
 * @param {number} ms
 * @returns {string}
 */
export function formatRemainingMs(ms) {
  const totalSec = Math.ceil(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * @param {Awaited<ReturnType<typeof db>>} handle
 */
async function loadConfig(handle) {
  const [workRow, breakRow] = await Promise.all([
    /** @type {Promise<{ value: number } | undefined>} */ (
      handle.get(SETTINGS, KEY_WORK)
    ),
    /** @type {Promise<{ value: number } | undefined>} */ (
      handle.get(SETTINGS, KEY_BREAK)
    ),
  ]);
  return {
    workMinutes: workRow?.value ?? DEFAULT_CONFIG.workMinutes,
    breakMinutes: breakRow?.value ?? DEFAULT_CONFIG.breakMinutes,
  };
}

/**
 * @param {Awaited<ReturnType<typeof db>>} handle
 * @returns {Promise<readonly string[]>}
 */
async function loadQuotesPool(handle) {
  const row = /** @type {{ value: string[] } | undefined} */ (
    await handle.get(SETTINGS, KEY_QUOTES)
  );
  if (Array.isArray(row?.value) && row.value.length > 0) {
    return row.value;
  }
  return ANCHOR_QUOTES;
}

/**
 * @returns {string}
 */
function makeId() {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return Math.random().toString(36).slice(2);
}
