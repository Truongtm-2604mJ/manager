import { wrap, type IDBPDatabase } from 'idb';
import { AppError } from '../errors';
import type { BaseRecord, Snapshot, StorageAdapter, WriteOp } from './types';

const META = '_meta';
const SCHEMA_KEY = 'schemaVersion';

function ensureStores(db: IDBPDatabase, stores: string[]): void {
  for (const s of [META, ...stores]) {
    if (!db.objectStoreNames.contains(s)) {
      db.createObjectStore(s, s === META ? undefined : { keyPath: 'id' });
    }
  }
}

function open(
  factory: IDBFactory,
  name: string,
  version: number | undefined,
  stores: string[],
): Promise<IDBPDatabase> {
  const req = factory.open(name, version);
  req.onupgradeneeded = () => ensureStores(wrap(req.result) as unknown as IDBPDatabase, stores);
  return wrap(req) as unknown as Promise<IDBPDatabase>;
}

async function openWithStores(
  name: string,
  stores: string[],
  factory: IDBFactory,
): Promise<IDBPDatabase> {
  const probe = await open(factory, name, undefined, stores);
  if ([META, ...stores].every((s) => probe.objectStoreNames.contains(s))) return probe;
  const next = probe.version + 1;
  probe.close();
  return open(factory, name, next, stores);
}

export async function indexedDbAdapter(
  name: string,
  stores: string[],
  schemaVersion: number,
  factory: IDBFactory = indexedDB,
): Promise<StorageAdapter> {
  const known = new Set(stores);
  const db = await openWithStores(name, stores, factory);

  if ((await db.get(META, SCHEMA_KEY)) === undefined) {
    await db.put(META, schemaVersion, SCHEMA_KEY);
  }

  function assertKnown(s: string): void {
    if (!known.has(s)) throw new AppError('storage.unknown_store', s);
  }

  return {
    async load(): Promise<Snapshot> {
      const tx = db.transaction([META, ...stores], 'readonly');
      const version = (await tx.objectStore(META).get(SCHEMA_KEY)) as number | undefined;
      const out: Record<string, BaseRecord[]> = {};
      for (const s of stores) out[s] = (await tx.objectStore(s).getAll()) as BaseRecord[];
      await tx.done;
      return { schemaVersion: version ?? schemaVersion, stores: out };
    },
    async write(ops: WriteOp[]): Promise<void> {
      for (const op of ops) assertKnown(op.store);
      if (ops.length === 0) return;
      const tx = db.transaction([...new Set(ops.map((o) => o.store))], 'readwrite');
      try {
        await Promise.all([
          ...ops.map((op) =>
            'put' in op
              ? tx.objectStore(op.store).put(structuredClone(op.put))
              : tx.objectStore(op.store).delete(op.delete),
          ),
          tx.done,
        ]);
      } catch (e) {
        try {
          tx.abort();
        } catch {
          /* already finished */
        }
        throw e;
      }
    },
    async replace(snapshot: Snapshot): Promise<void> {
      for (const s of Object.keys(snapshot.stores)) assertKnown(s);
      const tx = db.transaction([META, ...stores], 'readwrite');
      try {
        const jobs: Promise<unknown>[] = [
          tx.objectStore(META).put(snapshot.schemaVersion, SCHEMA_KEY),
        ];
        for (const s of stores) {
          const store = tx.objectStore(s);
          jobs.push(store.clear());
          for (const r of snapshot.stores[s] ?? []) jobs.push(store.put(structuredClone(r)));
        }
        await Promise.all([...jobs, tx.done]);
      } catch (e) {
        try {
          tx.abort();
        } catch {
          /* already finished */
        }
        throw e;
      }
    },
    close() {
      db.close();
    },
  };
}
