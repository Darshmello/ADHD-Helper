// @ts-check
/**
 * @file Kill Tracker domain. Pure functions only.
 *
 * Design rules (do not violate without an explicit refactor):
 *   - No DOM. No `fetch`. No IndexedDB. No `Date.now()` — clocks are injected
 *     via the `now` argument.
 *   - A Kill's `date` is the local-calendar day (YYYY-MM-DD) at the moment it
 *     was logged. That stays stable even if the user later changes timezones.
 *   - Streak counts distinct local days, not 24-hour windows.
 *   - "Resets at local midnight on a zero-Kill day" — see {@link currentStreak}.
 */

/**
 * @typedef {Object} Kill
 * @property {string} id
 * @property {string} killTypeId
 * @property {string} date         'YYYY-MM-DD' in local time at the moment of logging
 * @property {number} loggedAt     ms since epoch
 */

/**
 * @typedef {Object} KillState
 * @property {Kill[]} kills
 */

/**
 * @typedef {Object} HeatmapEntry
 * @property {string} date
 * @property {number} count
 * @property {0 | 1 | 2 | 3} bucket
 */

/**
 * Append a Kill to the state and return a NEW state. Pure.
 *
 * @param {KillState} state
 * @param {string} killTypeId
 * @param {Date} now
 * @returns {KillState}
 */
export function logKill(state, killTypeId, now) {
  /** @type {Kill} */
  const kill = {
    id: makeId(),
    killTypeId,
    date: localDateString(now),
    loggedAt: now.getTime(),
  };
  return { ...state, kills: [...state.kills, kill] };
}

/**
 * Remove a kill by id. Pure; no-op if id missing.
 * @param {KillState} state
 * @param {string} killId
 * @returns {KillState}
 */
export function removeKill(state, killId) {
  return { kills: state.kills.filter((k) => k.id !== killId) };
}

/**
 * Number of kills logged on a given local date.
 *
 * @param {Kill[]} kills
 * @param {string | Date} date  'YYYY-MM-DD' or a Date (converted using local calendar)
 * @returns {number}
 */
export function dailyCount(kills, date) {
  const target = typeof date === 'string' ? date : localDateString(date);
  let n = 0;
  for (const k of kills) if (k.date === target) n++;
  return n;
}

/**
 * Consecutive local days with at least one Kill, anchored to "now".
 *
 * Grace period: if today (the local date of `now`) has no Kill yet, but
 * yesterday does, the streak still holds at yesterday's count. The streak only
 * resets after a full zero-Kill day completes (i.e. the most recent Kill is
 * two or more local days before `now`).
 *
 * @param {Kill[]} kills
 * @param {Date} now
 * @returns {number}
 */
export function currentStreak(kills, now) {
  if (kills.length === 0) return 0;

  const todayStr = localDateString(now);
  const daysWithKills = uniqueDays(kills);

  // Pick the anchor: today if today has a kill, else yesterday if it has one,
  // else streak is broken.
  let anchor;
  if (daysWithKills.has(todayStr)) {
    anchor = new Date(now);
  } else {
    const yesterday = addDays(now, -1);
    if (daysWithKills.has(localDateString(yesterday))) {
      anchor = yesterday;
    } else {
      return 0;
    }
  }

  let count = 0;
  let cursor = anchor;
  while (daysWithKills.has(localDateString(cursor))) {
    count++;
    cursor = addDays(cursor, -1);
  }
  return count;
}

/**
 * Longest consecutive-days run ever, across all kills.
 *
 * @param {Kill[]} kills
 * @returns {number}
 */
export function bestStreak(kills) {
  if (kills.length === 0) return 0;

  // 'YYYY-MM-DD' strings sort identically lexicographically and chronologically;
  // the explicit comparator is for lint correctness.
  const days = [...uniqueDays(kills)].sort((a, b) => a.localeCompare(b));
  let best = 1;
  let current = 1;
  for (let i = 1; i < days.length; i++) {
    if (isNextLocalDay(days[i - 1], days[i])) {
      current++;
      if (current > best) best = current;
    } else {
      current = 1;
    }
  }
  return best;
}

/**
 * One entry per local day in [fromDate, toDate] inclusive (both ends are
 * snapped to their local calendar day). Counts are the number of kills logged
 * on that day. Buckets follow the PRD:
 *
 *     0       → 0
 *     1, 2    → 1
 *     3..5    → 2
 *     6+      → 3
 *
 * @param {Kill[]} kills
 * @param {Date} fromDate
 * @param {Date} toDate
 * @returns {HeatmapEntry[]}
 */
export function heatmapBuckets(kills, fromDate, toDate) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const k of kills) counts.set(k.date, (counts.get(k.date) ?? 0) + 1);

  /** @type {HeatmapEntry[]} */
  const out = [];
  let cursor = startOfLocalDay(fromDate);
  const end = startOfLocalDay(toDate);
  // Iterate using midday anchor to avoid losing/duplicating days at DST jumps.
  while (cursor.getTime() <= end.getTime()) {
    const ds = localDateString(cursor);
    const count = counts.get(ds) ?? 0;
    out.push({ date: ds, count, bucket: bucketize(count) });
    cursor = addDays(cursor, 1);
  }
  return out;
}

// --- internals -------------------------------------------------------------

/**
 * @param {number} count
 * @returns {0 | 1 | 2 | 3}
 */
function bucketize(count) {
  if (count === 0) return 0;
  if (count <= 2) return 1;
  if (count <= 5) return 2;
  return 3;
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
 * @param {Kill[]} kills
 * @returns {Set<string>}
 */
function uniqueDays(kills) {
  const set = new Set();
  for (const k of kills) set.add(k.date);
  return set;
}

/**
 * Adds `delta` calendar days using local time. Anchors to midday to dodge
 * DST-induced hour shifts that could otherwise round the calendar day off.
 *
 * @param {Date} d
 * @param {number} delta
 * @returns {Date}
 */
function addDays(d, delta) {
  const next = new Date(
    d.getFullYear(),
    d.getMonth(),
    d.getDate() + delta,
    12,
    0,
    0,
    0
  );
  return next;
}

/**
 * @param {Date} d
 * @returns {Date}  midday on the same local calendar day, DST-safe
 */
function startOfLocalDay(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0, 0);
}

/**
 * @param {string} a  'YYYY-MM-DD'
 * @param {string} b  'YYYY-MM-DD'
 * @returns {boolean}
 */
function isNextLocalDay(a, b) {
  const da = parseLocalDateString(a);
  const next = addDays(da, 1);
  return localDateString(next) === b;
}

/**
 * @param {string} s 'YYYY-MM-DD'
 * @returns {Date}
 */
function parseLocalDateString(s) {
  const y = +s.slice(0, 4);
  const m = +s.slice(5, 7) - 1;
  const d = +s.slice(8, 10);
  return new Date(y, m, d, 12, 0, 0, 0);
}

/**
 * Best-available unique id. Falls back to a high-entropy random string when
 * `crypto.randomUUID` isn't present (older test environments).
 * @returns {string}
 */
function makeId() {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return (
    Date.now().toString(36) +
    '-' +
    Math.random().toString(36).slice(2) +
    Math.random().toString(36).slice(2)
  );
}
