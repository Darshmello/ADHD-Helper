// @ts-check
/**
 * @file Calendar screen — iframe embed + parsed today/tomorrow lists with
 * completion checkboxes.
 *
 * URL configuration lives in `src/ui/settings.js` (the Calendar section).
 *
 * Security:
 *   - Embed URL is validated against EMBED_URL_PATTERN before being used as
 *     iframe `src`.
 *   - Neither URL is ever logged. Errors that surface from the proxy
 *     intentionally mention only status / generic failure modes.
 */
import { db } from '../storage/db.js';
import { fetchIcs } from '../integrations/ical.js';
import { parseIcs, eventsForDay } from '../core/ical-parse.js';
import { localDateString, addLocalDays } from '../core/dates.js';

const STORE = 'settings';
const CACHE_STORE = 'calendar_cache';
const KEY_EMBED = 'calendar.embedUrl';
const KEY_ICS = 'calendar.icsUrl';
const KEY_IGNORED = 'calendar.ignoredSummaries';

const EMBED_URL_PATTERN =
  /^https:\/\/calendar\.google\.com\/calendar\/embed\?/;
const ICS_URL_PATTERN =
  /^https:\/\/calendar\.google\.com\/calendar\/ical\/[^\/?#]+\/[^\/?#]+\/basic\.ics$/;
/**
 * @typedef {import('../core/ical-parse.js').VEvent} VEvent
 * @typedef {import('../core/weekly-aggregator.js').CalendarSummaryItem} CalendarSummaryItem
 */

/**
 * Render the calendar section (no app header) into the given container.
 * @param {HTMLElement} container
 */
export async function renderCalendarSection(container) {
  const handle = await db();
  const [embedRow, icsRow, ignoredRow] = await Promise.all([
    /** @type {Promise<{ value: string } | undefined>} */ (
      handle.get(STORE, KEY_EMBED)
    ),
    /** @type {Promise<{ value: string } | undefined>} */ (
      handle.get(STORE, KEY_ICS)
    ),
    /** @type {Promise<{ value: string[] } | undefined>} */ (
      handle.get(STORE, KEY_IGNORED)
    ),
  ]);
  const embedUrl = embedRow?.value ?? '';
  const icsUrl = icsRow?.value ?? '';
  const ignored = new Set((ignoredRow?.value ?? []).map(normalizeSummary));

  const embedSafe = EMBED_URL_PATTERN.test(embedUrl)
    ? weeklyEmbedSrc(embedUrl)
    : '';

  container.innerHTML = `
    <section class="card calendar">
      <h2>Calendar</h2>
      <p class="muted calendar-hint">Check off blocks you actually showed up for — feeds the weekly Coach review. Set URLs in <a href="#/settings">Settings</a>.</p>
      <div class="calendar-embed">
        ${
          embedSafe
            ? `<iframe src="${escapeHtml(embedSafe)}" width="100%" height="600" frameborder="0" scrolling="no" referrerpolicy="no-referrer" title="Google Calendar"></iframe>`
            : `<p class="placeholder">Add your Google Calendar URLs in <a href="#/settings">Settings</a> to see your schedule.</p>`
        }
      </div>

      <div class="event-lists">
        <div class="event-lists-header">
          <h3>Schedule</h3>
          <button class="ghost-btn" data-action="refresh">Refresh</button>
        </div>
        <p class="events-error" hidden></p>
        <div class="event-day">
          <h4>Today</h4>
          <ul class="today-events"><li class="empty">Refresh to load events.</li></ul>
        </div>
        <div class="event-day">
          <h4>Tomorrow</h4>
          <ul class="tomorrow-events"><li class="empty">Refresh to load events.</li></ul>
        </div>
        ${
          ignored.size > 0
            ? `<p class="muted calendar-ignored-note">Hiding ${ignored.size} recurring item${ignored.size === 1 ? '' : 's'}. Manage in <a href="#/settings">Settings</a>.</p>`
            : ''
        }
      </div>
    </section>
  `;

  bindEvents(container, icsUrl);

  if (ICS_URL_PATTERN.test(icsUrl)) {
    void loadEvents(container, icsUrl, ignored);
  }
}

/**
 * Calendar events for the week ending on `weekEndDate`, merged with completion cache.
 * Ignored summaries (managed in Settings) are filtered out so they don't pollute
 * the Coach Review payload.
 *
 * @param {Date} weekEndDate
 * @returns {Promise<CalendarSummaryItem[]>}
 */
export async function calendarEventsForWeek(weekEndDate) {
  const handle = await db();
  const [icsRow, ignoredRow] = await Promise.all([
    /** @type {Promise<{ value: string } | undefined>} */ (
      handle.get(STORE, KEY_ICS)
    ),
    /** @type {Promise<{ value: string[] } | undefined>} */ (
      handle.get(STORE, KEY_IGNORED)
    ),
  ]);
  const icsUrl = icsRow?.value ?? '';
  const ignored = new Set((ignoredRow?.value ?? []).map(normalizeSummary));
  const completions = /** @type {Array<{ id: string, completed?: boolean, date: string, summary: string, time: string }>} */ (
    await handle.query(CACHE_STORE)
  );
  const doneMap = new Map(
    completions.filter((c) => c.completed).map((c) => [c.id, c])
  );

  const weekEnd = startOfLocalDay(weekEndDate);
  const weekStart = addLocalDays(weekEnd, -6);
  const startStr = localDateString(weekStart);
  const endStr = localDateString(weekEnd);

  /** @type {Map<string, CalendarSummaryItem>} */
  const items = new Map();

  if (ICS_URL_PATTERN.test(icsUrl)) {
    try {
      const text = await fetchIcs(icsUrl);
      const events = parseIcs(text);
      for (const e of events) {
        if (ignored.has(normalizeSummary(e.summary))) continue;
        const date = localDateString(e.start);
        if (date < startStr || date > endStr) continue;
        const id = completionId(e.uid, date);
        items.set(id, {
          date,
          summary: e.summary || '(no title)',
          time: e.allDay ? 'All day' : formatTime(e.start),
          completed: doneMap.has(id),
        });
      }
    } catch {
      // Weekly review still works from cached completions only.
    }
  }

  for (const c of completions) {
    if (!c.completed || c.date < startStr || c.date > endStr) continue;
    if (ignored.has(normalizeSummary(c.summary))) continue;
    if (!items.has(c.id)) {
      items.set(c.id, {
        date: c.date,
        summary: c.summary,
        time: c.time,
        completed: true,
      });
    }
  }

  return [...items.values()].sort((a, b) =>
    `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`)
  );
}

