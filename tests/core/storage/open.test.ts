import { memoryAdapter } from '../../../src/core/storage/memory';
import { openRecordStore } from '../../../src/core/storage/open';
import type { Migration } from '../../../src/core/migrate/migrate';
import type { StorageAdapter } from '../../../src/core/storage/types';
import { AppError } from '../../../src/core/errors';

const r = (id: string) => ({ id, createdAt: 'a', updatedAt: 'a' });
const up2: Migration = {
  to: 2,
  up: (s) => ({
    ...s,
    stores: {
      tasks: (s.stores.tasks ?? []).map((x) => ({ ...x, migrated: true })),
    },
  }),
};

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

  it('migration lỗi thì không ghi gì, dữ liệu giữ nguyên', async () => {
    const a = memoryAdapter(['tasks'], { schemaVersion: 1, stores: { tasks: [r('t1')] } });
    const s = spy(a);
    const bad: Migration = {
      to: 2,
      up: () => {
        throw new Error('boom');
      },
    };
    await expect(
      openRecordStore(s.adapter, { schemaVersion: 2, migrations: [bad] }),
    ).rejects.toThrow('boom');
    expect(s.calls).toEqual({ replace: 0, write: 0 });
    expect((await a.load()).schemaVersion).toBe(1);
  });

  it('beforeUpgrade nhận dữ liệu kiểu cũ và chạy xong trước khi thay dữ liệu', async () => {
    const a = memoryAdapter(['tasks'], { schemaVersion: 1, stores: { tasks: [r('t1')] } });
    const s = spy(a);
    const order: string[] = [];
    let seen: unknown;
    await openRecordStore(s.adapter, {
      schemaVersion: 2,
      migrations: [up2],
      beforeUpgrade: async (old) => {
        seen = old;
        await Promise.resolve();
        order.push(`before:${s.calls.replace}`);
      },
    });
    order.push(`after:${s.calls.replace}`);
    expect(order).toEqual(['before:0', 'after:1']);
    expect(seen).toMatchObject({ schemaVersion: 1, stores: { tasks: [{ id: 't1' }] } });
    expect((seen as { stores: { tasks: object[] } }).stores.tasks[0]).not.toHaveProperty(
      'migrated',
    );
  });

  it('beforeUpgrade ném lỗi thì không chuyển: dữ liệu và phiên bản cũ còn nguyên', async () => {
    const a = memoryAdapter(['tasks'], { schemaVersion: 1, stores: { tasks: [r('t1')] } });
    const s = spy(a);
    await expect(
      openRecordStore(s.adapter, {
        schemaVersion: 2,
        migrations: [up2],
        beforeUpgrade: () => Promise.reject(new Error('không lưu được bản sao')),
      }),
    ).rejects.toThrow('không lưu được bản sao');
    expect(s.calls).toEqual({ replace: 0, write: 0 });
    const snap = await a.load();
    expect(snap.schemaVersion).toBe(1);
    expect(snap.stores.tasks[0]).not.toHaveProperty('migrated');
  });

  it('beforeUpgrade không được gọi khi phiên bản đã đúng', async () => {
    const a = memoryAdapter(['tasks'], { schemaVersion: 2, stores: { tasks: [r('t1')] } });
    let called = 0;
    await openRecordStore(a, {
      schemaVersion: 2,
      migrations: [up2],
      beforeUpgrade: async () => {
        called++;
      },
    });
    expect(called).toBe(0);
  });
});
