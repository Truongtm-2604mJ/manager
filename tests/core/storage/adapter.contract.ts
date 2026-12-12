import { AppError } from '../../../src/core/errors';
import type { BaseRecord, Snapshot, StorageAdapter } from '../../../src/core/storage/types';

export type MakeAdapter = (stores: string[], initial?: Snapshot) => Promise<StorageAdapter>;

export function rec(id: string, extra: Record<string, unknown> = {}): BaseRecord {
  return {
    id,
    createdAt: '2026-12-12T00:00:00.000Z',
    updatedAt: '2026-12-12T00:00:00.000Z',
    ...extra,
  };
}

export function runAdapterContract(name: string, make: MakeAdapter): void {
  describe(`${name} hợp đồng StorageAdapter`, () => {
    it('FR-DATA-01 ghi rồi load lại thấy bản ghi', async () => {
      const a = await make(['tasks']);
      await a.write([{ store: 'tasks', put: rec('t_000000000001') }]);
      const snap = await a.load();
      expect(snap.stores.tasks.map((r) => r.id)).toEqual(['t_000000000001']);
    });

    it('write delete xóa bản ghi', async () => {
      const a = await make(['tasks']);
      await a.write([
        { store: 'tasks', put: rec('t_000000000001') },
        { store: 'tasks', put: rec('t_000000000002') },
      ]);
      await a.write([{ store: 'tasks', delete: 't_000000000001' }]);
      const snap = await a.load();
      expect(snap.stores.tasks.map((r) => r.id)).toEqual(['t_000000000002']);
    });

    it('NFR-REL-02 lô có thao tác lỗi thì không thao tác nào được lưu', async () => {
      const a = await make(['tasks']);
      await expect(
        a.write([
          { store: 'tasks', put: rec('t_000000000001') },
          { store: 'nope', put: rec('x_000000000001') },
        ]),
      ).rejects.toMatchObject({ code: 'storage.unknown_store' });
      await expect(
        a.write([
          { store: 'tasks', put: rec('t_000000000001') },
          { store: 'nope', put: rec('x_000000000001') },
        ]),
      ).rejects.toBeInstanceOf(AppError);
      const snap = await a.load();
      expect(snap.stores.tasks).toEqual([]);
    });

    it('replace thay toàn bộ dữ liệu và schemaVersion', async () => {
      const a = await make(['tasks', 'notes'], {
        schemaVersion: 1,
        stores: { tasks: [rec('t_000000000001')], notes: [rec('n_000000000001')] },
      });
      await a.replace({ schemaVersion: 3, stores: { tasks: [rec('t_000000000009')] } });
      const snap = await a.load();
      expect(snap.schemaVersion).toBe(3);
      expect(snap.stores.tasks.map((r) => r.id)).toEqual(['t_000000000009']);
      expect(snap.stores.notes).toEqual([]);
    });

    it('load trả đủ mọi store khai báo, store rỗng là []', async () => {
      const a = await make(['tasks', 'notes']);
      const snap = await a.load();
      expect(Object.keys(snap.stores).sort()).toEqual(['notes', 'tasks']);
      expect(snap.stores.tasks).toEqual([]);
      expect(snap.stores.notes).toEqual([]);
    });

    it('bản ghi trả ra là bản sao, sửa nó không đổi dữ liệu đã lưu', async () => {
      const a = await make(['tasks']);
      await a.write([{ store: 'tasks', put: rec('t_000000000001', { title: 'a' }) }]);
      const first = await a.load();
      (first.stores.tasks[0] as unknown as Record<string, unknown>).title = 'changed';
      const second = await a.load();
      expect((second.stores.tasks[0] as unknown as Record<string, unknown>).title).toBe('a');
    });

    it('bản ghi được put là bản sao, sửa đối tượng gốc sau đó không đổi dữ liệu đã lưu', async () => {
      const a = await make(['tasks']);
      const r = rec('t_000000000001', { title: 'a' });
      await a.write([{ store: 'tasks', put: r }]);
      (r as unknown as Record<string, unknown>).title = 'changed';
      const snap = await a.load();
      expect((snap.stores.tasks[0] as unknown as Record<string, unknown>).title).toBe('a');
    });

    it('NFR-REL-02 put bản ghi không có id chuỗi thì cả lô không được lưu', async () => {
      const a = await make(['tasks']);
      const bad = { createdAt: 'x', updatedAt: 'x' } as unknown as BaseRecord;
      await expect(
        a.write([
          { store: 'tasks', put: rec('t_000000000001') },
          { store: 'tasks', put: bad },
        ]),
      ).rejects.toThrow();
      const snap = await a.load();
      expect(snap.stores.tasks).toEqual([]);
    });
  });
}
