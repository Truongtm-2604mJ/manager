import { AppError } from '../errors';
import { nowIso } from '../util/date';
import type { BaseRecord, Snapshot, StorageAdapter, WriteOp } from './types';

export const TRASH_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

type Input<T extends BaseRecord> = Omit<T, 'createdAt' | 'updatedAt'> &
  Partial<Pick<T, 'createdAt' | 'updatedAt'>>;

export interface RecordTx {
  put<T extends BaseRecord>(store: string, rec: Input<T>): T;
  trash(store: string, id: string): void;
  restore(store: string, id: string): void;
  remove(store: string, id: string): void;
}

export interface RecordStore {
  all<T extends BaseRecord>(store: string, opts?: { includeTrashed?: boolean }): T[];
  get<T extends BaseRecord>(
    store: string,
    id: string,
    opts?: { includeTrashed?: boolean },
  ): T | undefined;
  put<T extends BaseRecord>(store: string, rec: Input<T>): Promise<T>;
  trash(store: string, id: string): Promise<void>;
  restore(store: string, id: string): Promise<void>;
  remove(store: string, id: string): Promise<void>;
  purgeTrash(): Promise<number>;
  batch(fn: (tx: RecordTx) => void): Promise<void>;
  snapshot(): Snapshot;
  replaceAll(s: Snapshot): Promise<void>;
  gen(): number;
  subscribe(fn: () => void): () => void;
  schemaVersion(): number;
}

const clone = <T>(v: T): T => structuredClone(v);

export async function createRecordStore(
  adapter: StorageAdapter,
  opts: { now?: () => Date } = {},
): Promise<RecordStore> {
  const now = opts.now ?? (() => new Date());
  const initial = await adapter.load();
  let version = initial.schemaVersion;
  let data = new Map<string, Map<string, BaseRecord>>();
  let generation = 0;
  const listeners = new Set<() => void>();

  function load(s: Snapshot): void {
    data = new Map();
    for (const [name, recs] of Object.entries(s.stores)) {
      data.set(name, new Map(recs.map((r) => [r.id, clone(r)])));
    }
  }
  load(initial);

  const notify = (): void => {
    for (const fn of [...listeners]) {
      try {
        fn();
      } catch (e) {
        console.error('record-store listener failed', e);
      }
    }
  };

  /** FIFO queue: each mutation derives from the state left by the previous one. */
  let tail: Promise<unknown> = Promise.resolve();
  function enqueue<R>(job: () => Promise<R>): Promise<R> {
    const p = tail.then(job);
    tail = p.catch(() => undefined);
    return p;
  }

  /** Runs `fn` against an overlay; writes to the adapter first, then commits to memory. */
  async function run<R>(fn: (tx: RecordTx) => R, at: string): Promise<R> {
    const ops: WriteOp[] = [];
    const overlay = new Map<string, Map<string, BaseRecord | null>>();
    const lookup = (store: string, id: string): BaseRecord | undefined => {
      const o = overlay.get(store)?.get(id);
      if (o !== undefined) return o ?? undefined;
      return data.get(store)?.get(id);
    };
    const stage = (store: string, id: string, rec: BaseRecord | null): void => {
      let m = overlay.get(store);
      if (!m) overlay.set(store, (m = new Map()));
      m.set(id, rec);
      ops.push(rec ? { store, put: clone(rec) } : { store, delete: id });
    };
    const mustGet = (store: string, id: string): BaseRecord => {
      const r = lookup(store, id);
      if (!r) throw new AppError('record.not_found', `${store}/${id}`);
      return r;
    };
    const tx: RecordTx = {
      put<T extends BaseRecord>(store: string, rec: Input<T>): T {
        const prev = lookup(store, rec.id);
        const full = {
          ...clone(rec),
          createdAt: prev ? prev.createdAt : at,
          updatedAt: at,
        } as unknown as T;
        stage(store, full.id, full);
        return clone(full);
      },
      trash(store, id) {
        const r = mustGet(store, id);
        stage(store, id, { ...r, deletedAt: at, updatedAt: at });
      },
      restore(store, id) {
        const rec = { ...mustGet(store, id), updatedAt: at };
        delete rec.deletedAt;
        stage(store, id, rec);
      },
      remove(store, id) {
        if (lookup(store, id)) stage(store, id, null);
      },
    };
    const result = fn(tx);
    if (result instanceof Promise) {
      void result.catch(() => undefined);
      throw new AppError('record.async_batch');
    }
    if (ops.length === 0) return result;
    await adapter.write(ops);
    for (const [store, m] of overlay) {
      let inner = data.get(store);
      if (!inner) data.set(store, (inner = new Map()));
      for (const [id, rec] of m) {
        if (rec) inner.set(id, rec);
        else inner.delete(id);
      }
    }
    notify();
    return result;
  }

  return {
    all<T extends BaseRecord>(store: string, o?: { includeTrashed?: boolean }): T[] {
      const out: T[] = [];
      for (const r of data.get(store)?.values() ?? []) {
        if (r.deletedAt && !o?.includeTrashed) continue;
        out.push(clone(r) as T);
      }
      return out;
    },
    get<T extends BaseRecord>(
      store: string,
      id: string,
      o?: { includeTrashed?: boolean },
    ): T | undefined {
      const r = data.get(store)?.get(id);
      if (!r || (r.deletedAt && !o?.includeTrashed)) return undefined;
      return clone(r) as T;
    },
    put: (store, rec) => {
      const at = nowIso(now());
      return enqueue(() => run((tx) => tx.put(store, rec), at));
    },
    trash: (store, id) => {
      const at = nowIso(now());
      return enqueue(() => run((tx) => tx.trash(store, id), at));
    },
    restore: (store, id) => {
      const at = nowIso(now());
      return enqueue(() => run((tx) => tx.restore(store, id), at));
    },
    remove: (store, id) => {
      const at = nowIso(now());
      return enqueue(() => run((tx) => tx.remove(store, id), at));
    },
    async purgeTrash() {
      const at = nowIso(now());
      const cutoff = now().getTime() - TRASH_DAYS * DAY_MS;
      let n = 0;
      await enqueue(() =>
        run((tx) => {
          for (const [store, inner] of data) {
            for (const r of inner.values()) {
              if (r.deletedAt && Date.parse(r.deletedAt) < cutoff) {
                tx.remove(store, r.id);
                n += 1;
              }
            }
          }
        }, at),
      );
      return n;
    },
    async batch(fn) {
      const at = nowIso(now());
      await enqueue(() => run(fn, at));
    },
    snapshot() {
      const stores: Record<string, BaseRecord[]> = {};
      for (const [name, inner] of data) stores[name] = [...inner.values()].map(clone);
      return { schemaVersion: version, stores };
    },
    replaceAll(s) {
      // Bumped synchronously and kept on failure: a sync that captured gen must see the change.
      generation += 1;
      return enqueue(async () => {
        const copy = clone(s);
        await adapter.replace(copy);
        load(copy);
        version = copy.schemaVersion;
        notify();
      });
    },
    gen: () => generation,
    subscribe(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    schemaVersion: () => version,
  };
}
