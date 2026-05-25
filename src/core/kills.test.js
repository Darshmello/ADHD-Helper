// @ts-check
import { describe, it, expect } from 'vitest';
import {
  logKill,
  dailyCount,
  currentStreak,
  bestStreak,
  heatmapBuckets,
} from './kills.js';

// --- helpers ---------------------------------------------------------------

/**
 * Create a Date at local-noon on the given Y/M/D, to stay away from
 * DST boundary noise unless a test specifically targets it.
 * @param {number} y
 * @param {number} m  1-indexed month (Jan = 1)
 * @param {number} d
 * @param {number} [h]
 * @param {number} [min]
 */
function local(y, m, d, h = 12, min = 0) {
  return new Date(y, m - 1, d, h, min, 0, 0);
}

/**
 * @param {string} date  'YYYY-MM-DD'
 * @param {string} [killTypeId]
 */
function killOn(date, killTypeId = 'walk-away') {
  return {
    id: `k-${date}-${Math.random().toString(36).slice(2)}`,
    killTypeId,
    date,
    loggedAt: 0,
  };
}

const empty = { kills: [] };

// --- logKill ---------------------------------------------------------------

describe('logKill', () => {
  it('on empty state, produces a state with exactly one kill', () => {
    const next = logKill(empty, 'walk-away', local(2026, 5, 25));
    expect(next.kills).toHaveLength(1);
  });

  it('captures killTypeId, local date (YYYY-MM-DD), and loggedAt ms', () => {
    const now = local(2026, 5, 25, 9, 30);
    const next = logKill(empty, 'pull-ups', now);
    const k = next.kills[0];
    expect(k.killTypeId).toBe('pull-ups');
    expect(k.date).toBe('2026-05-25');
    expect(k.loggedAt).toBe(now.getTime());
    expect(typeof k.id).toBe('string');
    expect(k.id.length).toBeGreaterThan(0);
  });

  it('preserves existing kills (append, not replace)', () => {
    const seeded = { kills: [killOn('2026-05-24')] };
    const next = logKill(seeded, 'ate-in-silence', local(2026, 5, 25));
    expect(next.kills).toHaveLength(2);
    expect(next.kills[0].date).toBe('2026-05-24');
    expect(next.kills[1].date).toBe('2026-05-25');
  });

  it('does not mutate the input state', () => {
    const seeded = { kills: [killOn('2026-05-24')] };
    const snapshot = JSON.stringify(seeded);
    logKill(seeded, 'pull-ups', local(2026, 5, 25));
    expect(JSON.stringify(seeded)).toBe(snapshot);
  });

  it('every kill has a unique id', () => {
    /** @type {import('./kills.js').KillState} */
    let state = { kills: [] };
    for (let i = 0; i < 50; i++) {
      state = logKill(state, 't', local(2026, 5, 25, 12, i % 60));
    }
    const ids = new Set(state.kills.map((k) => k.id));
    expect(ids.size).toBe(50);
  });
});

// --- dailyCount ------------------------------------------------------------

describe('dailyCount', () => {
  it('returns 0 for empty kills', () => {
    expect(dailyCount([], '2026-05-25')).toBe(0);
  });

  it('returns 0 for a date with no kills', () => {
    expect(dailyCount([killOn('2026-05-24')], '2026-05-25')).toBe(0);
  });

  it('counts multiple kills on the same date', () => {
    const kills = [
      killOn('2026-05-25'),
      killOn('2026-05-25'),
      killOn('2026-05-25'),
      killOn('2026-05-24'),
    ];
    expect(dailyCount(kills, '2026-05-25')).toBe(3);
  });

  it('accepts a Date object as the date argument', () => {
    const kills = [killOn('2026-05-25'), killOn('2026-05-25')];
    expect(dailyCount(kills, local(2026, 5, 25))).toBe(2);
  });
});

// --- currentStreak ---------------------------------------------------------

describe('currentStreak', () => {
  it('returns 0 for empty kills', () => {
    expect(currentStreak([], local(2026, 5, 25))).toBe(0);
  });

  it('returns 1 when only today has a kill', () => {
    expect(
      currentStreak([killOn('2026-05-25')], local(2026, 5, 25))
    ).toBe(1);
  });

  it('returns N for N consecutive days ending today', () => {
    const kills = [
      killOn('2026-05-23'),
      killOn('2026-05-24'),
      killOn('2026-05-25'),
    ];
    expect(currentStreak(kills, local(2026, 5, 25))).toBe(3);
  });

  it('returns yesterday-streak when today has no kills yet (grace period)', () => {
    // Streak resets at local midnight AFTER a zero-Kill day.
    // While "today" is still in progress with no kill, yesterday's streak holds.
    const kills = [killOn('2026-05-23'), killOn('2026-05-24')];
    expect(currentStreak(kills, local(2026, 5, 25))).toBe(2);
  });

  it('returns 0 when the most recent kill is 2+ days ago', () => {
    // We crossed midnight on at least one zero-Kill day → streak is broken.
    const kills = [killOn('2026-05-22'), killOn('2026-05-23')];
    expect(currentStreak(kills, local(2026, 5, 25))).toBe(0);
  });

  it('counts distinct days only, not multiple kills on one day', () => {
    const kills = [
      killOn('2026-05-25'),
      killOn('2026-05-25'),
      killOn('2026-05-25'),
    ];
    expect(currentStreak(kills, local(2026, 5, 25))).toBe(1);
  });

  it('stops counting at the first gap working backwards', () => {
    const kills = [
      killOn('2026-05-21'),
      // Gap on 2026-05-22
      killOn('2026-05-23'),
      killOn('2026-05-24'),
      killOn('2026-05-25'),
    ];
    expect(currentStreak(kills, local(2026, 5, 25))).toBe(3);
  });
});

