import { AppError } from '../errors';

export interface KeyValue {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  del(key: string): Promise<void>;
}

export function memoryKv(): KeyValue {
  const m = new Map<string, unknown>();
  return {
    async get<T>(key: string) {
      return m.has(key) ? (structuredClone(m.get(key)) as T) : undefined;
    },
    async set(key, value) {
      m.set(key, structuredClone(value));
    },
    async del(key) {
      m.delete(key);
    },
  };
}

const STORE = 'kv';

function openDb(factory: IDBFactory, name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = factory.open(name, 1);
    let settled = false;
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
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

export async function indexedDbKv(
  dbName: string,
  factory: IDBFactory = indexedDB,
): Promise<KeyValue> {
  const db = await openDb(factory, dbName);
  function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest): Promise<T> {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = f(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result as T);
      tx.onerror = () => reject(tx.error ?? req.error);
      tx.onabort = () => reject(tx.error ?? new AppError('storage.aborted', dbName));
    });
  }
  return {
    get: <T>(key: string) => run<T | undefined>('readonly', (s) => s.get(key)),
    set: async (key, value) => {
      await run('readwrite', (s) => s.put(structuredClone(value), key));
    },
    del: async (key) => {
      await run('readwrite', (s) => s.delete(key));
    },
  };
}
