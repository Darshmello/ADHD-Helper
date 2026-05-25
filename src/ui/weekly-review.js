// @ts-check
/**
 * @file Weekly Coach Review — check-in form, LLM generate, history.
 */
import { db } from '../storage/db.js';
import { aggregateWeek, DEFAULT_COACH_PROMPT } from '../core/weekly-aggregator.js';
import { substitute } from '../core/prompt-template.js';
import { requestCoachReview } from '../integrations/groq.js';
import { calendarEventsForWeek } from './calendar.js';
import { localDateString } from '../core/dates.js';

const SETTINGS_STORE = 'settings';
const REVIEWS_STORE = 'coach_reviews';
const KEY_GROQ_API = 'groq.apiKey';
const KEY_GROQ_MODEL = 'groq.model';
const KEY_PROMPT = 'coach.promptTemplate';
const KEY_DEV_OVERRIDE = 'coach.devOverride';

const SCALE_FIELDS = [
  { key: 'energy', label: 'Energy', low: 'drained', high: 'wired' },
  { key: 'anxiety', label: 'Anxiety (5 = calm)', low: 'spiking', high: 'calm' },
  { key: 'focus', label: 'Focus', low: 'scattered', high: 'locked in' },
  { key: 'sleep', label: 'Sleep', low: 'awful', high: 'solid' },
];

/**
 * Weekend gate (Sat/Sun). Overridable via `VITE_DEV_WEEKEND_OVERRIDE=1`
 * (env, dev only) **or** the `Always show Weekly Review (testing)` toggle in
 * Settings, which is what's used at runtime.
 *
 * @param {Date} [now]
 * @param {boolean} [devOverride]
 */
export function isCoachReviewAvailable(now = new Date(), devOverride = false) {
  if (devOverride) return true;
  if (import.meta.env.VITE_DEV_WEEKEND_OVERRIDE === '1') return true;
  const day = now.getDay();
  return day === 0 || day === 5 || day === 6;
}

/**
 * @param {HTMLElement} container
 */
export async function renderWeeklyReview(container) {
  const handle = await db();
  const now = new Date();
  const weekEnd = startOfLocalDay(now);

  const [apiRow, modelRow, promptRow, overrideRow, history] = await Promise.all([
    /** @type {Promise<{ value: string } | undefined>} */ (
      handle.get(SETTINGS_STORE, KEY_GROQ_API)
    ),
    /** @type {Promise<{ value: string } | undefined>} */ (
      handle.get(SETTINGS_STORE, KEY_GROQ_MODEL)
    ),
    /** @type {Promise<{ value: string } | undefined>} */ (
      handle.get(SETTINGS_STORE, KEY_PROMPT)
    ),
    /** @type {Promise<{ value: boolean } | undefined>} */ (
      handle.get(SETTINGS_STORE, KEY_DEV_OVERRIDE)
    ),
    /** @type {Promise<Array<{ id: string, createdAt: number, weekEnd: string, output: string }>>} */ (
      handle.query(REVIEWS_STORE)
    ),
  ]);

  const apiKey = apiRow?.value ?? '';
  const model = modelRow?.value ?? 'llama-3.3-70b-versatile';
  const promptTemplate = promptRow?.value ?? DEFAULT_COACH_PROMPT;
  const devOverride = overrideRow?.value === true;
  const available = isCoachReviewAvailable(now, devOverride);

  container.innerHTML = `
    <section class="card weekly-review" aria-labelledby="review-heading">
      <h2 id="review-heading">Weekly Coach Review</h2>
      <p class="review-hint muted">
        Week-by-week ADHD coaching — reviews last week's focus, analyzes your data,
        sets ONE goal for next week. Available Friday–Sunday. Edit the coach
        prompt or model in <a href="#/settings">Settings</a>.
      </p>

      ${
        available
          ? `
        <form class="review-form" novalidate>
          <fieldset class="review-scales">
            <legend>Weekly check-in <span class="muted">(all required)</span></legend>
            ${SCALE_FIELDS.map((f) => renderScale(f)).join('')}
          </fieldset>

          <div class="form-row">
            <label for="brain-dump">Brain dump</label>
            <textarea
              id="brain-dump"
              class="brain-dump"
              rows="4"
              placeholder="What happened this week? What are you dreading next week?"
            ></textarea>
          </div>

          <div class="review-calendar-preview">
            <h3>Calendar this week</h3>
            <ul class="review-calendar-list"><li class="empty">Loading…</li></ul>
          </div>

          <div class="row review-actions">
            <button type="button" class="primary-btn" data-action="generate" disabled>
              Generate Review
            </button>
            <p class="review-status" hidden></p>
          </div>
        </form>

        <div class="review-output" hidden>
          <h3>Coach output</h3>
          <div class="review-markdown"></div>
        </div>
      `
          : `
        <p class="review-gate muted">
          Opens Friday–Sunday. Toggle <strong>Always show Weekly Review (testing)</strong> in <a href="#/settings">Settings → Coach</a> to test anytime.
        </p>
      `
      }

      ${
        !apiKey.trim()
          ? `<p class="muted review-no-key">Add a Groq API key in <a href="#/settings">Settings</a> to generate a review.</p>`
          : ''
      }

      ${
        history.length > 0
          ? `
        <div class="review-history">
          <h3>Past reviews</h3>
          <ul class="review-history-list">
            ${history
              .sort((a, b) => b.createdAt - a.createdAt)
              .slice(0, 5)
              .map(
                (r) => `
              <li>
                <button type="button" class="ghost-btn" data-action="show-review" data-review-id="${escapeAttr(r.id)}">
                  Week ending ${escapeHtml(r.weekEnd)} — ${escapeHtml(new Date(r.createdAt).toLocaleString())}
                </button>
              </li>`
              )
              .join('')}
          </ul>
        </div>
      `
          : ''
      }
    </section>
  `;

  if (!available) return;

  /** @type {Record<string, number | null>} */
  const checkIn = {
    energy: null,
    anxiety: null,
    focus: null,
    sleep: null,
  };

  const form = container.querySelector('.review-form');
  const generateBtn = /** @type {HTMLButtonElement | null} */ (
    container.querySelector('[data-action="generate"]')
  );

  const refreshGenerateState = () => {
    const complete = SCALE_FIELDS.every(
      (f) => typeof checkIn[f.key] === 'number' && checkIn[f.key] !== null
    );
    if (generateBtn) generateBtn.disabled = !complete;
  };

  container.addEventListener('click', async (e) => {
    const btn = /** @type {HTMLElement | null} */ (
      e.target instanceof Element ? e.target.closest('[data-action]') : null
    );
    if (!btn || !container.contains(btn)) return;
    const action = btn.getAttribute('data-action');

    if (action === 'scale') {
      const field = btn.getAttribute('data-field');
      const value = Number(btn.getAttribute('data-value'));
      if (!field || Number.isNaN(value)) return;
      checkIn[field] = value;
      container
        .querySelectorAll(`[data-field="${field}"]`)
        .forEach((el) => el.classList.remove('selected'));
      btn.classList.add('selected');
      refreshGenerateState();
    } else if (action === 'generate') {
      await handleGenerate(container, checkIn, weekEnd, promptTemplate, model, apiKey);
    } else if (action === 'show-review') {
      const id = btn.getAttribute('data-review-id');
      if (!id) return;
      const row = /** @type {{ output: string } | undefined} */ (
        await handle.get(REVIEWS_STORE, id)
      );
      if (!row?.output) return;
      showOutput(container, row.output);
    }
  });

  void form;
  refreshGenerateState();
  void loadCalendarPreview(container, weekEnd);
}

