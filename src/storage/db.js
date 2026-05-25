// @ts-check
/**
 * @file IndexedDB wrapper.
 *
 * The ONLY module in the codebase that talks to IndexedDB directly. Everything
 * else takes a `DbHandle` and treats storage as a small, named interface.
 *
 * Design choices:
 *   - One database per app (default name `goblin-killer`); tests pass a unique
 *     name to get isolated instances.
 *   - Schema is declarative (see `SCHEMA`). Versioning is integer-monotonic;
 *     additive migrations only — we never drop a store in a release.
 *   - The handle has 5 methods. If a consumer needs more, deepen this module
 *     instead of exposing IndexedDB primitives.
 *   - No transactions span multiple operations in v1. Each call is its own tx.
 *     When we need batched writes (rare), we'll add `batch(ops)` here.
 */

/**
 * @typedef {Object} IndexSchema
 * @property {string} name
 * @property {string | string[]} keyPath
 * @property {boolean} [unique]
 */

/**
 * @typedef {Object} StoreSchema
 * @property {string | string[]} keyPath
 * @property {IndexSchema[]} [indexes]
 */

/** @type {Record<string, StoreSchema>} */
const SCHEMA = {
  kills: {
    keyPath: 'id',
    indexes: [
      { name: 'byDate', keyPath: 'date' },
      { name: 'byKillTypeId', keyPath: 'killTypeId' },
    ],
  },
  kill_types: {
    keyPath: 'id',
    indexes: [{ name: 'byPosition', keyPath: 'position' }],
  },
  reps: {
    keyPath: 'id',
    indexes: [{ name: 'byDate', keyPath: 'date' }],
  },
  aborted_reps: {
    keyPath: 'id',
    indexes: [{ name: 'byDate', keyPath: 'date' }],
  },
  friction_points: {
    keyPath: 'id',
    indexes: [{ name: 'byDate', keyPath: 'date' }],
  },
  day_plans: {
    keyPath: 'date',
  },
  calendar_cache: {
    keyPath: 'id',
  },
  coach_reviews: {
    keyPath: 'id',
    indexes: [{ name: 'byCreatedAt', keyPath: 'createdAt' }],
  },
  daily_metric_defs: {
    keyPath: 'id',
    indexes: [{ name: 'byPosition', keyPath: 'position' }],
  },
  daily_metric_entries: {
    // Compound key gives natural upsert: re-writing (metricId, date) replaces.
    keyPath: ['metricId', 'date'],
  },
  settings: {
    keyPath: 'key',
  },
};

/** @type {readonly string[]} */
export const ALL_STORES = Object.freeze(Object.keys(SCHEMA));

const SCHEMA_VERSION = 1;
const DEFAULT_DB_NAME = 'goblin-killer';

/** @type {Map<string, Promise<DbHandle>>} */
const connections = new Map();

/**
 * @typedef {Object} QueryOptions
 * @property {string} [index]   Use this index instead of the primary key.
 * @property {IDBKeyRange | IDBValidKey} [range]   Restrict to this range.
 * @property {number} [limit]   Maximum rows to return.
 */

/**
 * @typedef {Object} DbHandle
 * @property {<T = unknown>(store: string, key: IDBValidKey) => Promise<T | undefined>} get
 * @property {(store: string, value: unknown) => Promise<void>} put
 * @property {<T = unknown>(store: string, options?: QueryOptions) => Promise<T[]>} query
 * @property {(store: string, key: IDBValidKey) => Promise<void>} delete
 * @property {(store: string) => Promise<void>} clear
 */

/**
 * Returns (and caches) a handle to the named IndexedDB database. Safe to call
 * many times; the same Promise is returned for the same name.
 *
 * @param {string} [name]
 * @returns {Promise<DbHandle>}
 */
export function db(name = DEFAULT_DB_NAME) {
  let connection = connections.get(name);
  if (!connection) {
    connection = openDb(name).catch((err) => {
      connections.delete(name);
      throw err;
    });
    connections.set(name, connection);
  }
  return connection;
}

/**
 * @param {string} name
 * @returns {Promise<DbHandle>}
 */
function openDb(name) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, SCHEMA_VERSION);
    request.onerror = () => reject(request.error);
    request.onblocked = () =>
      reject(new Error(`IndexedDB open blocked: ${name}`));
    request.onupgradeneeded = () => {
      const idb = request.result;
      for (const [storeName, schema] of Object.entries(SCHEMA)) {
        if (idb.objectStoreNames.contains(storeName)) continue;
        const store = idb.createObjectStore(storeName, {
          keyPath: schema.keyPath,
        });
        for (const index of schema.indexes ?? []) {
          store.createIndex(index.name, index.keyPath, {
            unique: index.unique ?? false,
          });
        }
      }
    };
    request.onsuccess = () => resolve(buildHandle(request.result));
  });
}

/**
 * @param {IDBDatabase} idb
 * @returns {DbHandle}
 */
function buildHandle(idb) {
  return {
    get(storeName, key) {
      return runReq(idb, storeName, 'readonly', (s) => s.get(key));
    },
    put(storeName, value) {
      return runReq(idb, storeName, 'readwrite', (s) => s.put(value)).then(
        () => undefined
      );
    },
    delete(storeName, key) {
      return runReq(idb, storeName, 'readwrite', (s) => s.delete(key)).then(
        () => undefined
      );
    },
    clear(storeName) {
      return runReq(idb, storeName, 'readwrite', (s) => s.clear()).then(
        () => undefined
      );
    },
    query(storeName, options = {}) {
      return new Promise((resolve, reject) => {
        const tx = idb.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        const source = options.index ? store.index(options.index) : store;
        const req = source.getAll(options.range, options.limit);
        req.onerror = () => reject(req.error);
        req.onsuccess = () => resolve(/** @type {any} */ (req.result));
      });
    },
  };
}

/**
 * @template T
 * @param {IDBDatabase} idb
 * @param {string} storeName
 * @param {IDBTransactionMode} mode
 * @param {(s: IDBObjectStore) => IDBRequest<T>} fn
 * @returns {Promise<T>}
 */
function runReq(idb, storeName, mode, fn) {
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const req = fn(store);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
}
