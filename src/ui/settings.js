// @ts-check
/**
 * @file Settings screen — Kill Types, Daily Metrics, Pomodoro, Calendar URLs,
 * Groq, Anchor Quotes, Coach Prompt.
 *
 * Single public export: `renderSettings(container)`.
 */
import { db } from '../storage/db.js';
import {
  activeKillTypes,
  makeKillType,
  seedKillTypes,
} from '../core/kill-types.js';
import {
  listActiveMetrics,
  canAddMetric,
  seedDefaults,
} from '../core/daily-metrics.js';
import { DEFAULT_CONFIG } from '../core/pomodoro.js';
import { DEFAULT_COACH_PROMPT } from '../core/weekly-aggregator.js';
import { ANCHOR_QUOTES } from './anchor-quote.js';

/** @typedef {import('../core/kill-types.js').KillType} KillType */
/** @typedef {import('../core/daily-metrics.js').MetricDef} MetricDef */
/** @typedef {import('../core/daily-metrics.js').MetricEntry} MetricEntry */

const SETTINGS_STORE = 'settings';
const KT_STORE = 'kill_types';
const DM_DEFS_STORE = 'daily_metric_defs';
const DM_ENTRIES_STORE = 'daily_metric_entries';

const KEY_WORK = 'pomodoro.workMinutes';
const KEY_BREAK = 'pomodoro.breakMinutes';
const KEY_EMBED = 'calendar.embedUrl';
const KEY_ICS = 'calendar.icsUrl';
const KEY_IGNORED = 'calendar.ignoredSummaries';
const KEY_GROQ_API = 'groq.apiKey';
const KEY_GROQ_MODEL = 'groq.model';
const KEY_PROMPT = 'coach.promptTemplate';
const KEY_QUOTES = 'anchor.quotesPool';
const KEY_DEV_OVERRIDE = 'coach.devOverride';

