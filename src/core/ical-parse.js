// @ts-check
/**
 * @file iCal (RFC 5545) parser — pure functions only.
 *
 * Scope (v1):
 *   - VEVENT with DTSTART/DTEND/SUMMARY/LOCATION/DESCRIPTION/UID/RRULE
 *   - RFC 5545 line unfolding (CRLF + single LWSP-char removed)
 *   - Text escaping decoded (\n, \,, \;, \\)
 *   - VTIMEZONE blocks are skipped entirely
 *   - DAILY RRULE expanded; WEEKLY/MONTHLY annotated as best-effort
 *
 * Out of scope (v1):
 *   - Non-UTC TZID conversion (we keep the raw UTC instant; the UI handles display)
 *   - EXDATE, RDATE, RECURRENCE-ID overrides
 *   - VTODO, VALARM, VJOURNAL
 */

/**
 * @typedef {Object} VEvent
 * @property {string} uid
 * @property {Date} start
 * @property {Date} end
 * @property {string} summary
 * @property {string} [location]
 * @property {string} [description]
 * @property {boolean} allDay
 * @property {string} [recurrenceLimitation]  e.g. "weekly-not-expanded"
 */

/**
 * @typedef {{ params: Record<string, string>, value: string }} PropValue
 */

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const DAILY_EXPANSION_SAFETY_CAP = 366;

/**
 * @param {string} text
 * @returns {VEvent[]}
 */
export function parseIcs(text) {
  if (typeof text !== 'string' || text.length === 0) return [];

  const lines = unfoldLines(text);
  /** @type {VEvent[]} */
  const events = [];

  let inEvent = false;
  let timezoneDepth = 0;
  /** @type {Map<string, PropValue>} */
  let props = new Map();

  for (const line of lines) {
    if (line === 'BEGIN:VTIMEZONE') {
      timezoneDepth++;
      continue;
    }
    if (line === 'END:VTIMEZONE') {
      timezoneDepth = Math.max(0, timezoneDepth - 1);
      continue;
    }
    if (timezoneDepth > 0) continue;

    if (line === 'BEGIN:VEVENT') {
      inEvent = true;
      props = new Map();
      continue;
    }
    if (line === 'END:VEVENT') {
      inEvent = false;
      const first = buildEvent(props);
      if (first) {
        events.push(first);
        const rrule = props.get('RRULE');
        if (rrule) {
          for (const occ of expandRrule(first, rrule.value)) {
            events.push(occ);
          }
        }
      }
      continue;
    }
    if (!inEvent) continue;

    const parsed = parseProperty(line);
    if (parsed) {
      props.set(parsed.name, { params: parsed.params, value: parsed.value });
    }
  }

  return events;
}

/**
 * Returns events that overlap the given local day.
 *
 * `timezone === 'UTC'` keeps the v1 UTC-day window (used by the parser tests
 * with deliberately-UTC fixtures). Anything else (including `'local'`) slices
 * at the user's local midnight, which is what the home-screen Today/Tomorrow
 * lists need — otherwise late-evening events (e.g. 22:30 in UTC-7) get filed
 * under the wrong day.
 *
 * @param {VEvent[]} events
 * @param {Date} date
 * @param {string} timezone
 * @returns {VEvent[]}
 */
export function eventsForDay(events, date, timezone) {
  let dayStart;
  let dayEnd;
  if (timezone === 'UTC') {
    dayStart = new Date(
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
    );
    dayEnd = new Date(dayStart.getTime() + DAY_MS);
  } else {
    dayStart = new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
      0,
      0,
      0,
      0
    );
    dayEnd = new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate() + 1,
      0,
      0,
      0,
      0
    );
  }

  return events
    .filter(
      (e) =>
        e.start.getTime() < dayEnd.getTime() && e.end.getTime() > dayStart.getTime()
    )
    .sort((a, b) => a.start.getTime() - b.start.getTime());
}

// --- internals -------------------------------------------------------------

/**
 * RFC 5545 §3.1 line unfolding. CRLF (or LF/CR) followed by a single LWSP-char
 * (space or tab) is removed. We strip exactly one whitespace character.
 *
 * @param {string} text
 * @returns {string[]}
 */
function unfoldLines(text) {
  const raw = text.split(/\r\n|\r|\n/);
  /** @type {string[]} */
  const out = [];
  for (const line of raw) {
    if (out.length > 0 && (line.startsWith(' ') || line.startsWith('\t'))) {
      out[out.length - 1] += line.slice(1);
    } else {
      out.push(line);
    }
  }
  return out;
}

/**
 * Parse "NAME(;PARAM=VAL)*:VALUE".
 * @param {string} line
 * @returns {{ name: string, params: Record<string, string>, value: string } | null}
 */
