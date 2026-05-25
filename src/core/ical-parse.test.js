// @ts-check
/**
 * iCal parser tests. ALL fixtures are hand-written, synthetic events.
 * No data from any real calendar appears in this file.
 */
import { describe, it, expect } from 'vitest';
import { parseIcs, eventsForDay } from './ical-parse.js';

/**
 * Build a fixture .ics string from a header + inner body.
 * @param {string} body
 * @returns {string}
 */
function ics(body) {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//test//test//EN',
    'CALSCALE:GREGORIAN',
    body,
    'END:VCALENDAR',
  ].join('\r\n');
}

describe('parseIcs() — single event', () => {
  it('parses one VEVENT with UTC times', () => {
    const text = ics(
      [
        'BEGIN:VEVENT',
        'UID:e1@test',
        'DTSTART:20260601T140000Z',
        'DTEND:20260601T150000Z',
        'SUMMARY:Stand-up',
        'LOCATION:Conference room A',
        'END:VEVENT',
      ].join('\r\n')
    );
    const events = parseIcs(text);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      uid: 'e1@test',
      summary: 'Stand-up',
      location: 'Conference room A',
      allDay: false,
    });
    expect(events[0].start.toISOString()).toBe('2026-06-01T14:00:00.000Z');
    expect(events[0].end.toISOString()).toBe('2026-06-01T15:00:00.000Z');
  });
});

describe('parseIcs() — all-day event', () => {
  it('parses DTSTART;VALUE=DATE as an all-day event', () => {
    const text = ics(
      [
        'BEGIN:VEVENT',
        'UID:birthday@test',
        'DTSTART;VALUE=DATE:20260615',
        'DTEND;VALUE=DATE:20260616',
        'SUMMARY:Friend birthday',
        'END:VEVENT',
      ].join('\r\n')
    );
    const events = parseIcs(text);
    expect(events).toHaveLength(1);
    expect(events[0].allDay).toBe(true);
    expect(events[0].summary).toBe('Friend birthday');
    expect(events[0].start.toISOString().slice(0, 10)).toBe('2026-06-15');
  });
});

describe('parseIcs() — line folding', () => {
  it('unfolds continuation lines (space at start of next line) per RFC 5545', () => {
    // RFC 5545: the CRLF and the leading whitespace BOTH get stripped on unfold.
    // The fold can happen mid-word — Google Calendar does this in practice.
    const text = ics(
      [
        'BEGIN:VEVENT',
        'UID:long@test',
        'DTSTART:20260601T090000Z',
        'DTEND:20260601T100000Z',
        'SUMMARY:abcdefghijklmno',
        ' pqrstuvwxyz',
        ' 0123456789',
        'END:VEVENT',
      ].join('\r\n')
    );
    const events = parseIcs(text);
    expect(events[0].summary).toBe('abcdefghijklmnopqrstuvwxyz0123456789');
  });

  it('unfolds tab-prefixed continuation lines too', () => {
    const text = ics(
      [
        'BEGIN:VEVENT',
        'UID:tab@test',
        'DTSTART:20260601T090000Z',
        'DTEND:20260601T100000Z',
        'SUMMARY:tabbed',
        '\tcontinuation',
        'END:VEVENT',
      ].join('\r\n')
    );
    const events = parseIcs(text);
    expect(events[0].summary).toBe('tabbedcontinuation');
  });
});

describe('parseIcs() — text escaping', () => {
  it('decodes \\n, \\,, \\;, \\\\ in SUMMARY/LOCATION/DESCRIPTION', () => {
    const text = ics(
      [
        'BEGIN:VEVENT',
        'UID:esc@test',
        'DTSTART:20260601T090000Z',
        'DTEND:20260601T100000Z',
        'SUMMARY:Lunch with Alex\\, Beth\\; and Charlie',
        'LOCATION:123 Main St\\, Springfield',
        'DESCRIPTION:Notes:\\nLine 1\\nLine 2\\\\path',
        'END:VEVENT',
      ].join('\r\n')
    );
    const events = parseIcs(text);
    expect(events[0].summary).toBe('Lunch with Alex, Beth; and Charlie');
    expect(events[0].location).toBe('123 Main St, Springfield');
    expect(events[0].description).toBe('Notes:\nLine 1\nLine 2\\path');
  });
});

describe('parseIcs() — multiple events', () => {
  it('parses several VEVENTs and ignores VTIMEZONE blocks', () => {
    const text = ics(
      [
        'BEGIN:VTIMEZONE',
        'TZID:America/Los_Angeles',
        'BEGIN:DAYLIGHT',
        'TZNAME:PDT',
        'END:DAYLIGHT',
        'END:VTIMEZONE',
        'BEGIN:VEVENT',
        'UID:a@test',
        'DTSTART:20260601T140000Z',
        'DTEND:20260601T150000Z',
        'SUMMARY:A',
        'END:VEVENT',
        'BEGIN:VEVENT',
        'UID:b@test',
        'DTSTART:20260602T140000Z',
        'DTEND:20260602T150000Z',
        'SUMMARY:B',
        'END:VEVENT',
      ].join('\r\n')
    );
    const events = parseIcs(text);
    expect(events.map((e) => e.uid)).toEqual(['a@test', 'b@test']);
  });
});