const EMBED_URL_PATTERN = /^https:\/\/calendar\.google\.com\/calendar\/embed\?/;
const ICS_URL_PATTERN =
  /^https:\/\/calendar\.google\.com\/calendar\/ical\/[^\/?#]+\/[^\/?#]+\/basic\.ics$/;

/**
 * @param {HTMLElement} container
 */
export async function renderSettings(container) {
  const handle = await db();

  const [
    killTypes,
    metricDefs,
    metricEntries,
    workRow,
    breakRow,
    embedRow,
    icsRow,
    ignoredRow,
    keyRow,
    modelRow,
    promptRow,
    quotesRow,
    overrideRow,
  ] = await Promise.all([
    /** @type {Promise<KillType[]>} */ (handle.query(KT_STORE)),
    /** @type {Promise<MetricDef[]>} */ (handle.query(DM_DEFS_STORE)),
    /** @type {Promise<MetricEntry[]>} */ (handle.query(DM_ENTRIES_STORE)),
    /** @type {Promise<{ value: number } | undefined>} */ (
      handle.get(SETTINGS_STORE, KEY_WORK)
    ),
    /** @type {Promise<{ value: number } | undefined>} */ (
      handle.get(SETTINGS_STORE, KEY_BREAK)
    ),
    /** @type {Promise<{ value: string } | undefined>} */ (
      handle.get(SETTINGS_STORE, KEY_EMBED)
    ),
    /** @type {Promise<{ value: string } | undefined>} */ (
      handle.get(SETTINGS_STORE, KEY_ICS)
    ),
    /** @type {Promise<{ value: string[] } | undefined>} */ (
      handle.get(SETTINGS_STORE, KEY_IGNORED)
    ),
    /** @type {Promise<{ value: string } | undefined>} */ (
      handle.get(SETTINGS_STORE, KEY_GROQ_API)
    ),
    /** @type {Promise<{ value: string } | undefined>} */ (
      handle.get(SETTINGS_STORE, KEY_GROQ_MODEL)
    ),
    /** @type {Promise<{ value: string } | undefined>} */ (
      handle.get(SETTINGS_STORE, KEY_PROMPT)
    ),
    /** @type {Promise<{ value: string[] } | undefined>} */ (
      handle.get(SETTINGS_STORE, KEY_QUOTES)
    ),
    /** @type {Promise<{ value: boolean } | undefined>} */ (
      handle.get(SETTINGS_STORE, KEY_DEV_OVERRIDE)
    ),
  ]);

  const workMinutes = workRow?.value ?? DEFAULT_CONFIG.workMinutes;
  const breakMinutes = breakRow?.value ?? DEFAULT_CONFIG.breakMinutes;
  const embedUrl = embedRow?.value ?? '';
  const icsUrl = icsRow?.value ?? '';
  const ignoredSummaries = ignoredRow?.value ?? [];
  const apiKey = keyRow?.value ?? '';
  const model = modelRow?.value ?? 'llama-3.3-70b-versatile';
  const promptTemplate = promptRow?.value ?? DEFAULT_COACH_PROMPT;
  const quotesPool = quotesRow?.value ?? [...ANCHOR_QUOTES];
  const devOverride = overrideRow?.value === true;

  if (killTypes.length === 0) {
    for (const kt of seedKillTypes()) await handle.put(KT_STORE, kt);
  }
  if (metricDefs.length === 0) {
    for (const m of seedDefaults()) await handle.put(DM_DEFS_STORE, m);
  }

  const ktNow = /** @type {KillType[]} */ (await handle.query(KT_STORE));
  const dmNow = /** @type {MetricDef[]} */ (await handle.query(DM_DEFS_STORE));

  container.innerHTML = `
    <section class="settings-page">
      <header class="settings-header">
        <h1>Settings</h1>
        <p class="muted">Everything lives in your browser. Nothing leaves except the iCal proxy and Groq calls.</p>
      </header>

      ${renderKillTypesSection(ktNow)}
      ${renderMetricsSection(dmNow, metricEntries)}
      ${renderPomodoroSection(workMinutes, breakMinutes)}
      ${renderCalendarSection(embedUrl, icsUrl, ignoredSummaries)}
      ${renderGroqSection(apiKey, model, devOverride)}
      ${renderQuotesSection(quotesPool)}
      ${renderPromptSection(promptTemplate)}
    </section>
  `;

  bindKillTypes(container, handle);
  bindMetrics(container, handle);
  bindPomodoro(container, handle);
  bindCalendar(container, handle);
  bindGroq(container, handle);
  bindQuotes(container, handle);
  bindPrompt(container, handle);
}

// ─── Kill Types ─────────────────────────────────────────────────────────────

/**
 * @param {KillType[]} types
 */
function renderKillTypesSection(types) {
  const active = activeKillTypes(types);
  const archived = types
    .filter((t) => t.archived)
    .sort((a, b) => a.position - b.position);

  return `
    <section class="card settings-section" data-section="kill-types">
      <h2>Kill Types</h2>
      <p class="muted">Buttons in the home grid. Hold for 80ms to log.</p>
      <ul class="kill-type-list">
        ${active
          .map(
            (t) => `
          <li class="kill-type-row" data-id="${escapeAttr(t.id)}">
            <input class="kt-glyph" type="text" maxlength="2" value="${escapeAttr(t.glyph)}" aria-label="Glyph" />
            <input class="kt-label" type="text" value="${escapeAttr(t.label)}" aria-label="Label" />
            <button class="ghost-btn" data-action="kt-save">Save</button>
            <button class="ghost-btn" data-action="kt-archive">Archive</button>
          </li>`
          )
          .join('')}
      </ul>

      <div class="form-row kill-type-add">
        <label>Add Kill Type
          <div class="row">
            <input class="kt-new-glyph" type="text" maxlength="2" placeholder="🗡️" />
            <input class="kt-new-label" type="text" placeholder="New label" />
            <button class="primary-btn" data-action="kt-add">Add</button>
          </div>
        </label>
      </div>

      ${
        archived.length > 0
          ? `<details class="archived-list">
              <summary>Archived (${archived.length})</summary>
              <ul class="kill-type-list">
                ${archived
                  .map(
                    (t) => `
                  <li class="kill-type-row" data-id="${escapeAttr(t.id)}">
                    <span>${escapeHtml(t.glyph)} ${escapeHtml(t.label)}</span>
                    <button class="ghost-btn" data-action="kt-restore">Restore</button>
                  </li>`
                  )
                  .join('')}
              </ul>
            </details>`
          : ''
      }
    </section>
  `;
}

/**
 * @param {HTMLElement} root
 * @param {Awaited<ReturnType<typeof db>>} handle
 */
function bindKillTypes(root, handle) {
  const section = root.querySelector('[data-section="kill-types"]');
  if (!section) return;

  section.addEventListener('click', async (e) => {
    const btn = /** @type {HTMLElement | null} */ (
      e.target instanceof Element ? e.target.closest('[data-action]') : null
    );
    if (!btn) return;
    const action = btn.getAttribute('data-action');
    const row = btn.closest('.kill-type-row');
    const id = row?.getAttribute('data-id');

    if (action === 'kt-add') {
      const glyphEl = /** @type {HTMLInputElement | null} */ (
        section.querySelector('.kt-new-glyph')
      );
      const labelEl = /** @type {HTMLInputElement | null} */ (
        section.querySelector('.kt-new-label')
      );
      const label = labelEl?.value.trim() ?? '';
      if (!label) return;
      const existing = /** @type {KillType[]} */ (await handle.query(KT_STORE));
      const next = makeKillType(existing, {
        label,
        glyph: glyphEl?.value || '🗡️',
      });
      await handle.put(KT_STORE, next);
      await renderSettings(/** @type {HTMLElement} */ (root));
    } else if (action === 'kt-save' && id) {
      const glyph = /** @type {HTMLInputElement} */ (
        row?.querySelector('.kt-glyph')
      ).value;
      const label = /** @type {HTMLInputElement} */ (
        row?.querySelector('.kt-label')
      ).value;
      const existing = /** @type {KillType | undefined} */ (
        await handle.get(KT_STORE, id)
      );
      if (!existing) return;
      await handle.put(KT_STORE, { ...existing, glyph, label });
    } else if (action === 'kt-archive' && id) {
      const existing = /** @type {KillType | undefined} */ (
        await handle.get(KT_STORE, id)
      );
      if (!existing) return;
      await handle.put(KT_STORE, { ...existing, archived: true });
      await renderSettings(/** @type {HTMLElement} */ (root));
    } else if (action === 'kt-restore' && id) {
      const existing = /** @type {KillType | undefined} */ (
        await handle.get(KT_STORE, id)
      );
      if (!existing) return;
      await handle.put(KT_STORE, { ...existing, archived: false });
      await renderSettings(/** @type {HTMLElement} */ (root));
    }
  });
}

// ─── Daily Metrics ───────────────────────────────────────────────────────────

/**
 * @param {MetricDef[]} defs
 * @param {MetricEntry[]} entries
 */
function renderMetricsSection(defs, entries) {
  const active = listActiveMetrics(defs);
  const archived = defs
    .filter((d) => d.archived)
    .sort((a, b) => a.position - b.position);
  const atCap = !canAddMetric(defs);

  return `
    <section class="card settings-section" data-section="metrics">
      <h2>Daily Metrics</h2>
      <p class="muted">Up to 3 active. Numeric 1–5. Feeds the Coach review.</p>
      <ul class="metric-def-list">
        ${active
          .map(
            (m) => `
          <li class="metric-def-row" data-id="${escapeAttr(m.id)}">
            <input class="m-name" type="text" value="${escapeAttr(m.name)}" aria-label="Name" />
            <input class="m-low" type="text" value="${escapeAttr(m.lowLabel)}" aria-label="Low label" placeholder="low" />
            <input class="m-high" type="text" value="${escapeAttr(m.highLabel)}" aria-label="High label" placeholder="high" />
            <button class="ghost-btn" data-action="m-save">Save</button>
            <button class="ghost-btn" data-action="m-archive">Archive</button>
          </li>`
          )
          .join('')}
      </ul>

      <div class="form-row metric-add">
        <label>Add Metric
          <div class="row">
            <input class="m-new-name" type="text" placeholder="e.g. Anxiety" ${atCap ? 'disabled' : ''} />
            <input class="m-new-low" type="text" placeholder="low" ${atCap ? 'disabled' : ''} />
            <input class="m-new-high" type="text" placeholder="high" ${atCap ? 'disabled' : ''} />
            <button class="primary-btn" data-action="m-add" ${atCap ? 'disabled title="Cap reached — archive one first."' : ''}>Add</button>
          </div>
        </label>
      </div>

      ${
        archived.length > 0
          ? `<details class="archived-list">
              <summary>Archived (${archived.length})</summary>
              <ul class="metric-def-list">
                ${archived
                  .map((m) => {
                    const days = daysSinceLastEntry(entries, m.id);
                    const lastTxt =
                      days === null
                        ? 'never logged'
                        : days === 0
                          ? 'logged today'
                          : `last logged ${days} day${days === 1 ? '' : 's'} ago`;
                    return `
                      <li class="metric-def-row archived" data-id="${escapeAttr(m.id)}">
                        <span>${escapeHtml(m.name)}</span>
                        <span class="muted">${lastTxt}</span>
                        <button class="ghost-btn" data-action="m-restore" ${atCap ? 'disabled title="Cap reached — archive one first."' : ''}>Restore</button>
                      </li>`;
                  })
                  .join('')}
              </ul>
            </details>`
          : ''
      }
    </section>
  `;
}

/**
 * @param {MetricEntry[]} entries
 * @param {string} metricId
 * @returns {number | null}
 */
function daysSinceLastEntry(entries, metricId) {
  const ours = entries.filter((e) => e.metricId === metricId);
  if (ours.length === 0) return null;
  const latest = ours
    .map((e) => e.date)
    .sort((a, b) => b.localeCompare(a))[0];
  const [y, m, d] = latest.split('-').map(Number);
  const then = new Date(y, m - 1, d, 12, 0, 0, 0);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0, 0);
  return Math.max(0, Math.round((today.getTime() - then.getTime()) / 86_400_000));
}