/**
 * @param {HTMLElement} root
 * @param {string} icsUrl
 */
function bindEvents(root, icsUrl) {
  root.addEventListener('click', async (e) => {
    const target = /** @type {HTMLElement | null} */ (
      e.target instanceof Element ? e.target.closest('[data-action]') : null
    );
    const action = target?.dataset?.action;
    if (!action) return;

    if (action === 'refresh') {
      if (!icsUrl) return;
      const handle = await db();
      const ignored = await loadIgnoredSet(handle);
      await loadEvents(root, icsUrl, ignored);
    } else if (action === 'ignore-event') {
      const summary = target?.getAttribute('data-summary')?.trim();
      if (!summary) return;
      const handle = await db();
      const current = /** @type {{ value: string[] } | undefined} */ (
        await handle.get(STORE, KEY_IGNORED)
      );
      const list = current?.value ?? [];
      const norm = normalizeSummary(summary);
      if (!list.map(normalizeSummary).includes(norm)) {
        list.push(summary);
        await handle.put(STORE, { key: KEY_IGNORED, value: list });
      }
      if (icsUrl) {
        await loadEvents(root, icsUrl, new Set(list.map(normalizeSummary)));
      }
    }
  });

  root.addEventListener('change', async (e) => {
    const input = /** @type {HTMLInputElement | null} */ (
      e.target instanceof HTMLInputElement ? e.target : null
    );
    if (!input?.classList.contains('event-done-checkbox')) return;

    const uid = input.getAttribute('data-uid');
    const date = input.getAttribute('data-date');
    const summary = input.getAttribute('data-summary') ?? '';
    const time = input.getAttribute('data-time') ?? '';
    if (!uid || !date) return;

    const handle = await db();
    const id = completionId(uid, date);
    if (input.checked) {
      await handle.put(CACHE_STORE, {
        id,
        uid,
        date,
        summary,
        time,
        completed: true,
        doneAt: Date.now(),
      });
      input.closest('.event')?.classList.add('event-done');
    } else {
      await handle.delete(CACHE_STORE, id);
      input.closest('.event')?.classList.remove('event-done');
    }
  });
}

/**
 * @param {Awaited<ReturnType<typeof db>>} handle
 * @returns {Promise<Set<string>>}
 */
