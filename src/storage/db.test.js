// @ts-check
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { db, ALL_STORES } from './db.js';

/** @type {string} */
let testDbName;
/** @type {Awaited<ReturnType<typeof db>>} */
let store;

beforeEach(async () => {
  testDbName = `test-${Math.random().toString(36).slice(2)}-${Date.now()}`;
  store = await db(testDbName);
});

describe('ALL_STORES', () => {
  it('exposes exactly the 11 stores the app needs', () => {
    expect(new Set(ALL_STORES)).toEqual(
      new Set([
        'kills',
        'kill_types',
        'reps',
        'aborted_reps',
        'friction_points',
        'day_plans',
        'calendar_cache',
        'coach_reviews',
        'daily_metric_defs',
        'daily_metric_entries',
        'settings',
      ])
    );
    expect(ALL_STORES.length).toBe(11);
  });
});

describe('db() — basic CRUD', () => {
  it('put then get returns the value', async () => {
    const row = {
      id: 'k1',
      killTypeId: 't1',
      date: '2026-05-25',
      loggedAt: 1716671100000,
    };
    await store.put('kills', row);
    const got = /** @type {typeof row | undefined} */ (
      await store.get('kills', 'k1')
    );
    expect(got).toEqual(row);
  });

  it('get returns undefined for a missing key', async () => {
    const got = await store.get('kills', 'does-not-exist');
    expect(got).toBeUndefined();
  });

  it('put overwrites a row with the same keyPath value', async () => {
    await store.put('kills', {
      id: 'a',
      date: '2026-05-25',
      killTypeId: 't',
      loggedAt: 1,
    });
    await store.put('kills', {
      id: 'a',
      date: '2026-05-26',
      killTypeId: 't',
      loggedAt: 2,
    });
    const got = /** @type {{ date: string } | undefined} */ (
      await store.get('kills', 'a')
    );
    expect(got?.date).toBe('2026-05-26');
  });

  it('delete removes a row', async () => {
    await store.put('kills', {
      id: 'a',
      date: '2026-05-25',
      killTypeId: 't',
      loggedAt: 1,
    });
    await store.delete('kills', 'a');
    expect(await store.get('kills', 'a')).toBeUndefined();
  });

  it('clear empties a store', async () => {
    await store.put('kills', {
      id: 'a',
      date: '2026-05-25',
      killTypeId: 't',
      loggedAt: 1,
    });
    await store.put('kills', {
      id: 'b',
      date: '2026-05-26',
      killTypeId: 't',
      loggedAt: 2,
    });
    await store.clear('kills');
    expect(await store.query('kills')).toEqual([]);
  });
});

describe('db() — query', () => {
  it('returns all rows when no options given', async () => {
    await store.put('kills', {
      id: 'a',
      date: '2026-05-25',
      killTypeId: 't',
      loggedAt: 1,
    });
    await store.put('kills', {
      id: 'b',
      date: '2026-05-26',
      killTypeId: 't',
      loggedAt: 2,
    });
    const rows = /** @type {Array<{ id: string }>} */ (await store.query('kills'));
    expect(rows.map((r) => r.id).sort()).toEqual(['a', 'b']);
  });

  it('orders by the given index (ascending)', async () => {
    await store.put('kills', {
      id: 'late',
      date: '2026-05-27',
      killTypeId: 't',
      loggedAt: 3,
    });
    await store.put('kills', {
      id: 'early',
      date: '2026-05-25',
      killTypeId: 't',
      loggedAt: 1,
    });
    await store.put('kills', {
      id: 'mid',
      date: '2026-05-26',
      killTypeId: 't',
      loggedAt: 2,
    });
    const rows = /** @type {Array<{ id: string }>} */ (
      await store.query('kills', { index: 'byDate' })
    );
    expect(rows.map((r) => r.id)).toEqual(['early', 'mid', 'late']);
  });

  it('filters by index range', async () => {
    await store.put('kills', {
      id: 'a',
      date: '2026-05-24',
      killTypeId: 't',
      loggedAt: 1,
    });
    await store.put('kills', {
      id: 'b',
      date: '2026-05-25',
      killTypeId: 't',
      loggedAt: 2,
    });
    await store.put('kills', {
      id: 'c',
      date: '2026-05-26',
      killTypeId: 't',
      loggedAt: 3,
    });
    await store.put('kills', {
      id: 'd',
      date: '2026-05-27',
      killTypeId: 't',
      loggedAt: 4,
    });
    const rows = /** @type {Array<{ id: string }>} */ (
      await store.query('kills', {
        index: 'byDate',
        range: IDBKeyRange.bound('2026-05-25', '2026-05-26'),
      })
    );
    expect(rows.map((r) => r.id)).toEqual(['b', 'c']);
  });
});

describe('db() — store-specific schemas', () => {
  it('daily_metric_entries uses compound [metricId, date] key for upsert semantics', async () => {
    await store.put('daily_metric_entries', {
      metricId: 'm1',
      date: '2026-05-25',
      value: 3,
    });
    await store.put('daily_metric_entries', {
      metricId: 'm1',
      date: '2026-05-25',
      value: 5,
    });
    await store.put('daily_metric_entries', {
      metricId: 'm1',
      date: '2026-05-26',
      value: 2,
    });
    const rows = /** @type {Array<{ value: number; date: string }>} */ (
      await store.query('daily_metric_entries')
    );
    expect(rows).toHaveLength(2);
    const may25 = rows.find((r) => r.date === '2026-05-25');
    expect(may25?.value).toBe(5);
  });

  it('day_plans is keyed by the date string', async () => {
    await store.put('day_plans', {
      date: '2026-05-26',
      targets: ['ship I-1', 'eat lunch'],
    });
    const got = /** @type {{ targets: string[] } | undefined} */ (
      await store.get('day_plans', '2026-05-26')
    );
    expect(got?.targets).toEqual(['ship I-1', 'eat lunch']);
  });

  it('settings is keyed by `key`', async () => {
    await store.put('settings', { key: 'groqApiKey', value: 'gsk_xxx' });
    const got = /** @type {{ value: string } | undefined} */ (
      await store.get('settings', 'groqApiKey')
    );
    expect(got?.value).toBe('gsk_xxx');
  });
});

describe('db() — connection lifecycle', () => {
  it('reopening the same database returns existing data', async () => {
    await store.put('kills', {
      id: 'persisted',
      date: '2026-05-25',
      killTypeId: 't',
      loggedAt: 1,
    });
    const store2 = await db(testDbName);
    const got = /** @type {{ id: string } | undefined} */ (
      await store2.get('kills', 'persisted')
    );
    expect(got?.id).toBe('persisted');
  });

  it('different database names yield isolated data', async () => {
    await store.put('kills', {
      id: 'isolated',
      date: '2026-05-25',
      killTypeId: 't',
      loggedAt: 1,
    });
    const otherStore = await db(`${testDbName}-other`);
    const got = await otherStore.get('kills', 'isolated');
    expect(got).toBeUndefined();
  });
});