/**
 * @param {HTMLElement} root
 * @param {Awaited<ReturnType<typeof db>>} handle
 */
function bindMetrics(root, handle) {
  const section = root.querySelector('[data-section="metrics"]');
  if (!section) return;

  section.addEventListener('click', async (e) => {
    const btn = /** @type {HTMLElement | null} */ (
      e.target instanceof Element ? e.target.closest('[data-action]') : null
    );
    if (!btn) return;
    const action = btn.getAttribute('data-action');
    const row = btn.closest('.metric-def-row');
    const id = row?.getAttribute('data-id');

    if (action === 'm-add') {
      const name = /** @type {HTMLInputElement | null} */ (
        section.querySelector('.m-new-name')
      )?.value.trim();
      const low = /** @type {HTMLInputElement | null} */ (
        section.querySelector('.m-new-low')
      )?.value.trim();
      const high = /** @type {HTMLInputElement | null} */ (
        section.querySelector('.m-new-high')
      )?.value.trim();
      if (!name) return;
      const existing = /** @type {MetricDef[]} */ (
        await handle.query(DM_DEFS_STORE)
      );
      if (!canAddMetric(existing)) return;
      const maxPos = existing.reduce(
        (acc, m) => (m.position > acc ? m.position : acc),
        -1
      );
      const newDef = {
        id: slugify(name) || `metric-${Date.now()}`,
        name,
        lowLabel: low || 'low',
        highLabel: high || 'high',
        position: maxPos + 1,
        archived: false,
        createdAt: Date.now(),
      };
      await handle.put(DM_DEFS_STORE, newDef);
      await renderSettings(/** @type {HTMLElement} */ (root));
    } else if (action === 'm-save' && id) {
      const name = /** @type {HTMLInputElement} */ (
        row?.querySelector('.m-name')
      ).value;
      const lowLabel = /** @type {HTMLInputElement} */ (
        row?.querySelector('.m-low')
      ).value;
      const highLabel = /** @type {HTMLInputElement} */ (
        row?.querySelector('.m-high')
      ).value;
      const existing = /** @type {MetricDef | undefined} */ (
        await handle.get(DM_DEFS_STORE, id)
      );
      if (!existing) return;
      await handle.put(DM_DEFS_STORE, { ...existing, name, lowLabel, highLabel });
    } else if (action === 'm-archive' && id) {
      const existing = /** @type {MetricDef | undefined} */ (
        await handle.get(DM_DEFS_STORE, id)
      );
      if (!existing) return;
      await handle.put(DM_DEFS_STORE, { ...existing, archived: true });
      await renderSettings(/** @type {HTMLElement} */ (root));
    } else if (action === 'm-restore' && id) {
      const allDefs = /** @type {MetricDef[]} */ (
        await handle.query(DM_DEFS_STORE)
      );
      if (!canAddMetric(allDefs)) return;
      const existing = allDefs.find((m) => m.id === id);
      if (!existing) return;
      await handle.put(DM_DEFS_STORE, { ...existing, archived: false });
      await renderSettings(/** @type {HTMLElement} */ (root));
    }
  });
}