/**
 * @param {HTMLElement} container
 * @param {Date} weekEnd
 */
async function loadCalendarPreview(container, weekEnd) {
  const list = container.querySelector('.review-calendar-list');
  if (!list) return;
  try {
    const events = await calendarEventsForWeek(weekEnd);
    if (events.length === 0) {
      list.innerHTML =
        '<li class="empty">No calendar events this week (or proxy not running).</li>';
      return;
    }
    list.innerHTML = events
      .map((e) => {
        const doneCls = e.completed ? ' event-done' : '';
        const doneMark = e.completed ? ' ✓' : '';
        return `
          <li class="review-calendar-item${doneCls}">
            <span class="event-time">${escapeHtml(e.date)} · ${escapeHtml(e.time)}</span>
            <span class="event-summary">${escapeHtml(e.summary)}${doneMark}</span>
          </li>`;
      })
      .join('');
  } catch (err) {
    list.innerHTML = `<li class="empty">Couldn't load calendar: ${escapeHtml(err instanceof Error ? err.message : 'unknown error')}</li>`;
  }
}

/**
 * @param {{ key: string, label: string, low: string, high: string }} field
 */
function renderScale(field) {
  return `
    <div class="review-scale" data-scale="${escapeAttr(field.key)}">
      <div class="review-scale-header">
        <span class="review-scale-label">${escapeHtml(field.label)}</span>
        <span class="muted review-scale-ends">${escapeHtml(field.low)} → ${escapeHtml(field.high)}</span>
      </div>
      <div class="review-scale-buttons" role="group" aria-label="${escapeAttr(field.label)}">
        ${[1, 2, 3, 4, 5]
          .map(
            (n) => `
          <button type="button" class="scale-btn" data-action="scale" data-field="${escapeAttr(field.key)}" data-value="${n}">${n}</button>`
          )
          .join('')}
      </div>
    </div>`;
}

/**
 * @param {HTMLElement} container
 * @param {Record<string, number | null>} checkIn
 * @param {Date} weekEnd
 * @param {string} promptTemplate
 * @param {string} model
 * @param {string} apiKey
 */
