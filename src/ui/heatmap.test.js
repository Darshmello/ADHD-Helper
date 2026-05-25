// @vitest-environment happy-dom
// @ts-check
import { describe, it, expect } from 'vitest';
import { renderHeatmap, availableYears, yearKillTotal } from './heatmap.js';

/** @typedef {import('../core/kills.js').Kill} Kill */

describe('renderHeatmap', () => {
  it('renders cells from Jan 1 through today and no future cells', () => {
    const container = document.createElement('div');
    const now = new Date(2026, 4, 25, 12, 0, 0);
    const ds = '2026-05-25';
    /** @type {Kill[]} */
    const kills = [{ id: 'k1', killTypeId: 't', date: ds, loggedAt: Date.now() }];
    renderHeatmap(container, kills, { now });
    const rects = container.querySelectorAll('rect[data-date]');
    const todayMs = Date.UTC(2026, 4, 25);
    const jan1Ms = Date.UTC(2026, 0, 1);
    const expectedDays = (todayMs - jan1Ms) / 86_400_000 + 1;
    expect(rects.length).toBe(expectedDays);
    const todayRect = container.querySelector(`rect[data-date="${ds}"]`);
    expect(todayRect).not.toBeNull();
    const tomorrow = container.querySelector('rect[data-date="2026-05-26"]');
    expect(tomorrow).toBeNull();
  });

  it('shades today with bucket > 0 when kills exist today', () => {
    const container = document.createElement('div');
    const now = new Date(2026, 4, 25, 12, 0, 0);
    const ds = '2026-05-25';
    /** @type {Kill[]} */
    const kills = [
      { id: 'a', killTypeId: 't', date: ds, loggedAt: 1 },
      { id: 'b', killTypeId: 't', date: ds, loggedAt: 2 },
      { id: 'c', killTypeId: 't', date: ds, loggedAt: 3 },
    ];
    renderHeatmap(container, kills, { now });
    const todayCell = container.querySelector(`rect[data-date="${ds}"]`);
    expect(todayCell).not.toBeNull();
    expect(todayCell?.getAttribute('data-bucket')).toBe('2');
    expect(todayCell?.getAttribute('data-count')).toBe('3');
  });

  it('shows the full year when viewing a past year', () => {
    const container = document.createElement('div');
    const now = new Date(2027, 2, 10, 12, 0, 0);
    /** @type {Kill[]} */
    const kills = [
      { id: 'old', killTypeId: 't', date: '2026-07-04', loggedAt: 1 },
    ];
    renderHeatmap(container, kills, { now, year: 2026 });
    expect(container.querySelector('rect[data-date="2026-01-01"]')).not.toBeNull();
    expect(container.querySelector('rect[data-date="2026-12-31"]')).not.toBeNull();
    expect(container.querySelector('rect[data-date="2027-01-01"]')).toBeNull();
  });
});

describe('availableYears', () => {
  it('returns just the current year when there are no kills', () => {
    const now = new Date(2026, 4, 25);
    expect(availableYears([], now)).toEqual([2026]);
  });

  it('walks back to the year of the earliest kill, newest first', () => {
    const now = new Date(2028, 0, 5);
    /** @type {Kill[]} */
    const kills = [
      { id: 'a', killTypeId: 't', date: '2026-06-01', loggedAt: 1 },
      { id: 'b', killTypeId: 't', date: '2027-09-12', loggedAt: 2 },
    ];
    expect(availableYears(kills, now)).toEqual([2028, 2027, 2026]);
  });
});

describe('yearKillTotal', () => {
  it('counts kills only inside the given year', () => {
    /** @type {Kill[]} */
    const kills = [
      { id: 'a', killTypeId: 't', date: '2026-01-01', loggedAt: 1 },
      { id: 'b', killTypeId: 't', date: '2026-12-31', loggedAt: 2 },
      { id: 'c', killTypeId: 't', date: '2027-01-01', loggedAt: 3 },
    ];
    expect(yearKillTotal(kills, 2026)).toBe(2);
    expect(yearKillTotal(kills, 2027)).toBe(1);
    expect(yearKillTotal(kills, 2025)).toBe(0);
  });
});