describe('parseIcs() — DST boundary', () => {
  it('still produces a valid UTC start across the DST jump', () => {
    // March 8 2026 is the US DST start (PST→PDT).
    // The DTSTART is given in UTC so no timezone arithmetic happens.
    const text = ics(
      [
        'BEGIN:VEVENT',
        'UID:dst@test',
        'DTSTART:20260308T100000Z',
        'DTEND:20260308T110000Z',
        'SUMMARY:Across DST',
        'END:VEVENT',
      ].join('\r\n')
    );
    const events = parseIcs(text);
    expect(events[0].start.toISOString()).toBe('2026-03-08T10:00:00.000Z');
    expect(events[0].end.toISOString()).toBe('2026-03-08T11:00:00.000Z');
  });
});

describe('parseIcs() — RRULE expansion', () => {
  it('expands DAILY RRULE within the visible window', () => {
    const text = ics(
      [
        'BEGIN:VEVENT',
        'UID:daily@test',
        'DTSTART:20260601T140000Z',
        'DTEND:20260601T143000Z',
        'RRULE:FREQ=DAILY;COUNT=5',
        'SUMMARY:Daily standup',
        'END:VEVENT',
      ].join('\r\n')
    );
    const events = parseIcs(text);
    // Original + 4 expanded occurrences = 5 total.
    expect(events).toHaveLength(5);
    expect(events.map((e) => e.start.toISOString().slice(0, 10))).toEqual([
      '2026-06-01',
      '2026-06-02',
      '2026-06-03',
      '2026-06-04',
      '2026-06-05',
    ]);
    // All occurrences share the same UID; that's intentional for v1.
    expect(new Set(events.map((e) => e.uid)).size).toBe(1);
  });

  it('marks weekly/monthly RRULE as best-effort by passing through the original only', () => {
    const text = ics(
      [
        'BEGIN:VEVENT',
        'UID:weekly@test',
        'DTSTART:20260601T140000Z',
        'DTEND:20260601T150000Z',
        'RRULE:FREQ=WEEKLY;COUNT=4',
        'SUMMARY:Weekly sync',
        'END:VEVENT',
      ].join('\r\n')
    );
    const events = parseIcs(text);
    expect(events).toHaveLength(1);
    expect(events[0].recurrenceLimitation).toBe('weekly-not-expanded');
  });
});

describe('eventsForDay()', () => {
  it('returns only events that overlap the given date (local day window)', () => {
    const all = parseIcs(
      ics(
        [
          'BEGIN:VEVENT',
          'UID:mon@test',
          'DTSTART:20260601T140000Z',
          'DTEND:20260601T150000Z',
          'SUMMARY:Monday meeting',
          'END:VEVENT',
          'BEGIN:VEVENT',
          'UID:tue@test',
          'DTSTART:20260602T140000Z',
          'DTEND:20260602T150000Z',
          'SUMMARY:Tuesday meeting',
          'END:VEVENT',
        ].join('\r\n')
      )
    );
    const monday = new Date('2026-06-01T00:00:00.000Z');
    const monEvents = eventsForDay(all, monday, 'UTC');
    expect(monEvents.map((e) => e.summary)).toEqual(['Monday meeting']);
  });

  it('includes all-day events whose date matches', () => {
    const all = parseIcs(
      ics(
        [
          'BEGIN:VEVENT',
          'UID:allday@test',
          'DTSTART;VALUE=DATE:20260615',
          'DTEND;VALUE=DATE:20260616',
          'SUMMARY:Holiday',
          'END:VEVENT',
        ].join('\r\n')
      )
    );
    const day = new Date('2026-06-15T12:00:00.000Z');
    const e = eventsForDay(all, day, 'UTC');
    expect(e.map((x) => x.summary)).toEqual(['Holiday']);
  });

  it('sorts results by start time ascending', () => {
    const all = parseIcs(
      ics(
        [
          'BEGIN:VEVENT',
          'UID:b@test',
          'DTSTART:20260601T150000Z',
          'DTEND:20260601T160000Z',
          'SUMMARY:Later',
          'END:VEVENT',
          'BEGIN:VEVENT',
          'UID:a@test',
          'DTSTART:20260601T090000Z',
          'DTEND:20260601T100000Z',
          'SUMMARY:Earlier',
          'END:VEVENT',
        ].join('\r\n')
      )
    );
    const day = new Date('2026-06-01T12:00:00.000Z');
    const e = eventsForDay(all, day, 'UTC');
    expect(e.map((x) => x.summary)).toEqual(['Earlier', 'Later']);
  });
});

describe('parseIcs() — robustness', () => {
  it('returns [] for empty text', () => {
    expect(parseIcs('')).toEqual([]);
  });

  it('returns [] for non-iCal garbage', () => {
    expect(parseIcs('hello world\nnot an ics file')).toEqual([]);
  });

  it('skips VEVENT blocks without DTSTART', () => {
    const text = ics(
      [
        'BEGIN:VEVENT',
        'UID:bad@test',
        'SUMMARY:No start',
        'END:VEVENT',
      ].join('\r\n')
    );
    expect(parseIcs(text)).toEqual([]);
  });
});
