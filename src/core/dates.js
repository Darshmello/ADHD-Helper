// @ts-check
/**
 * @file Local-time date helpers used across the app.
 *
 * Why local time?
 *   - Kills/Reps/Metrics are reasoned about per calendar day in the user's
 *     timezone. A "today" string is stable even across short timezone moves.
 *   - We anchor every arithmetic op to local noon to dodge DST hour shifts
 *     that would otherwise round the wrong way at midnight.
 */

/**
 * @param {Date} d
 * @returns {string}  'YYYY-MM-DD' in local calendar terms
 */
export function localDateString(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * @param {Date} d
 * @param {number} delta
 * @returns {Date}  same wall clock day + delta, anchored at local noon
 */
export function addLocalDays(d, delta) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta, 12, 0, 0, 0);
}
