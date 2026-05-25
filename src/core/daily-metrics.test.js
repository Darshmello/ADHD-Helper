// @ts-check
/**
 * Smoke test — one path through the domain. Detailed edge cases are manual QA.
 */
import { describe, it, expect } from 'vitest';
import {
  seedDefaults,
  listActiveMetrics,
  recordEntry,
  seriesForRange,
  canAddMetric,
} from './daily-metrics.js';

/** @typedef {import('./daily-metrics.js').MetricDef} MetricDef */

describe('daily-metrics smoke', () => {
  it('defaults → upsert → cap → series with null gaps', () => {
    const defs = seedDefaults(new Date(2026, 4, 25, 12, 0, 0));
    expect(defs).toHaveLength(1);
    expect(defs[0].name).toBe('Happiness');

    let state = recordEntry({ entries: [] }, 'happiness', 3, '2026-05-25');
    state = recordEntry(state, 'happiness', 5, '2026-05-25');
    expect(state.entries).toHaveLength(1);
    expect(state.entries[0].value).toBe(5);

    /** @type {MetricDef[]} */
    const threeActive = [
      { id: 'a', name: 'A', lowLabel: 'l', highLabel: 'h', position: 0, archived: false, createdAt: 1 },
      { id: 'b', name: 'B', lowLabel: 'l', highLabel: 'h', position: 1, archived: false, createdAt: 1 },
      { id: 'c', name: 'C', lowLabel: 'l', highLabel: 'h', position: 2, archived: false, createdAt: 1 },
    ];
    expect(canAddMetric(threeActive)).toBe(false);
    expect(listActiveMetrics([
      ...threeActive,
      { id: 'd', name: 'D', lowLabel: 'l', highLabel: 'h', position: 3, archived: true, createdAt: 1 },
    ]).map((d) => d.id)).toEqual(['a', 'b', 'c']);

    state = recordEntry(state, 'happiness', 2, '2026-05-27');
    const series = seriesForRange(
      state.entries,
      'happiness',
      new Date(2026, 4, 24, 12, 0, 0),
      new Date(2026, 4, 27, 12, 0, 0)
    );
    expect(series).toEqual([
      { date: '2026-05-24', value: null },
      { date: '2026-05-25', value: 5 },
      { date: '2026-05-26', value: null },
      { date: '2026-05-27', value: 2 },
    ]);
  });
});
