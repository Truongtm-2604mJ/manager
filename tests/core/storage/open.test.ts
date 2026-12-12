import { memoryAdapter } from '../../../src/core/storage/memory';
import { openRecordStore } from '../../../src/core/storage/open';
import type { StorageAdapter } from '../../../src/core/storage/types';
import { AppError } from '../../../src/core/errors';

const r = (id: string) => ({ id, createdAt: 'a', updatedAt: 'a' });
const up2 = {
  to: 2,
  up: (s: { schemaVersion: number; stores: Record<string, { id: string }[]> }) => ({
    ...s,
    stores: { tasks: s.stores.tasks.map((x) => ({ ...x, migrated: true })) },
  }),
} as never;

function spy(a: StorageAdapter) {
  const calls = { replace: 0, write: 0 };
  return {
    calls,
    adapter: {
      ...a,
      replace: (s) => (calls.replace++, a.replace(s)),
      write: (o) => (calls.write++, a.write(o)),
    } as StorageAdapter,
  };
}

describe('openRecordStore', () => {
  it('DAT-05 mở DB phiên bản cũ thì chạy chuyển đổi và lưu lại', async () => {
    const a = memoryAdapter(['tasks'], { schemaVersion: 1, stores: { tasks: [r('t1')] } });
    const store = await openRecordStore(a, { schemaVersion: 2, migrations: [up2] });
    expect(store.schemaVersion()).toBe(2);
    const snap = await a.load();
    expect(snap.schemaVersion).toBe(2);
    expect(snap.stores.tasks[0]).toMatchObject({ id: 't1', migrated: true });
  });

  it('DAT-05 DB mới hơn app thì từ chối storage.too_new, dữ liệu không đổi', async () => {
    const a = memoryAdapter(['tasks'], { schemaVersion: 3, stores: { tasks: [r('t1')] } });
    const s = spy(a);
    const err = await openRecordStore(s.adapter, { schemaVersion: 2, migrations: [up2] }).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe('storage.too_new');
    expect(s.calls).toEqual({ replace: 0, write: 0 });
    expect((await a.load()).schemaVersion).toBe(3);
  });

  it('cùng phiên bản thì không ghi gì', async () => {
    const a = memoryAdapter(['tasks'], { schemaVersion: 2, stores: { tasks: [r('t1')] } });
    const s = spy(a);
    const store = await openRecordStore(s.adapter, { schemaVersion: 2, migrations: [up2] });
    expect(store.all('tasks')).toHaveLength(1);
    expect(s.calls).toEqual({ replace: 0, write: 0 });
  });
});
