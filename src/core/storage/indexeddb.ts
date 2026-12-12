import { wrap, type IDBPDatabase, type IDBPTransaction } from 'idb';
import { AppError } from '../errors';
import type { BaseRecord, Snapshot, StorageAdapter, WriteOp } from './types';

const META = '_meta';
const SCHEMA_KEY = 'schemaVersion';
const OPEN_ATTEMPTS = 3;

/**
 * Opens the database. Missing object stores (and `_meta` with the initial schemaVersion) are
 * created inside the upgrade transaction itself, so a crash cannot leave stores without a version.
 *
 * - `versionchange` from another connection closes this one so that others can upgrade.
 * - If our own upgrade is blocked by a connection that does not close, the promise rejects with
 *   `AppError('storage.blocked')` instead of hanging; a connection that opens late is closed.
 */
function open(
  factory: IDBFactory,
  name: string,
  version: number | undefined,
  stores: string[],
  schemaVersion: number,
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = factory.open(name, version);
    let settled = false;
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(META)) {
        db.createObjectStore(META).put(schemaVersion, SCHEMA_KEY);
      }
      for (const s of stores) {
        if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
      }
    };
    req.onblocked = () => {
      if (settled) return;
      settled = true;
      reject(new AppError('storage.blocked', name));
    };
    req.onerror = () => {
      if (settled) return;
      settled = true;
      reject(req.error ?? new AppError('storage.open_failed', name));
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      if (settled) {
        db.close();
        return;
      }
      settled = true;
      resolve(db);
    };
  });
}

async function openWithStores(
  name: string,
  stores: string[],
  schemaVersion: number,
  factory: IDBFactory,
): Promise<IDBDatabase> {
  let lastError: unknown;
  for (let attempt = 0; attempt < OPEN_ATTEMPTS; attempt++) {
    try {
      const probe = await open(factory, name, undefined, stores, schemaVersion);
      if ([META, ...stores].every((s) => probe.objectStoreNames.contains(s))) return probe;
      const next = probe.version + 1;
      probe.close();
      return await open(factory, name, next, stores, schemaVersion);
    } catch (e) {
      // Another tab upgraded between probe and reopen: probe again.
      if (e instanceof DOMException && e.name === 'VersionError') {
        lastError = e;
        continue;
      }
      throw e;
    }
  }
  throw lastError;
}

type Tx = IDBPTransaction<unknown, string[], 'readwrite'>;

/**
 * Runs requests in one readwrite transaction. `build` registers each request via `track`, which
 * attaches a handler immediately so nothing rejects unhandled. The first failure aborts the
 * transaction (rollback) and the caller receives exactly that original error (never AbortError).
 */
function runTx(tx: Tx, build: (track: (p: Promise<unknown>) => void) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    let failure: unknown;
    let failed = false;
    const fail = (e: unknown): void => {
      if (failed) return;
      failed = true;
      failure = e;
      try {
        tx.abort();
      } catch {
        /* transaction already finished */
      }
    };
    tx.done.then(
      () => (failed ? reject(failure) : resolve()),
      (e: unknown) => reject(failed ? failure : e),
    );
    try {
      build((p) => {
        p.catch(fail);
      });
    } catch (e) {
      fail(e);
    }
  });
}

export async function indexedDbAdapter(
  name: string,
  stores: string[],
  schemaVersion: number,
  factory: IDBFactory = indexedDB,
): Promise<StorageAdapter> {
  const known = new Set(stores);
  const db = wrap(await openWithStores(name, stores, schemaVersion, factory)) as IDBPDatabase;

  function assertKnown(s: string): void {
    if (!known.has(s)) throw new AppError('storage.unknown_store', s);
  }

  return {
    async load(): Promise<Snapshot> {
      const tx = db.transaction([META, ...stores], 'readonly');
      const [version, ...lists] = await Promise.all([
        tx.objectStore(META).get(SCHEMA_KEY) as Promise<number | undefined>,
        ...stores.map((s) => tx.objectStore(s).getAll() as Promise<BaseRecord[]>),
        tx.done,
      ]);
      const out: Record<string, BaseRecord[]> = {};
      stores.forEach((s, i) => (out[s] = lists[i] as BaseRecord[]));
      return { schemaVersion: version ?? schemaVersion, stores: out };
    },
    async write(ops: WriteOp[]): Promise<void> {
      for (const op of ops) assertKnown(op.store);
      if (ops.length === 0) return;
      const tx = db.transaction([...new Set(ops.map((o) => o.store))], 'readwrite');
      await runTx(tx, (track) => {
        for (const op of ops) {
          const store = tx.objectStore(op.store);
          track('put' in op ? store.put(structuredClone(op.put)) : store.delete(op.delete));
        }
      });
    },
    async replace(snapshot: Snapshot): Promise<void> {
      for (const s of Object.keys(snapshot.stores)) assertKnown(s);
      const tx = db.transaction([META, ...stores], 'readwrite');
      await runTx(tx, (track) => {
        track(tx.objectStore(META).put(snapshot.schemaVersion, SCHEMA_KEY));
        for (const s of stores) {
          const store = tx.objectStore(s);
          track(store.clear());
          for (const r of snapshot.stores[s] ?? []) track(store.put(structuredClone(r)));
        }
      });
    },
    close() {
      db.close();
    },
  };
}