// ─── Pomodoro ───────────────────────────────────────────────────────────────

/**
 * @param {number} workMinutes
 * @param {number} breakMinutes
 */
function renderPomodoroSection(workMinutes, breakMinutes) {
  return `
    <section class="card settings-section" data-section="pomodoro">
      <h2>Pomodoro defaults</h2>
      <div class="row">
        <label>Work (min)
          <input class="pomo-work" type="number" min="1" max="120" value="${workMinutes}" />
        </label>
        <label>Break (min)
          <input class="pomo-break" type="number" min="0" max="60" value="${breakMinutes}" />
        </label>
        <button class="primary-btn" data-action="pomo-save">Save</button>
        <p class="pomo-status" hidden></p>
      </div>
    </section>
  `;
}

/**
 * @param {HTMLElement} root
 * @param {Awaited<ReturnType<typeof db>>} handle
 */
function bindPomodoro(root, handle) {
  const section = root.querySelector('[data-section="pomodoro"]');
  if (!section) return;

  section.addEventListener('click', async (e) => {
    const btn = /** @type {HTMLElement | null} */ (
      e.target instanceof Element ? e.target.closest('[data-action="pomo-save"]') : null
    );
    if (!btn) return;
    const work = Math.max(
      1,
      Number(
        /** @type {HTMLInputElement} */ (section.querySelector('.pomo-work')).value
      ) || DEFAULT_CONFIG.workMinutes
    );
    const brk = Math.max(
      0,
      Number(
        /** @type {HTMLInputElement} */ (section.querySelector('.pomo-break')).value
      ) || DEFAULT_CONFIG.breakMinutes
    );
    await handle.put(SETTINGS_STORE, { key: KEY_WORK, value: work });
    await handle.put(SETTINGS_STORE, { key: KEY_BREAK, value: brk });
    showInlineStatus(section, '.pomo-status', 'Saved.', false);
  });
}

