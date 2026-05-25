// @ts-check
/**
 * @file Daily Metrics domain — pure functions only.
 *
 * Tracks user-defined daily signals (e.g. Happiness 1–5) for Coach Review
 * correlation. Up to 3 active metrics; entries upsert by (metricId, date).
 */
import { localDateString, addLocalDays } from './dates.js';

/** @typedef {Object} MetricDef
 * @property {string} id
 * @property {string} name
 * @property {string} lowLabel
 * @property {string} highLabel
 * @property {number} position
 * @property {boolean} archived
 * @property {number} createdAt
 */

/** @typedef {Object} MetricEntry
 * @property {string} metricId
 * @property {string} date       'YYYY-MM-DD' local
 * @property {number} value      1–5
 */

/** @typedef {Object} DailyMetricsState
 * @property {MetricEntry[]} entries
 */

const MAX_ACTIVE_METRICS = 3;

/**
 * Default metrics shipped on first run.
 * @param {Date} [now]
 * @returns {MetricDef[]}
 */
export function seedDefaults(now = new Date()) {
  return [
    {
      id: 'happiness',
      name: 'Happiness',
      lowLabel: 'miserable',
      highLabel: 'great',
      position: 0,
      archived: false,
      createdAt: now.getTime(),
    },
  ];
}

/**
 * @param {MetricDef[]} definitions
 * @returns {MetricDef[]}
 */
export function listActiveMetrics(definitions) {
  return definitions
    .filter((d) => !d.archived)
    .sort((a, b) => a.position - b.position);
}

/**
 * @param {MetricDef[]} definitions
 * @returns {boolean}
 */
export function canAddMetric(definitions) {
  return listActiveMetrics(definitions).length < MAX_ACTIVE_METRICS;
}

/**
 * Upsert an entry for metricId + date. Pure; does not mutate input.
 * @param {DailyMetricsState} state
 * @param {string} metricId
 * @param {number} value
 * @param {string} date
 * @returns {DailyMetricsState}
 */
export function recordEntry(state, metricId, value, date) {
  const clamped = clampValue(value);
  const rest = state.entries.filter(
    (e) => !(e.metricId === metricId && e.date === date)
  );
  return {
    entries: [...rest, { metricId, date, value: clamped }],
  };
}

/**
 * @param {MetricEntry[]} entries
 * @param {string} metricId
 * @param {string} date
 * @returns {MetricEntry | null}
 */
export function entryFor(entries, metricId, date) {
  const found = entries.find(
    (e) => e.metricId === metricId && e.date === date
  );
  return found ?? null;
}

/**
 * One slot per local day in [fromDate, toDate] inclusive.
 * Unrecorded days return `value: null` (never 0).
 *
 * @param {MetricEntry[]} entries
 * @param {string} metricId
 * @param {Date} fromDate
 * @param {Date} toDate
 * @returns {Array<{ date: string, value: number | null }>}
 */
export function seriesForRange(entries, metricId, fromDate, toDate) {
  /** @type {Map<string, number>} */
  const byDate = new Map();
  for (const e of entries) {
    if (e.metricId === metricId) byDate.set(e.date, e.value);
  }

  /** @type {Array<{ date: string, value: number | null }>} */
  const out = [];
  let cursor = startOfLocalDay(fromDate);
  const end = startOfLocalDay(toDate);
  while (cursor.getTime() <= end.getTime()) {
    const ds = localDateString(cursor);
    out.push({ date: ds, value: byDate.get(ds) ?? null });
    cursor = addLocalDays(cursor, 1);
  }
  return out;
}

/**
 * @param {number} value
 * @returns {number}
 */
function clampValue(value) {
  return Math.min(5, Math.max(1, Math.round(value)));
}

/**
 * @param {Date} d
 * @returns {Date}
 */
function startOfLocalDay(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0, 0);
}