async function loadIgnoredSet(handle) {
  const row = /** @type {{ value: string[] } | undefined} */ (
    await handle.get(STORE, KEY_IGNORED)
  );
  return new Set((row?.value ?? []).map(normalizeSummary));
}

/**
 * @param {string} s
 */
function normalizeSummary(s) {
  return String(s ?? '').trim().toLowerCase();
}

/**
 * @param {HTMLElement} root
 * @param {string} icsUrl
 * @param {Set<string>} ignored
 */
async function loadEvents(root, icsUrl, ignored) {
  const errEl = /** @type {HTMLElement} */ (
    root.querySelector('.events-error')
  );
  errEl.hidden = true;
  errEl.textContent = '';

  try {
    const handle = await db();
    const completions = /** @type {Array<{ id: string, completed?: boolean }>} */ (
      await handle.query(CACHE_STORE)
    );
    const doneSet = new Set(
      completions.filter((c) => c.completed).map((c) => c.id)
    );

    const text = await fetchIcs(icsUrl);
    const allEvents = parseIcs(text);
    const events = allEvents.filter(
      (e) => !ignored.has(normalizeSummary(e.summary))
    );
    const now = new Date();
    const today = startOfLocalDay(now);
    const tomorrow = addLocalDays(today, 1);

    await renderEventList(
      root.querySelector('.today-events'),
      eventsForDay(events, today, 'local'),
      doneSet
    );
    await renderEventList(
      root.querySelector('.tomorrow-events'),
      eventsForDay(events, tomorrow, 'local'),
      doneSet
    );
  } catch (err) {
    errEl.hidden = false;
    errEl.textContent = err instanceof Error ? err.message : 'Unknown error';
  }
}

/**
 * @param {Element | null} ul
 * @param {VEvent[]} events
 * @param {Set<string>} doneSet
 */
async function renderEventList(ul, events, doneSet) {
  if (!ul) return;
  ul.innerHTML = '';
  if (events.length === 0) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'Nothing on the calendar.';
    ul.appendChild(li);
    return;
  }
  for (const e of events) {
    const li = document.createElement('li');
    const date = localDateString(e.start);
    const cacheId = completionId(e.uid, date);
    const checked = doneSet.has(cacheId);
    li.className = checked ? 'event event-done' : 'event';

    const time = e.allDay
      ? 'All day'
      : `${formatTime(e.start)}–${formatTime(e.end)}`;

    const label = document.createElement('label');
    label.className = 'event-row';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'event-done-checkbox';
    checkbox.checked = checked;
    checkbox.setAttribute('data-uid', e.uid);
    checkbox.setAttribute('data-date', date);
    checkbox.setAttribute('data-summary', e.summary || '(no title)');
    checkbox.setAttribute('data-time', time);
    checkbox.setAttribute(
      'aria-label',
      `Mark ${e.summary || 'event'} as done`
    );

    const body = document.createElement('span');
    body.className = 'event-body';

    const timeSpan = document.createElement('span');
    timeSpan.className = 'event-time';
    timeSpan.textContent = time;

    const summarySpan = document.createElement('span');
    summarySpan.className = 'event-summary';
    summarySpan.textContent = e.summary || '(no title)';

    body.appendChild(timeSpan);
    body.appendChild(summarySpan);
    label.appendChild(checkbox);
    label.appendChild(body);
    li.appendChild(label);

    const ignoreBtn = document.createElement('button');
    ignoreBtn.type = 'button';
    ignoreBtn.className = 'ghost-btn event-ignore-btn';
    ignoreBtn.textContent = 'Hide';
    ignoreBtn.title = 'Hide this recurring item from the schedule + Weekly Review';
    ignoreBtn.setAttribute('data-action', 'ignore-event');
    ignoreBtn.setAttribute('data-summary', e.summary || '');
    li.appendChild(ignoreBtn);

    if (e.location) {
      const loc = document.createElement('div');
      loc.className = 'event-location';
      loc.textContent = e.location;
      li.appendChild(loc);
    }
    ul.appendChild(li);
  }
}

/**
 * Force the Google Calendar iframe to open in week view (not month).
 * @param {string} embedUrl
 */
function weeklyEmbedSrc(embedUrl) {
  const url = new URL(embedUrl);
  url.searchParams.set('mode', 'WEEK');
  return url.toString();
}

/**
 * @param {string} uid
 * @param {string} date
 */
function completionId(uid, date) {
  return `done:${uid}:${date}`;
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
function formatTime(d) {
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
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

