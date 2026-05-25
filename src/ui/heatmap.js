// @ts-check
/**
 * @file GitHub-style SVG heatmap for Kill counts.
 *
 * Year view: 53 columns (weeks Sun→Sat) × 7 rows (days). Cells outside the
 * requested year are blank. Future cells (after `now`) are blank too — you
 * can't see what hasn't happened.
 */
import { heatmapBuckets } from '../core/kills.js';

/** @typedef {import('../core/kills.js').Kill} Kill */
/** @typedef {import('../core/kills.js').HeatmapEntry} HeatmapEntry */

const CELL = 12;
const GAP = 3;
const LEFT_PAD = 30;
const TOP_PAD = 18;
const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const DOW_LABEL_ROWS = { 1: 'Mon', 3: 'Wed', 5: 'Fri' };

/** @type {Record<0|1|2|3, string>} */
const BUCKET_FILL = {
  0: '#1e1e1e',
  1: '#1a4d2e',
  2: '#2d8a4e',
  3: '#5af07a',
};

/**
 * @typedef {Object} HeatmapOptions
 * @property {number} [year]  defaults to current year
 * @property {Date} [now]
 */

/**
 * Render a one-year heatmap into `container`. Returns the SVG element.
 *
 * @param {HTMLElement} container
 * @param {Kill[]} kills
 * @param {HeatmapOptions} [options]
 * @returns {SVGSVGElement}
 */
export function renderHeatmap(container, kills, options = {}) {
  const now = options.now ?? new Date();
  const year = options.year ?? now.getFullYear();

  const yearStart = new Date(year, 0, 1, 12, 0, 0, 0);
  const yearEnd = new Date(year, 11, 31, 12, 0, 0, 0);
  const from = startOfWeek(yearStart);
  const to = endOfWeek(yearEnd);

  const buckets = heatmapBuckets(kills, from, to);
  const byDate = new Map(buckets.map((b) => [b.date, b]));

  const todayStr = localDateString(now);
  const weeks = buildWeekGrid(from, to, (cursor) => {
    if (cursor.getFullYear() !== year) return null;
    const ds = localDateString(cursor);
    if (ds > todayStr) return null;
    return byDate.get(ds) ?? { date: ds, count: 0, bucket: 0 };
  });

  const cols = weeks.length;
  const rows = 7;
  const width = LEFT_PAD + cols * (CELL + GAP) + GAP;
  const height = TOP_PAD + rows * (CELL + GAP) + GAP;

  container.replaceChildren();
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'kill-heatmap');
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `Kill activity for ${year}`);

  drawMonthLabels(svg, weeks, year);
  drawDowLabels(svg);

  for (let col = 0; col < weeks.length; col++) {
    for (let row = 0; row < 7; row++) {
      const entry = weeks[col][row];
      if (!entry) continue;
      const rect = document.createElementNS(
        'http://www.w3.org/2000/svg',
        'rect'
      );
      const x = LEFT_PAD + col * (CELL + GAP);
      const y = TOP_PAD + row * (CELL + GAP);
      rect.setAttribute('x', String(x));
      rect.setAttribute('y', String(y));
      rect.setAttribute('width', String(CELL));
      rect.setAttribute('height', String(CELL));
      rect.setAttribute('rx', '2');
      rect.setAttribute('fill', BUCKET_FILL[entry.bucket]);
      rect.setAttribute('data-date', entry.date);
      rect.setAttribute('data-count', String(entry.count));
      rect.setAttribute('data-bucket', String(entry.bucket));
      const title = document.createElementNS(
        'http://www.w3.org/2000/svg',
        'title'
      );
      title.textContent = `${entry.date}: ${entry.count} kill${
        entry.count === 1 ? '' : 's'
      }`;
      rect.appendChild(title);
      svg.appendChild(rect);
    }
  }

  container.appendChild(svg);
  return svg;
}

/**
 * Years the user has any data for, newest first. Always includes the current
 * year, even when there are no kills yet, so the empty-state heatmap still
 * renders something.
 *
 * @param {Kill[]} kills
 * @param {Date} [now]
 * @returns {number[]}
 */
