import { describe, expect, it, vi } from 'vitest';
import { createRecordStore } from '../../../src/core/storage/record-store';
import { memoryAdapter } from '../../../src/core/storage/memory';
import type { BaseRecord, StorageAdapter } from '../../../src/core/storage/types';

interface Item extends BaseRecord {
  name: string;
}

const STORES = ['items', 'other'];

function setup(start = '2026-01-01T00:00:00.000Z') {
  let t = new Date(start);
  const adapter = memoryAdapter(STORES);
  const clock = {
    set: (iso: string) => {
      t = new Date(iso);
    },
  };
  const make = (a: StorageAdapter = adapter) => createRecordStore(a, { now: () => t });
  return { adapter, clock, make };
}

describe('record-store', () => {
  it('DAT-02 put bản ghi mới đặt createdAt = updatedAt = now', async () => {
    const { make } = setup();
    const s = await make();
    const r = await s.put<Item>('items', { id: 'it_000000000001', name: 'a' });
    expect(r.createdAt).toBe('2026-01-01T00:00:00.000Z');
    expect(r.updatedAt).toBe('2026-01-01T00:00:00.000Z');
  });

  it('DAT-02 put bản ghi đã có giữ createdAt, đổi updatedAt', async () => {
    const { make, clock } = setup();
    const s = await make();
    await s.put<Item>('items', { id: 'it_000000000001', name: 'a' });
    clock.set('2026-01-02T00:00:00.000Z');
    const r = await s.put<Item>('items', { id: 'it_000000000001', name: 'b' });
    expect(r.createdAt).toBe('2026-01-01T00:00:00.000Z');
    expect(r.updatedAt).toBe('2026-01-02T00:00:00.000Z');
    expect(s.get<Item>('items', 'it_000000000001')?.name).toBe('b');
  });

  it('FR-DATA-01 put ghi xuống adapter ngay', async () => {
    const { make, adapter } = setup();
    const s = await make();
    await s.put<Item>('items', { id: 'it_000000000001', name: 'a' });
    const snap = await adapter.load();
    expect(snap.stores.items).toHaveLength(1);
    const s2 = await make();
    expect(s2.get<Item>('items', 'it_000000000001')?.name).toBe('a');
  });

  it('trash ẩn khỏi all/get, includeTrashed thì thấy, restore hiện lại', async () => {
    const { make } = setup();
    const s = await make();
    await s.put<Item>('items', { id: 'it_000000000001', name: 'a' });
    await s.trash('items', 'it_000000000001');
    expect(s.all('items')).toHaveLength(0);
    expect(s.get('items', 'it_000000000001')).toBeUndefined();
    expect(s.all('items', { includeTrashed: true })).toHaveLength(1);
    expect(s.get('items', 'it_000000000001', { includeTrashed: true })?.deletedAt).toBe(
      '2026-01-01T00:00:00.000Z',
    );
    await s.restore('items', 'it_000000000001');
    expect(s.all('items')).toHaveLength(1);
    expect(s.get('items', 'it_000000000001')?.deletedAt).toBeUndefined();
  });

  it('remove xóa hẳn bản ghi', async () => {
    const { make, adapter } = setup();
    const s = await make();
    await s.put<Item>('items', { id: 'it_000000000001', name: 'a' });
    await s.remove('items', 'it_000000000001');
    expect(s.all('items', { includeTrashed: true })).toHaveLength(0);
    expect((await adapter.load()).stores.items).toHaveLength(0);
  });

  it('DAT-01 purgeTrash chỉ xóa bản ghi trong thùng rác quá 30 ngày', async () => {
    const { make, clock } = setup('2026-01-01T00:00:00.000Z');
    const s = await make();
    await s.put<Item>('items', { id: 'it_000000000001', name: 'old' });
    await s.put<Item>('items', { id: 'it_000000000002', name: 'live' });
    await s.trash('items', 'it_000000000001');
    clock.set('2026-01-30T00:00:00.000Z'); // 29 ngày
    await s.put<Item>('items', { id: 'it_000000000003', name: 'recent' });
    await s.trash('items', 'it_000000000003');
    expect(await s.purgeTrash()).toBe(0);
    expect(s.all('items', { includeTrashed: true })).toHaveLength(3);
    clock.set('2026-02-01T00:00:00.000Z'); // 31 ngày với bản ghi đầu, 2 ngày với bản ghi sau
    expect(await s.purgeTrash()).toBe(1);
    const ids = s
      .all('items', { includeTrashed: true })
      .map((r) => r.id)
      .sort();
    expect(ids).toEqual(['it_000000000002', 'it_000000000003']);
  });

  it('NFR-REL-02 adapter ném lỗi thì bộ nhớ không đổi', async () => {
    const { make, adapter } = setup();
    let writes = 0;
    const flaky: StorageAdapter = {
      ...adapter,
      load: () => adapter.load(),
      write: async (ops) => {
        writes += 1;
        if (writes === 2) throw new Error('disk full');
        return adapter.write(ops);
      },
    };
    const s = await make(flaky);
    await s.put<Item>('items', { id: 'it_000000000001', name: 'a' });
    const listener = vi.fn();
    s.subscribe(listener);
    await expect(s.put<Item>('items', { id: 'it_000000000001', name: 'b' })).rejects.toThrow(
      'disk full',
    );
    expect(s.get<Item>('items', 'it_000000000001')?.name).toBe('a');
    expect(listener).not.toHaveBeenCalled();
  });

  it('NFR-REL-02 batch lỗi ghi thì bộ nhớ trở về như trước lô', async () => {
    const { make, adapter } = setup();
    const failing: StorageAdapter = {
      ...adapter,
      load: () => adapter.load(),
      write: async () => {
        throw new Error('boom');
      },
    };
    const s = await make(failing);
    await expect(
      s.batch((tx) => {
        tx.put<Item>('items', { id: 'it_000000000001', name: 'a' });
      }),
    ).rejects.toThrow('boom');
    expect(s.all('items', { includeTrashed: true })).toHaveLength(0);
  });

  it('batch gom thành đúng một lần write', async () => {
    const { make, adapter } = setup();
    const write = vi.spyOn(adapter, 'write');
    const s = await make();
    const listener = vi.fn();
    s.subscribe(listener);
    await s.batch((tx) => {
      tx.put<Item>('items', { id: 'it_000000000001', name: 'a' });
      tx.put<Item>('other', { id: 'ot_000000000001', name: 'b' });
      tx.trash('items', 'it_000000000001');
    });
    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.calls[0]?.[0]).toHaveLength(3);
    expect(s.all('items')).toHaveLength(0);
    expect(s.all('items', { includeTrashed: true })).toHaveLength(1);
    expect(s.all('other')).toHaveLength(1);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('replaceAll tăng gen và thay dữ liệu', async () => {
    const { make, adapter } = setup();
    const s = await make();
    await s.put<Item>('items', { id: 'it_000000000001', name: 'a' });
    expect(s.gen()).toBe(0);
    await s.replaceAll({
      schemaVersion: 2,
      stores: {
        items: [
          {
            id: 'it_000000000009',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      },
    });
    expect(s.gen()).toBe(1);
    expect(s.all('items').map((r) => r.id)).toEqual(['it_000000000009']);
    expect(s.schemaVersion()).toBe(2);
    expect((await adapter.load()).schemaVersion).toBe(2);
  });

  it('subscribe được gọi sau put, hủy đăng ký thì không gọi nữa', async () => {
    const { make } = setup();
    const s = await make();
    const fn = vi.fn();
    const off = s.subscribe(fn);
    await s.put<Item>('items', { id: 'it_000000000001', name: 'a' });
    expect(fn).toHaveBeenCalledTimes(1);
    off();
    await s.put<Item>('items', { id: 'it_000000000002', name: 'b' });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('all trả bản sao', async () => {
    const { make } = setup();
    const s = await make();
    await s.put<Item>('items', { id: 'it_000000000001', name: 'a' });
    const list = s.all<Item>('items');
    list[0]!.name = 'hacked';
    list.pop();
    expect(s.get<Item>('items', 'it_000000000001')?.name).toBe('a');
    expect(s.all('items')).toHaveLength(1);
    const snap = s.snapshot();
    snap.stores.items!.length = 0;
    expect(s.all('items')).toHaveLength(1);
  });
});