function parseProperty(line) {
  const colon = line.indexOf(':');
  if (colon === -1) return null;
  const prefix = line.slice(0, colon);
  const value = line.slice(colon + 1);
  const semi = prefix.indexOf(';');
  const name = (semi === -1 ? prefix : prefix.slice(0, semi)).toUpperCase();

  /** @type {Record<string, string>} */
  const params = {};
  if (semi !== -1) {
    for (const piece of prefix.slice(semi + 1).split(';')) {
      const eq = piece.indexOf('=');
      if (eq === -1) continue;
      const k = piece.slice(0, eq).toUpperCase();
      const v = piece.slice(eq + 1);
      if (k) params[k] = v;
    }
  }
  return { name, params, value };
}

/**
 * @param {Map<string, PropValue>} props
 * @returns {VEvent | null}
 */
function buildEvent(props) {
  const dtstart = props.get('DTSTART');
  if (!dtstart) return null;

  const startParsed = parseDate(dtstart.value, dtstart.params);
  if (!startParsed) return null;

  const dtend = props.get('DTEND');
  const endParsed = dtend ? parseDate(dtend.value, dtend.params) : null;

  const allDay = startParsed.allDay;
  const start = startParsed.date;
  const end =
    endParsed?.date ?? new Date(start.getTime() + (allDay ? DAY_MS : HOUR_MS));

  /** @type {VEvent} */
  const event = {
    uid: props.get('UID')?.value ?? '',
    start,
    end,
    summary: unescapeText(props.get('SUMMARY')?.value ?? ''),
    allDay,
  };

  const loc = props.get('LOCATION');
  if (loc) event.location = unescapeText(loc.value);
  const desc = props.get('DESCRIPTION');
  if (desc) event.description = unescapeText(desc.value);

  const rrule = props.get('RRULE');
  if (rrule) {
    const freq = parseRruleParts(rrule.value).FREQ;
    if (freq && freq !== 'DAILY') {
      event.recurrenceLimitation = `${freq.toLowerCase()}-not-expanded`;
    }
  }

  return event;
}

/**
 * @param {string} rrule
 * @returns {Record<string, string>}
 */
function parseRruleParts(rrule) {
  /** @type {Record<string, string>} */
  const parts = {};
  for (const piece of rrule.split(';')) {
    const eq = piece.indexOf('=');
    if (eq === -1) continue;
    parts[piece.slice(0, eq).toUpperCase()] = piece.slice(eq + 1);
  }
  return parts;
}

/**
 * Expand a DAILY RRULE into occurrences AFTER the original. Non-daily RRULEs
 * return [] (the original event is already annotated by `buildEvent`).
 *
 * @param {VEvent} original
 * @param {string} rruleStr
 * @returns {VEvent[]}
 */
function expandRrule(original, rruleStr) {
  const parts = parseRruleParts(rruleStr);
  if (parts.FREQ !== 'DAILY') return [];

  const interval = Math.max(1, parseInt(parts.INTERVAL ?? '1', 10) || 1);
  const count = parts.COUNT ? parseInt(parts.COUNT, 10) : undefined;
  const until = parts.UNTIL ? parseDateValue(parts.UNTIL) : undefined;
  const duration = original.end.getTime() - original.start.getTime();

  /** @type {VEvent[]} */
  const out = [];
  const max = count ?? DAILY_EXPANSION_SAFETY_CAP;
  for (let n = 1; n < max; n++) {
    const newStart = new Date(original.start.getTime() + n * interval * DAY_MS);
    if (until && newStart.getTime() > until.getTime()) break;
    out.push({
      ...original,
      start: newStart,
      end: new Date(newStart.getTime() + duration),
    });
  }
  return out;
}

/**
 * @param {string} value
 * @param {Record<string, string>} params
 * @returns {{ date: Date, allDay: boolean } | null}
 */
function parseDate(value, params) {
  const isDateValue = params.VALUE === 'DATE' || value.length === 8;
  const date = parseDateValue(value);
  if (isNaN(date.getTime())) return null;
  return { date, allDay: isDateValue };
}

/**
 * @param {string} value  YYYYMMDD or YYYYMMDDTHHMMSS(Z)
 * @returns {Date}
 */
function parseDateValue(value) {
  if (value.length === 8) {
    const y = +value.slice(0, 4);
    const m = +value.slice(4, 6) - 1;
    const d = +value.slice(6, 8);
    if (Number.isNaN(y) || Number.isNaN(m) || Number.isNaN(d)) {
      return new Date(NaN);
    }
    return new Date(Date.UTC(y, m, d));
  }
  if (value.length >= 15) {
    const y = +value.slice(0, 4);
    const m = +value.slice(4, 6) - 1;
    const d = +value.slice(6, 8);
    const hh = +value.slice(9, 11);
    const mm = +value.slice(11, 13);
    const ss = +value.slice(13, 15);
    if ([y, m, d, hh, mm, ss].some(Number.isNaN)) return new Date(NaN);
    return new Date(Date.UTC(y, m, d, hh, mm, ss));
  }
  return new Date(NaN);
}

/**
 * Decode RFC 5545 text escaping: \n, \,, \;, \\
 * @param {string} value
 * @returns {string}
 */
function unescapeText(value) {
  return value
    .replace(/\\\\/g, '\u0000')
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\u0000/g, '\\');
}
