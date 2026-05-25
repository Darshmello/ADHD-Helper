// @ts-check
/**
 * @file Kill Tracker UI — grid, stats, heatmap wiring.
 */
import { db } from '../storage/db.js';
import { logKill, removeKill, dailyCount, currentStreak, bestStreak } from '../core/kills.js';
import { seedKillTypes, activeKillTypes } from '../core/kill-types.js';
import { renderHeatmap, availableYears, yearKillTotal } from './heatmap.js';
import { heldLongEnough, playKillCue } from './cue.js';
import { localDateString } from '../core/dates.js';

/** @typedef {import('../core/kills.js').Kill} Kill */
/** @typedef {import('../core/kill-types.js').KillType} KillType */

const KILLS_STORE = 'kills';
const TYPES_STORE = 'kill_types';

/**
 * Render the Kill Tracker into `container`.
 * @param {HTMLElement} container
 */
export async function renderKillTracker(container) {
  const handle = await db();
  await ensureKillTypesSeeded(handle);

  const [kills, types] = await Promise.all([
    /** @type {Promise<Kill[]>} */ (handle.query(KILLS_STORE)),
    /** @type {Promise<KillType[]>} */ (handle.query(TYPES_STORE)),
  ]);

  const active = activeKillTypes(types);
  const now = new Date();

  container.innerHTML = `
    <section class="card kill-tracker" aria-labelledby="kill-heading">
      <div class="kill-tracker-header">
        <div>
          <h2 id="kill-heading">Kill the Goblin</h2>
          <p class="kill-quote">Do you hate losing more than you hate the feeling of being uncomfortable?</p>
        </div>
        <div class="kill-stats" aria-live="polite">
          <div class="stat">
            <span class="stat-value" data-stat="today">${dailyCount(kills, now)}</span>
            <span class="stat-label">Today</span>
          </div>
          <div class="stat">
            <span class="stat-value" data-stat="streak">${currentStreak(kills, now)}</span>
            <span class="stat-label">Streak</span>
          </div>
          <div class="stat">
            <span class="stat-value" data-stat="best">${bestStreak(kills)}</span>
            <span class="stat-label">Best</span>
          </div>
        </div>
      </div>

      <div class="kill-grid" role="group" aria-label="Log a kill">
        ${active
          .map(
            (t) => `
          <button
            type="button"
            class="kill-btn"
            data-kill-type="${escapeAttr(t.id)}"
            aria-label="${escapeAttr(t.label)}"
          >
            <span class="kill-glyph" aria-hidden="true">${escapeHtml(t.glyph)}</span>
            <span class="kill-label">${escapeHtml(t.label)}</span>
          </button>`
          )
          .join('')}
      </div>

      <div class="today-kills">
        <h3>Logged today</h3>
        <ul class="today-kills-list" aria-live="polite"></ul>
      </div>

      <div class="heatmap-wrap">
        <div class="heatmap-head">
          <h3>
            <span class="heatmap-total" data-heatmap-total></span>
          </h3>
          <div
            class="heatmap-years"
            role="tablist"
            aria-label="Pick a year"
            data-heatmap-years
          ></div>
        </div>
        <div class="heatmap-scroll">
          <div class="heatmap-container"></div>
        </div>
        <div class="heatmap-legend" aria-hidden="true">
          <span>Less</span>
          <span class="legend-swatch bucket-0"></span>
          <span class="legend-swatch bucket-1"></span>
          <span class="legend-swatch bucket-2"></span>
          <span class="legend-swatch bucket-3"></span>
          <span>More</span>
        </div>
      </div>
    </section>
  `;

  const heatmapEl = /** @type {HTMLElement} */ (
    container.querySelector('.heatmap-container')
  );
  const yearsEl = /** @type {HTMLElement} */ (
    container.querySelector('[data-heatmap-years]')
  );
  const totalEl = /** @type {HTMLElement} */ (
    container.querySelector('[data-heatmap-total]')
  );

  /** @type {Kill[]} */
  let localKills = [...kills];
  let selectedYear = now.getFullYear();

  /**
   * @param {Date} ts
   */
  const paintHeatmap = (ts) => {
    const years = availableYears(localKills, ts);
    if (!years.includes(selectedYear)) selectedYear = years[0];
    renderYearTabs(yearsEl, years, selectedYear, (y) => {
      selectedYear = y;
      paintHeatmap(new Date());
    });
    const total = yearKillTotal(localKills, selectedYear);
    totalEl.textContent = `${total} kill${total === 1 ? '' : 's'} in ${selectedYear}`;
    renderHeatmap(heatmapEl, localKills, { year: selectedYear, now: ts });
  };

  paintHeatmap(now);
  renderTodayKills(container, localKills, active, now);

  bindKillButtons(container, async (killTypeId) => {
    const nowClick = new Date();
    const next = logKill({ kills: localKills }, killTypeId, nowClick);
    const kill = next.kills[next.kills.length - 1];
    await handle.put(KILLS_STORE, kill);
    localKills = next.kills;
    updateStats(container, localKills, nowClick);
    renderTodayKills(container, localKills, active, nowClick);
    paintHeatmap(nowClick);
    playKillCue(container);
  });

  container.addEventListener('click', async (e) => {
    const btn = /** @type {HTMLElement | null} */ (
      e.target instanceof Element ? e.target.closest('[data-action="delete-kill"]') : null
    );
    if (!btn || !container.contains(btn)) return;
    const killId = btn.getAttribute('data-kill-id');
    if (!killId) return;

    const nowClick = new Date();
    const next = removeKill({ kills: localKills }, killId);
    await handle.delete(KILLS_STORE, killId);
    localKills = next.kills;
    updateStats(container, localKills, nowClick);
    renderTodayKills(container, localKills, active, nowClick);
    paintHeatmap(nowClick);
  });
}