export function availableYears(kills, now = new Date()) {
  const currentYear = now.getFullYear();
  let minYear = currentYear;
  for (const k of kills) {
    const y = Number(k.date.slice(0, 4));
    if (Number.isFinite(y) && y < minYear) minYear = y;
  }
  /** @type {number[]} */
  const out = [];
  for (let y = currentYear; y >= minYear; y--) out.push(y);
  return out;
}

/**
 * Total kills in a calendar year.
 * @param {Kill[]} kills
 * @param {number} year
 */
export function yearKillTotal(kills, year) {
  const prefix = String(year);
  let n = 0;
  for (const k of kills) if (k.date.startsWith(prefix)) n++;
  return n;
}

// --- internals -------------------------------------------------------------

/**
 * @param {Date} from
 * @param {Date} to
 * @param {(cursor: Date) => HeatmapEntry | null} getEntry
 * @returns {Array<Array<HeatmapEntry | null>>}
 */
function buildWeekGrid(from, to, getEntry) {
  /** @type {Array<Array<HeatmapEntry | null>>} */
  const weeks = [];
  let cursor = new Date(from);
  /** @type {Array<HeatmapEntry | null>} */
  let week = [];

  while (cursor.getTime() <= to.getTime()) {
    week.push(getEntry(cursor));
    if (week.length === 7) {
      weeks.push(week);
      week = [];
    }
    cursor = addLocalDays(cursor, 1);
  }
  if (week.length > 0) {
    while (week.length < 7) week.push(null);
    weeks.push(week);
  }
  return weeks;
}

/**
 * @param {SVGSVGElement} svg
 * @param {Array<Array<HeatmapEntry | null>>} weeks
 * @param {number} year
 */
function drawMonthLabels(svg, weeks, year) {
  /** @type {Set<number>} */
  const monthsLabeled = new Set();
  for (let col = 0; col < weeks.length; col++) {
    const firstInRange = weeks[col].find((e) => e !== null);
    if (!firstInRange) continue;
    const [yStr, mStr] = firstInRange.date.split('-');
    if (Number(yStr) !== year) continue;
    const monthIdx = Number(mStr) - 1;
    if (monthsLabeled.has(monthIdx)) continue;
    monthsLabeled.add(monthIdx);
    const text = document.createElementNS(
      'http://www.w3.org/2000/svg',
      'text'
    );
    text.setAttribute('x', String(LEFT_PAD + col * (CELL + GAP)));
    text.setAttribute('y', '12');
    text.setAttribute('class', 'heatmap-month-label');
    text.textContent = MONTH_LABELS[monthIdx];
    svg.appendChild(text);
  }
}

/**
 * @param {SVGSVGElement} svg
 */
function drawDowLabels(svg) {
  for (const [rowStr, label] of Object.entries(DOW_LABEL_ROWS)) {
    const row = Number(rowStr);
    const text = document.createElementNS(
      'http://www.w3.org/2000/svg',
      'text'
    );
    text.setAttribute('x', '0');
    text.setAttribute(
      'y',
      String(TOP_PAD + row * (CELL + GAP) + CELL - 2)
    );
    text.setAttribute('class', 'heatmap-dow-label');
    text.textContent = label;
    svg.appendChild(text);
  }
}

/**
 * @param {Date} d
 */
function startOfWeek(d) {
  const day = d.getDay();
  return addLocalDays(startOfLocalDay(d), -day);
}

/**
 * @param {Date} d
 */
function endOfWeek(d) {
  const day = d.getDay();
  return addLocalDays(startOfLocalDay(d), 6 - day);
}

/**
 * @param {Date} d
 * @param {number} delta
 */
function addLocalDays(d, delta) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta, 12, 0, 0, 0);
}

/**
 * @param {Date} d
 */
function startOfLocalDay(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0, 0);
}

/**
 * @param {Date} d
 */
function localDateString(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
