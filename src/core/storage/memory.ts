import { AppError } from '../errors';
import type { BaseRecord, Snapshot, StorageAdapter, WriteOp } from './types';

const clone = <T>(v: T): T => structuredClone(v);

export function memoryAdapter(stores: string[], initial?: Snapshot): StorageAdapter {
  const known = new Set(stores);
  let schemaVersion = initial?.schemaVersion ?? 1;
  let data = new Map<string, Map<string, BaseRecord>>();

  function build(snapshot?: Snapshot): Map<string, Map<string, BaseRecord>> {
    const m = new Map<string, Map<string, BaseRecord>>();
    for (const s of stores) {
      const inner = new Map<string, BaseRecord>();
      for (const r of snapshot?.stores[s] ?? []) inner.set(r.id, clone(r));
      m.set(s, inner);
    }
    return m;
  }

  function assertKnown(name: string): void {
    if (!known.has(name)) throw new AppError('storage.unknown_store', name);
  }

  data = build(initial);

  return {
    async load() {
      const out: Record<string, BaseRecord[]> = {};
      for (const [s, inner] of data) out[s] = [...inner.values()].map(clone);
      return { schemaVersion, stores: out };
    },
    async write(ops: WriteOp[]) {
      for (const op of ops) {
        assertKnown(op.store);
        if ('put' in op && typeof (op.put as { id?: unknown }).id !== 'string') {
          throw new AppError('storage.invalid_record', op.store);
        }
      }
      for (const op of ops) {
        const inner = data.get(op.store);
        if (!inner) continue;
        if ('put' in op) inner.set(op.put.id, clone(op.put));
        else inner.delete(op.delete);
      }
    },
    async replace(snapshot: Snapshot) {
      for (const s of Object.keys(snapshot.stores)) assertKnown(s);
      data = build(snapshot);
      schemaVersion = snapshot.schemaVersion;
    },
    close() {},
  };
}
