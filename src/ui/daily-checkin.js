// @ts-check
/**
 * @file Daily Check-in strip — home-screen mood / metric logging.
 */
import { db } from '../storage/db.js';
import {
  seedDefaults,
  listActiveMetrics,
  recordEntry,
  entryFor,
} from '../core/daily-metrics.js';
import { localDateString, addLocalDays } from '../core/dates.js';

/** @typedef {import('../core/daily-metrics.js').MetricDef} MetricDef */
/** @typedef {import('../core/daily-metrics.js').MetricEntry} MetricEntry */

const DEFS_STORE = 'daily_metric_defs';
const ENTRIES_STORE = 'daily_metric_entries';

/**
 * @param {HTMLElement} container
 */
export async function renderDailyCheckin(container) {
  const handle = await db();
  await ensureMetricsSeeded(handle);

  const [definitions, entries] = await Promise.all([
    /** @type {Promise<MetricDef[]>} */ (handle.query(DEFS_STORE)),
    /** @type {Promise<MetricEntry[]>} */ (handle.query(ENTRIES_STORE)),
  ]);

  const now = new Date();
  const today = localDateString(now);
  const yesterday = localDateString(addLocalDays(now, -1));
  const active = listActiveMetrics(definitions);

  container.innerHTML = `
    <section class="card daily-checkin" aria-labelledby="checkin-heading">
      <h2 id="checkin-heading">Daily check-in</h2>
      <p class="daily-checkin-hint muted">One tap. No nag if you skip a day.</p>
      <div class="daily-checkin-metrics">
        ${active.map((m) => renderMetricBlock(m, today, yesterday, entries)).join('')}
      </div>
    </section>
  `;

  /** @type {MetricEntry[]} */
  let localEntries = [...entries];

  container.addEventListener('click', async (e) => {
    const btn = /** @type {HTMLElement | null} */ (
      e.target instanceof Element ? e.target.closest('.metric-value-btn') : null
    );
    if (!btn || !container.contains(btn)) return;

    const metricId = btn.getAttribute('data-metric-id');
    const date = btn.getAttribute('data-date');
    const value = Number(btn.getAttribute('data-value'));
    if (!metricId || !date || Number.isNaN(value)) return;

    const next = recordEntry({ entries: localEntries }, metricId, value, date);
    const entry = next.entries.find(
      (en) => en.metricId === metricId && en.date === date
    );
    if (!entry) return;

    await handle.put(ENTRIES_STORE, entry);
    localEntries = next.entries;
    refreshHighlights(container, localEntries);
  });
}

/**
 * @param {Awaited<ReturnType<typeof db>>} handle
 */
async function ensureMetricsSeeded(handle) {
  const existing = /** @type {MetricDef[]} */ (await handle.query(DEFS_STORE));
  if (existing.length > 0) return;
  for (const def of seedDefaults()) {
    await handle.put(DEFS_STORE, def);
  }
}

/**
 * @param {MetricDef} metric
 * @param {string} today
 * @param {string} yesterday
 * @param {MetricEntry[]} entries
 */
function renderMetricBlock(metric, today, yesterday, entries) {
  return `
    <div class="metric-block" data-metric-id="${escapeAttr(metric.id)}">
      <h3 class="metric-name">${escapeHtml(metric.name)}</h3>
      ${renderDayRow(metric, today, entries, false)}
      ${renderDayRow(metric, yesterday, entries, true)}
    </div>
  `;
}

/**
 * @param {MetricDef} metric
 * @param {string} date
 * @param {MetricEntry[]} entries
 * @param {boolean} retro
 */
function renderDayRow(metric, date, entries, retro) {
  const current = entryFor(entries, metric.id, date);
  const label = retro ? 'Yesterday' : 'Today';
  const buttons = [1, 2, 3, 4, 5]
    .map((v) => {
      const selected = current?.value === v ? ' selected' : '';
      return `<button
        type="button"
        class="metric-value-btn${selected}"
        data-metric-id="${escapeAttr(metric.id)}"
        data-date="${escapeAttr(date)}"
        data-value="${v}"
        aria-label="${escapeAttr(metric.name)} ${v} on ${date}"
        aria-pressed="${current?.value === v ? 'true' : 'false'}"
      >${v}</button>`;
    })
    .join('');

  return `
    <div class="metric-day-row${retro ? ' retro' : ''}" data-date="${escapeAttr(date)}">
      <span class="metric-day-label">${label}</span>
      <div class="metric-scale">
        <span class="metric-endpoint low">${escapeHtml(metric.lowLabel)}</span>
        <div class="metric-buttons" role="group" aria-label="${escapeAttr(metric.name)} ${label}">
          ${buttons}
        </div>
        <span class="metric-endpoint high">${escapeHtml(metric.highLabel)}</span>
      </div>
    </div>
  `;
}

/**
 * @param {HTMLElement} container
 * @param {MetricEntry[]} entries
 */
function refreshHighlights(container, entries) {
  for (const btn of container.querySelectorAll('.metric-value-btn')) {
    const el = /** @type {HTMLButtonElement} */ (btn);
    const metricId = el.getAttribute('data-metric-id');
    const date = el.getAttribute('data-date');
    const value = Number(el.getAttribute('data-value'));
    if (!metricId || !date || Number.isNaN(value)) continue;
    const current = entryFor(entries, metricId, date);
    const selected = current?.value === value;
    el.classList.toggle('selected', selected);
    el.setAttribute('aria-pressed', selected ? 'true' : 'false');
  }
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