// --- bestStreak ------------------------------------------------------------

describe('bestStreak', () => {
  it('returns 0 for empty kills', () => {
    expect(bestStreak([])).toBe(0);
  });

  it('returns 1 for a single kill', () => {
    expect(bestStreak([killOn('2026-05-25')])).toBe(1);
  });

  it('returns 1 when all kills are on the same day', () => {
    const kills = [
      killOn('2026-05-25'),
      killOn('2026-05-25'),
      killOn('2026-05-25'),
    ];
    expect(bestStreak(kills)).toBe(1);
  });

  it('finds the longest consecutive run across gaps', () => {
    const kills = [
      killOn('2026-05-01'),
      killOn('2026-05-02'),
      // gap
      killOn('2026-05-10'),
      killOn('2026-05-11'),
      killOn('2026-05-12'),
      killOn('2026-05-13'),
      // gap
      killOn('2026-05-20'),
    ];
    expect(bestStreak(kills)).toBe(4);
  });

  it('is independent of input order', () => {
    const kills = [
      killOn('2026-05-13'),
      killOn('2026-05-01'),
      killOn('2026-05-12'),
      killOn('2026-05-02'),
      killOn('2026-05-11'),
      killOn('2026-05-10'),
    ];
    expect(bestStreak(kills)).toBe(4);
  });
});

// --- heatmapBuckets --------------------------------------------------------

describe('heatmapBuckets', () => {
  it('returns one entry per day in [from, to] inclusive', () => {
    const out = heatmapBuckets([], local(2026, 5, 24), local(2026, 5, 26));
    expect(out).toHaveLength(3);
    expect(out.map((e) => e.date)).toEqual([
      '2026-05-24',
      '2026-05-25',
      '2026-05-26',
    ]);
  });

  it('fills zero-count days with count: 0 and bucket: 0', () => {
    const out = heatmapBuckets([], local(2026, 5, 24), local(2026, 5, 24));
    expect(out).toEqual([{ date: '2026-05-24', count: 0, bucket: 0 }]);
  });

  it('bucket boundaries: 0→0, 1→1, 2→1, 3→2, 5→2, 6→3, 10→3', () => {
    /** @type {Array<{ count: number, expectedBucket: 0|1|2|3 }>} */
    const cases = [
      { count: 0, expectedBucket: 0 },
      { count: 1, expectedBucket: 1 },
      { count: 2, expectedBucket: 1 },
      { count: 3, expectedBucket: 2 },
      { count: 5, expectedBucket: 2 },
      { count: 6, expectedBucket: 3 },
      { count: 10, expectedBucket: 3 },
    ];
    for (const { count, expectedBucket } of cases) {
      const kills = Array.from({ length: count }, () => killOn('2026-05-25'));
      const [entry] = heatmapBuckets(
        kills,
        local(2026, 5, 25),
        local(2026, 5, 25)
      );
      expect(entry.count).toBe(count);
      expect(entry.bucket).toBe(expectedBucket);
    }
  });

  it('returns entries in chronological order', () => {
    const out = heatmapBuckets(
      [killOn('2026-05-26'), killOn('2026-05-24')],
      local(2026, 5, 23),
      local(2026, 5, 27)
    );
    expect(out.map((e) => e.date)).toEqual([
      '2026-05-23',
      '2026-05-24',
      '2026-05-25',
      '2026-05-26',
      '2026-05-27',
    ]);
  });

  it('crosses a DST boundary (spring forward) without losing a day', () => {
    // March 8 2026 is the US DST start (PST→PDT).
    // The clock jumps from 02:00 to 03:00 locally.
    const out = heatmapBuckets([], local(2026, 3, 7), local(2026, 3, 10));
    expect(out.map((e) => e.date)).toEqual([
      '2026-03-07',
      '2026-03-08',
      '2026-03-09',
      '2026-03-10',
    ]);
  });

  it('crosses a DST boundary (fall back) without duplicating a day', () => {
    // November 1 2026 is the US DST end (PDT→PST). 02:00 happens twice locally.
    const out = heatmapBuckets([], local(2026, 10, 31), local(2026, 11, 2));
    expect(out.map((e) => e.date)).toEqual([
      '2026-10-31',
      '2026-11-01',
      '2026-11-02',
    ]);
  });
});

// --- timezone / day boundary -----------------------------------------------

describe('day boundaries', () => {
  it('a kill at 23:59 local stays on that local day', () => {
    const next = logKill(empty, 't', local(2026, 5, 25, 23, 59));
    expect(next.kills[0].date).toBe('2026-05-25');
  });

  it('a kill at 00:01 the next local day stays on the next day', () => {
    const next = logKill(empty, 't', local(2026, 5, 26, 0, 1));
    expect(next.kills[0].date).toBe('2026-05-26');
  });

  it('currentStreak respects local date, not 24h windows', () => {
    // Kill at 23:59 on May 25, "now" is 00:01 on May 26 → both are different days,
    // but they are adjacent days, so streak should be 1 (today, May 26, has no kill yet
    // but yesterday May 25 does → grace period applies → 1).
    const next = logKill(empty, 't', local(2026, 5, 25, 23, 59));
    expect(currentStreak(next.kills, local(2026, 5, 26, 0, 1))).toBe(1);
  });
});

// --- purity / interface --------------------------------------------------

describe('module hygiene', () => {
  it('logKill does not mutate the kills array', () => {
    const seed = [killOn('2026-05-24')];
    const seeded = { kills: seed };
    const snapshot = [...seed];
    logKill(seeded, 't', local(2026, 5, 25));
    expect(seed).toEqual(snapshot);
  });
});