// ─── Calendar ───────────────────────────────────────────────────────────────

/**
 * @param {string} embedUrl
 * @param {string} icsUrl
 * @param {string[]} ignored
 */
function renderCalendarSection(embedUrl, icsUrl, ignored) {
  return `
    <section class="card settings-section" data-section="calendar">
      <h2>Calendar</h2>
      <div class="form-row">
        <label>Embed URL <span class="muted">(iframe src)</span>
          <input class="cal-embed" type="url" value="${escapeAttr(embedUrl)}" placeholder="https://calendar.google.com/calendar/embed?src=..." />
        </label>
        <small class="muted">Must start with https://calendar.google.com/calendar/embed?</small>
      </div>
      <div class="form-row">
        <label>iCal URL <span class="warning-inline">(secret)</span>
          <div class="row">
            <input class="cal-ics" type="password" value="${escapeAttr(icsUrl)}" placeholder="https://calendar.google.com/calendar/ical/.../basic.ics" />
            <button class="ghost-btn" data-action="cal-toggle">Show</button>
          </div>
        </label>
        <p class="warning">
          <strong>Stored unencrypted in your browser.</strong>
          Anyone with this URL can read your full Google Calendar.
          Rotate it in Google Calendar → Settings → "Reset" if exposed.
        </p>
      </div>
      <div class="row">
        <button class="primary-btn" data-action="cal-save">Save calendar URLs</button>
        <p class="cal-status" hidden></p>
      </div>

      <div class="form-row">
        <h3>Hidden events</h3>
        <p class="muted">
          Recurring reminders (wake up, sleep, etc.) you've hidden from the
          schedule + Weekly Review payload. Hit <em>Hide</em> next to any event
          on the home calendar to add it here.
        </p>
        ${
          ignored.length === 0
            ? '<p class="muted"><em>Nothing hidden.</em></p>'
            : `<ul class="ignored-list">
                ${ignored
                  .map(
                    (s) => `
                  <li class="ignored-row" data-summary="${escapeAttr(s)}">
                    <span>${escapeHtml(s)}</span>
                    <button class="ghost-btn" data-action="cal-unignore">Restore</button>
                  </li>`
                  )
                  .join('')}
              </ul>`
        }
      </div>
    </section>
  `;
}

/**
 * @param {HTMLElement} root
 * @param {Awaited<ReturnType<typeof db>>} handle
 */