/**
 * @param {HTMLElement} container
 * @param {number[]} years
 * @param {number} selected
 * @param {(year: number) => void} onPick
 */
function renderYearTabs(container, years, selected, onPick) {
  container.innerHTML = years
    .map(
      (y) => `
        <button
          type="button"
          class="heatmap-year-tab${y === selected ? ' is-active' : ''}"
          role="tab"
          aria-selected="${y === selected}"
          data-year="${y}"
        >${y}</button>`
    )
    .join('');
  container.querySelectorAll('button[data-year]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const y = Number(btn.getAttribute('data-year'));
      if (Number.isFinite(y) && y !== selected) onPick(y);
    });
  });
}

/**
 * @param {Awaited<ReturnType<typeof db>>} handle
 */
async function ensureKillTypesSeeded(handle) {
  const existing = /** @type {KillType[]} */ (await handle.query(TYPES_STORE));
  if (existing.length > 0) return;
  for (const t of seedKillTypes()) {
    await handle.put(TYPES_STORE, t);
  }
}

/**
 * @param {HTMLElement} container
 * @param {Kill[]} kills
 * @param {Date} now
 */
function updateStats(container, kills, now) {
  const todayEl = container.querySelector('[data-stat="today"]');
  const streakEl = container.querySelector('[data-stat="streak"]');
  const bestEl = container.querySelector('[data-stat="best"]');
  if (todayEl) todayEl.textContent = String(dailyCount(kills, now));
  if (streakEl) streakEl.textContent = String(currentStreak(kills, now));
  if (bestEl) bestEl.textContent = String(bestStreak(kills));
}

/**
 * @param {HTMLElement} container
 * @param {Kill[]} kills
 * @param {KillType[]} types
 * @param {Date} now
 */
function renderTodayKills(container, kills, types, now) {
  const ul = container.querySelector('.today-kills-list');
  if (!ul) return;

  const typeById = new Map(types.map((t) => [t.id, t]));
  const todayStr = localDateString(now);
  const todayKills = kills
    .filter((k) => k.date === todayStr)
    .sort((a, b) => b.loggedAt - a.loggedAt);

  if (todayKills.length === 0) {
    ul.innerHTML = '<li class="empty">Nothing logged yet today.</li>';
    return;
  }

  ul.innerHTML = todayKills
    .map((k) => {
      const type = typeById.get(k.killTypeId);
      const label = type?.label ?? k.killTypeId;
      const time = new Date(k.loggedAt).toLocaleTimeString([], {
        hour: 'numeric',
        minute: '2-digit',
      });
      return `
        <li class="today-kill-item">
          <span class="today-kill-label">${escapeHtml(label)}</span>
          <span class="today-kill-time muted">${escapeHtml(time)}</span>
          <button
            type="button"
            class="ghost-btn today-kill-delete"
            data-action="delete-kill"
            data-kill-id="${escapeAttr(k.id)}"
            aria-label="Remove ${escapeAttr(label)} kill from today"
          >Remove</button>
        </li>`;
    })
    .join('');
}

/**
 * 80ms minimum hold prevents misclicks (PRD F1).
 *
 * @param {HTMLElement} container
 * @param {(killTypeId: string) => void | Promise<void>} onKill
 */
function bindKillButtons(container, onKill) {
  /** @type {Map<HTMLElement, number>} */
  const downAt = new Map();

  container.addEventListener('pointerdown', (e) => {
    const btn = /** @type {HTMLElement | null} */ (
      e.target instanceof Element ? e.target.closest('.kill-btn') : null
    );
    if (!btn || !container.contains(btn)) return;
    downAt.set(btn, performance.now());
  });

  container.addEventListener('pointerup', (e) => {
    const btn = /** @type {HTMLElement | null} */ (
      e.target instanceof Element ? e.target.closest('.kill-btn') : null
    );
    if (!btn || !container.contains(btn)) return;
    const start = downAt.get(btn);
    downAt.delete(btn);
    if (start === undefined || !heldLongEnough(start)) return;
    const typeId = btn.getAttribute('data-kill-type');
    if (!typeId) return;
    void onKill(typeId);
  });

  container.addEventListener('pointercancel', (e) => {
    const btn = /** @type {HTMLElement | null} */ (
      e.target instanceof Element ? e.target.closest('.kill-btn') : null
    );
    if (btn) downAt.delete(btn);
  });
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
