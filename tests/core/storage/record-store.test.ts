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

describe('record-store tuần tự hóa', () => {
  const ID = 'it_000000000001';
  const SNAP = {
    schemaVersion: 1,
    stores: {
      items: [
        {
          id: 'it_000000000009',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    },
  };

  it('NFR-REL-02 put không await rồi trash không mất cập nhật', async () => {
    const { make } = setup();
    const s = await make();
    await s.put<Item>('items', { id: ID, name: 'a' });
    void s.put<Item>('items', { id: ID, name: 'b' });
    await s.trash('items', ID);
    const r = s.get<Item>('items', ID, { includeTrashed: true });
    expect(r?.name).toBe('b');
    expect(r?.deletedAt).toBeDefined();
  });

  it('NFR-REL-02 hai put không await cùng id: kết quả là lần sau, createdAt từ lần đầu', async () => {
    const { make, clock } = setup();
    const s = await make();
    const p1 = s.put<Item>('items', { id: ID, name: 'one' });
    clock.set('2026-01-05T00:00:00.000Z');
    const p2 = s.put<Item>('items', { id: ID, name: 'two' });
    await Promise.all([p1, p2]);
    const r = s.get<Item>('items', ID);
    expect(r?.name).toBe('two');
    expect(r?.createdAt).toBe('2026-01-01T00:00:00.000Z');
  });

  it('NFR-REL-02 trash xếp hàng trong lúc replaceAll áp dụng lên dữ liệu mới', async () => {
    const { make } = setup();
    const s = await make();
    await s.put<Item>('items', { id: ID, name: 'a' });
    const rp = s.replaceAll(SNAP);
    const tr = s.trash('items', ID);
    await rp;
    await expect(tr).rejects.toMatchObject({ code: 'record.not_found' });
    expect(s.all('items').map((r) => r.id)).toEqual(['it_000000000009']);
  });

  it('NFR-REL-02 thao tác xếp trước replaceAll hoàn tất trước khi thay', async () => {
    const { make } = setup();
    const s = await make();
    void s.put<Item>('items', { id: ID, name: 'a' });
    await s.replaceAll(SNAP);
    expect(s.all('items').map((r) => r.id)).toEqual(['it_000000000009']);
  });

  it('NFR-REL-02 hai replaceAll đồng thời chạy theo thứ tự', async () => {
    const { make } = setup();
    const s = await make();
    const second = { ...SNAP, schemaVersion: 3 };
    await Promise.all([s.replaceAll(SNAP), s.replaceAll(second)]);
    expect(s.gen()).toBe(2);
    expect(s.schemaVersion()).toBe(3);
  });

  it('NFR-REL-02 một thao tác lỗi không làm hỏng hàng đợi', async () => {
    const { make } = setup();
    const s = await make();
    const bad = s.trash('items', 'it_nope00000000');
    const good = s.put<Item>('items', { id: ID, name: 'a' });
    await expect(bad).rejects.toThrow();
    await expect(good).resolves.toBeDefined();
  });

  it('NFR-REL-02 listener ném lỗi không làm hỏng ghi đã lưu và không chặn listener khác', async () => {
    const { make } = setup();
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const s = await make();
    const ok = vi.fn();
    s.subscribe(() => {
      throw new Error('listener');
    });
    s.subscribe(ok);
    await expect(s.put<Item>('items', { id: ID, name: 'a' })).resolves.toBeDefined();
    expect(ok).toHaveBeenCalledTimes(1);
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });

  it('batch hàm bất đồng bộ bị từ chối với record.async_batch', async () => {
    const { make } = setup();
    const s = await make();
    const fn = (async () => {}) as unknown as () => void;
    await expect(s.batch(fn)).rejects.toMatchObject({ code: 'record.async_batch' });
  });

  it('trash/restore bản ghi không có ném record.not_found, remove thì bỏ qua', async () => {
    const { make } = setup();
    const s = await make();
    await expect(s.trash('items', 'it_nope00000000')).rejects.toMatchObject({
      code: 'record.not_found',
    });
    await expect(s.restore('items', 'it_nope00000000')).rejects.toMatchObject({
      code: 'record.not_found',
    });
    await expect(s.remove('items', 'it_nope00000000')).resolves.toBeUndefined();
  });

  it('batch rỗng không gọi write và không thông báo', async () => {
    const { make, adapter } = setup();
    const write = vi.spyOn(adapter, 'write');
    const s = await make();
    const fn = vi.fn();
    s.subscribe(fn);
    await s.batch(() => {});
    expect(write).not.toHaveBeenCalled();
    expect(fn).not.toHaveBeenCalled();
  });

  it('NFR-REL-02 replaceAll lỗi thì bộ nhớ không đổi nhưng gen vẫn tăng', async () => {
    const { make, adapter } = setup();
    const failing: StorageAdapter = {
      ...adapter,
      load: () => adapter.load(),
      replace: async () => {
        throw new Error('nope');
      },
    };
    const s = await make(failing);
    await s.put<Item>('items', { id: ID, name: 'a' });
    await expect(s.replaceAll(SNAP)).rejects.toThrow('nope');
    expect(s.gen()).toBe(1);
    expect(s.schemaVersion()).toBe(1);
    expect(s.all('items').map((r) => r.id)).toEqual([ID]);
  });

  it('NFR-REL-02 replaceAll không await: gen đã tăng ngay', async () => {
    const { make } = setup();
    const s = await make();
    const p = s.replaceAll(SNAP);
    expect(s.gen()).toBe(1);
    await p;
    expect(s.gen()).toBe(1);
  });

  it('NFR-REL-02 replaceAll với dữ liệu không clone được trả promise bị từ chối', async () => {
    const { make } = setup();
    const s = await make();
    let p: Promise<void> | undefined;
    expect(() => {
      p = s.replaceAll({ schemaVersion: 1, stores: { items: [{ f: () => 1 } as never] } });
    }).not.toThrow();
    await expect(p).rejects.toThrow();
  });

  it('DAT-02 trash và restore đặt updatedAt = now', async () => {
    const ID = 'it_000000000001';
    const { make, clock } = setup();
    const s = await make();
    await s.put<Item>('items', { id: ID, name: 'a' });
    clock.set('2026-01-02T00:00:00.000Z');
    await s.trash('items', ID);
    expect(s.get('items', ID, { includeTrashed: true })?.updatedAt).toBe(
      '2026-01-02T00:00:00.000Z',
    );
    clock.set('2026-01-03T00:00:00.000Z');
    await s.restore('items', ID);
    expect(s.get('items', ID)?.updatedAt).toBe('2026-01-03T00:00:00.000Z');
    expect(s.get('items', ID)?.createdAt).toBe('2026-01-01T00:00:00.000Z');
  });
});