function bindCalendar(root, handle) {
  const section = root.querySelector('[data-section="calendar"]');
  if (!section) return;

  section.addEventListener('click', async (e) => {
    const btn = /** @type {HTMLElement | null} */ (
      e.target instanceof Element ? e.target.closest('[data-action]') : null
    );
    if (!btn) return;
    const action = btn.getAttribute('data-action');

    if (action === 'cal-toggle') {
      const input = /** @type {HTMLInputElement} */ (
        section.querySelector('.cal-ics')
      );
      if (input.type === 'password') {
        input.type = 'text';
        btn.textContent = 'Hide';
      } else {
        input.type = 'password';
        btn.textContent = 'Show';
      }
    } else if (action === 'cal-save') {
      const embed = /** @type {HTMLInputElement} */ (
        section.querySelector('.cal-embed')
      ).value.trim();
      const ics = /** @type {HTMLInputElement} */ (
        section.querySelector('.cal-ics')
      ).value.trim();

      if (embed && !EMBED_URL_PATTERN.test(embed)) {
        showInlineStatus(section, '.cal-status', 'Embed URL must start with https://calendar.google.com/calendar/embed?', true);
        return;
      }
      if (ics && !ICS_URL_PATTERN.test(ics)) {
        showInlineStatus(section, '.cal-status', 'iCal URL must match the Google Calendar pattern.', true);
        return;
      }
      await handle.put(SETTINGS_STORE, { key: KEY_EMBED, value: embed });
      await handle.put(SETTINGS_STORE, { key: KEY_ICS, value: ics });
      showInlineStatus(section, '.cal-status', 'Saved. Reload to refresh the iframe.', false);
    } else if (action === 'cal-unignore') {
      const row = btn.closest('.ignored-row');
      const summary = row?.getAttribute('data-summary');
      if (!summary) return;
      const current = /** @type {{ value: string[] } | undefined} */ (
        await handle.get(SETTINGS_STORE, KEY_IGNORED)
      );
      const next = (current?.value ?? []).filter((s) => s !== summary);
      await handle.put(SETTINGS_STORE, { key: KEY_IGNORED, value: next });
      await renderSettings(/** @type {HTMLElement} */ (root));
    }
  });
}

// ─── Groq ───────────────────────────────────────────────────────────────────

/**
 * @param {string} apiKey
 * @param {string} model
 * @param {boolean} devOverride
 */
function renderGroqSection(apiKey, model, devOverride) {
  return `
    <section class="card settings-section" data-section="groq">
      <h2>Coach (Groq)</h2>
      <div class="form-row">
        <label>API key
          <input class="groq-key" type="password" value="${escapeAttr(apiKey)}" autocomplete="off" />
        </label>
        <small class="muted">Stored in your browser, not encrypted at rest.</small>
      </div>
      <div class="form-row">
        <label>Model
          <input class="groq-model" type="text" value="${escapeAttr(model)}" />
        </label>
      </div>
      <div class="form-row">
        <label class="toggle-row">
          <input class="coach-override" type="checkbox" ${devOverride ? 'checked' : ''} />
          <span>Always show Weekly Review (testing)</span>
        </label>
        <small class="muted">When off, Weekly Review only opens Sat &amp; Sun.</small>
      </div>
      <div class="row">
        <button class="primary-btn" data-action="groq-save">Save Coach settings</button>
        <p class="groq-status" hidden></p>
      </div>
    </section>
  `;
}

/**
 * @param {HTMLElement} root
 * @param {Awaited<ReturnType<typeof db>>} handle
 */
function bindGroq(root, handle) {
  const section = root.querySelector('[data-section="groq"]');
  if (!section) return;

  section.addEventListener('click', async (e) => {
    const btn = /** @type {HTMLElement | null} */ (
      e.target instanceof Element ? e.target.closest('[data-action="groq-save"]') : null
    );
    if (!btn) return;
    const apiKey = /** @type {HTMLInputElement} */ (
      section.querySelector('.groq-key')
    ).value.trim();
    const model = /** @type {HTMLInputElement} */ (
      section.querySelector('.groq-model')
    ).value.trim() || 'llama-3.3-70b-versatile';
    const override = /** @type {HTMLInputElement} */ (
      section.querySelector('.coach-override')
    ).checked;
    await handle.put(SETTINGS_STORE, { key: KEY_GROQ_API, value: apiKey });
    await handle.put(SETTINGS_STORE, { key: KEY_GROQ_MODEL, value: model });
    await handle.put(SETTINGS_STORE, { key: KEY_DEV_OVERRIDE, value: override });
    showInlineStatus(section, '.groq-status', 'Saved.', false);
  });
}

// ─── Anchor Quotes ──────────────────────────────────────────────────────────

/**
 * @param {string[]} quotes
 */
