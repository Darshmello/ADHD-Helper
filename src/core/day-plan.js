// @ts-check
/**
 * @file Day-Before Plan domain — pure functions only.
 *
 * Model.
 *   A DayPlan is keyed by the local date it APPLIES TO (the *served* day).
 *   The user creates it the evening before that day. `createdAt` carries the
 *   actual creation timestamp so we can show "planned 9pm last night" if
 *   needed.
 *
 * Warning gate.
 *   `needsMorningWarning` triggers only if the user has been planning before
 *   AND nothing was planned for today AND nothing was planned for yesterday.
 *   First-run users never see the warning.
 */

/**
 * @typedef {Object} Target
 * @property {string} text
 * @property {boolean} done
 */

/**
 * @typedef {Object} DayPlan
 * @property {string} date          'YYYY-MM-DD' the plan is for (served day)
 * @property {Target[]} targets
 * @property {string[]} subItems
 * @property {number} createdAt
 */

const PLANNING_HOUR_LOCAL = 18;

/**
 * Empty plan template for a given served date.
 * @param {string | Date} date
 * @param {number} [createdAt]
 * @returns {DayPlan}
 */
export function seedEmptyPlan(date, createdAt = Date.now()) {
  const ds = typeof date === 'string' ? date : localDateString(date);
  return {
    date: ds,
    targets: [
      { text: '', done: false },
      { text: '', done: false },
      { text: '', done: false },
    ],
    subItems: [],
    createdAt,
  };
}

/**
 * @param {DayPlan[]} plans
 * @param {string | Date} date
 * @returns {DayPlan | null}
 */
export function planForDate(plans, date) {
  const ds = typeof date === 'string' ? date : localDateString(date);
  return plans.find((p) => p.date === ds) ?? null;
}

/**
 * After 6pm local. Evening planner is available.
 * @param {Date} now
 * @returns {boolean}
 */
export function isPlanningTime(now) {
  return now.getHours() >= PLANNING_HOUR_LOCAL;
}

/**
 * Local 'YYYY-MM-DD' for tomorrow relative to `now`.
 * @param {Date} now
 * @returns {string}
 */
export function nextPlanDate(now) {
  return localDateString(addLocalDays(now, 1));
}

/**
 * Should the morning warning gate appear?
 *
 * Cases (per ISSUES I-8):
 *  - No plans ever → false (first-run grace).
 *  - Plan exists for today → false.
 *  - No plan for today, but a plan exists for yesterday → false (still recent).
 *  - Otherwise → true.
 *
 * @param {Date} today
 * @param {DayPlan[]} plans
 * @returns {boolean}
 */
export function needsMorningWarning(today, plans) {
  if (plans.length === 0) return false;
  const todayStr = localDateString(today);
  const yesterdayStr = localDateString(addLocalDays(today, -1));
  if (plans.some((p) => p.date === todayStr)) return false;
  if (plans.some((p) => p.date === yesterdayStr)) return false;
  return true;
}

/**
 * Toggle the `done` flag on a target by index. Pure.
 * @param {DayPlan} plan
 * @param {number} index
 * @returns {DayPlan}
 */
export function toggleTarget(plan, index) {
  if (index < 0 || index >= plan.targets.length) return plan;
  return {
    ...plan,
    targets: plan.targets.map((t, i) =>
      i === index ? { ...t, done: !t.done } : t
    ),
  };
}

/**
 * @param {Date} d
 * @returns {string}
 */
function localDateString(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * @param {Date} d
 * @param {number} delta
 * @returns {Date}
 */
function addLocalDays(d, delta) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta, 12, 0, 0, 0);
}