async function handleGenerate(container, checkIn, weekEnd, promptTemplate, model, apiKey) {
  const statusEl = /** @type {HTMLElement} */ (
    container.querySelector('.review-status')
  );
  const generateBtn = /** @type {HTMLButtonElement} */ (
    container.querySelector('[data-action="generate"]')
  );
  const brainDump = /** @type {HTMLTextAreaElement} */ (
    container.querySelector('.brain-dump')
  ).value;

  statusEl.hidden = false;
  statusEl.textContent = 'Building week payload…';
  statusEl.className = 'review-status';
  generateBtn.disabled = true;

  try {
    const handle = await db();
    const [kills, reps, abortedReps, frictionPoints, metricDefs, metricEntries, calendarEvents, allReviews] =
      await Promise.all([
        handle.query('kills'),
        handle.query('reps'),
        handle.query('aborted_reps'),
        handle.query('friction_points'),
        handle.query('daily_metric_defs'),
        handle.query('daily_metric_entries'),
        calendarEventsForWeek(weekEnd),
        handle.query(REVIEWS_STORE),
      ]);

    const payload = aggregateWeek({
      kills: /** @type {import('../core/kills.js').Kill[]} */ (kills),
      reps: /** @type {import('../core/pomodoro.js').Rep[]} */ (reps),
      abortedReps: /** @type {Array<{ date: string, elapsedMs: number }>} */ (abortedReps),
      frictionPoints: /** @type {Array<{ date: string, type: string }>} */ (frictionPoints),
      calendarEvents,
      dailyMetricDefs: /** @type {import('../core/daily-metrics.js').MetricDef[]} */ (metricDefs),
      dailyMetricEntries: /** @type {import('../core/daily-metrics.js').MetricEntry[]} */ (metricEntries),
      checkIn: {
        energy: /** @type {number} */ (checkIn.energy),
        anxiety: /** @type {number} */ (checkIn.anxiety),
        focus: /** @type {number} */ (checkIn.focus),
        sleep: /** @type {number} */ (checkIn.sleep),
      },
      brainDump,
      weekEndDate: weekEnd,
    });

    const weekEndStr = localDateString(weekEnd);
    const coachHistory = priorCoachHistory(
      /** @type {Array<{ weekEnd: string, output: string, createdAt: number }>} */ (
        allReviews
      ),
      weekEndStr
    );

    const promptPayload = {
      week_range: payload.weekRange,
      coach_history:
        coachHistory.length > 0
          ? coachHistory
          : 'No prior reviews — this is Week 1. Propose a foundational ONE focus.',
      kills: payload.kills,
      pomodoros: payload.pomodoros,
      calendar: payload.calendar,
      friction_points: payload.frictionPoints,
      daily_metrics: payload.dailyMetrics,
      check_in: payload.checkIn,
      brain_dump: payload.brainDump,
    };

    const prompt = substitute(promptTemplate, promptPayload);
    statusEl.textContent = 'Calling Groq…';

    const output = await requestCoachReview({ apiKey, model, prompt });

    const review = {
      id: crypto.randomUUID(),
      createdAt: Date.now(),
      weekEnd: localDateString(weekEnd),
      input: { ...payload, checkIn: payload.checkIn, brainDump: payload.brainDump },
      prompt,
      output,
    };
    await handle.put(REVIEWS_STORE, review);

    showOutput(container, output);
    statusEl.textContent = 'Saved.';
    statusEl.className = 'review-status success';
  } catch (err) {
    statusEl.textContent = err instanceof Error ? err.message : 'Generation failed.';
    statusEl.className = 'review-status error';
  } finally {
    generateBtn.disabled = false;
  }
}

/**
 * Prior saved reviews for coach continuity (oldest → newest, max 8).
 *
 * @param {Array<{ weekEnd: string, output: string, createdAt: number }>} reviews
 * @param {string} currentWeekEnd
 * @returns {Array<{ week_ending: string, coach_output: string }>}
 */
function priorCoachHistory(reviews, currentWeekEnd) {
  return reviews
    .filter((r) => r.weekEnd !== currentWeekEnd && r.output?.trim())
    .sort((a, b) => a.createdAt - b.createdAt)
    .slice(-8)
    .map((r) => ({ week_ending: r.weekEnd, coach_output: r.output }));
}

/**
 * @param {HTMLElement} container
 * @param {string} markdown
 */
function showOutput(container, markdown) {
  const panel = /** @type {HTMLElement} */ (container.querySelector('.review-output'));
  const body = /** @type {HTMLElement} */ (container.querySelector('.review-markdown'));
  panel.hidden = false;
  body.textContent = markdown;
}

/**
 * @param {Date} d
 */
function startOfLocalDay(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0, 0);
}

/**
 * @param {unknown} s
 */
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => {
    switch (c) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      case "'":
        return '&#39;';
      default:
        return c;
    }
  });
}

/**
 * @param {unknown} s
 */
function escapeAttr(s) {
  return escapeHtml(s);
}