function renderQuotesSection(quotes) {
  return `
    <section class="card settings-section" data-section="quotes">
      <h2>Anchor Quotes</h2>
      <p class="muted">One per line. Rotated during Pomodoro Reps every 20s.</p>
      <textarea class="quotes-pool" rows="6">${escapeHtml(quotes.join('\n'))}</textarea>
      <div class="row">
        <button class="primary-btn" data-action="quotes-save">Save quotes</button>
        <button class="ghost-btn" data-action="quotes-reset">Reset to defaults</button>
        <p class="quotes-status" hidden></p>
      </div>
    </section>
  `;
}

/**
 * @param {HTMLElement} root
 * @param {Awaited<ReturnType<typeof db>>} handle
 */
function bindQuotes(root, handle) {
  const section = root.querySelector('[data-section="quotes"]');
  if (!section) return;

  section.addEventListener('click', async (e) => {
    const btn = /** @type {HTMLElement | null} */ (
      e.target instanceof Element ? e.target.closest('[data-action]') : null
    );
    if (!btn) return;
    const action = btn.getAttribute('data-action');

    if (action === 'quotes-save') {
      const text = /** @type {HTMLTextAreaElement} */ (
        section.querySelector('.quotes-pool')
      ).value;
      const pool = text.split('\n').map((s) => s.trim()).filter(Boolean);
      if (pool.length === 0) {
        showInlineStatus(section, '.quotes-status', 'Need at least one quote.', true);
        return;
      }
      await handle.put(SETTINGS_STORE, { key: KEY_QUOTES, value: pool });
      showInlineStatus(section, '.quotes-status', 'Saved.', false);
    } else if (action === 'quotes-reset') {
      await handle.put(SETTINGS_STORE, { key: KEY_QUOTES, value: [...ANCHOR_QUOTES] });
      await renderSettings(/** @type {HTMLElement} */ (root));
    }
  });
}

// ─── Coach Prompt ───────────────────────────────────────────────────────────

/**
 * @param {string} promptTemplate
 */
function renderPromptSection(promptTemplate) {
  return `
    <section class="card settings-section" data-section="prompt">
      <details>
        <summary><h2 style="display:inline">Coach prompt template</h2> <span class="muted">(advanced)</span></summary>
        <p class="muted">Placeholders: {{week_range}} {{coach_history}} {{kills}} {{pomodoros}} {{calendar}} {{friction_points}} {{daily_metrics}} {{check_in}} {{brain_dump}}</p>
        <textarea class="prompt-template" rows="24">${escapeHtml(promptTemplate)}</textarea>
        <div class="row">
          <button class="primary-btn" data-action="prompt-save">Save prompt</button>
          <button class="ghost-btn" data-action="prompt-reset">Reset to default</button>
          <p class="prompt-status" hidden></p>
        </div>
      </details>
    </section>
  `;
}

/**
 * @param {HTMLElement} root
 * @param {Awaited<ReturnType<typeof db>>} handle
 */
function bindPrompt(root, handle) {
  const section = root.querySelector('[data-section="prompt"]');
  if (!section) return;

  section.addEventListener('click', async (e) => {
    const btn = /** @type {HTMLElement | null} */ (
      e.target instanceof Element ? e.target.closest('[data-action]') : null
    );
    if (!btn) return;
    const action = btn.getAttribute('data-action');

    if (action === 'prompt-save') {
      const text = /** @type {HTMLTextAreaElement} */ (
        section.querySelector('.prompt-template')
      ).value;
      await handle.put(SETTINGS_STORE, { key: KEY_PROMPT, value: text });
      showInlineStatus(section, '.prompt-status', 'Saved.', false);
    } else if (action === 'prompt-reset') {
      await handle.put(SETTINGS_STORE, { key: KEY_PROMPT, value: DEFAULT_COACH_PROMPT });
      await renderSettings(/** @type {HTMLElement} */ (root));
    }
  });
}

// ─── helpers ────────────────────────────────────────────────────────────────

/**
 * @param {Element} root
 * @param {string} selector
 * @param {string} msg
 * @param {boolean} isError
 */
function showInlineStatus(root, selector, msg, isError) {
  const el = /** @type {HTMLElement | null} */ (root.querySelector(selector));
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  el.className = `${selector.slice(1)} ${isError ? 'error' : 'success'}`;
}

/**
 * @param {string} s
 */
function slugify(s) {
  return s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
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
