import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { indexedDbAdapter } from '../../../src/core/storage/indexeddb';
import { rec, runAdapterContract } from './adapter.contract';

let factory: IDBFactory;
beforeEach(() => {
  factory = new IDBFactory();
});

async function open(stores: string[], version = 1) {
  return indexedDbAdapter('test-db', stores, version, factory);
}

runAdapterContract('indexedDbAdapter', async (stores, initial) => {
  const a = await open(stores);
  if (initial) await a.replace(initial);
  return a;
});

describe('indexedDbAdapter', () => {
  it('FR-DATA-01 mở lại adapter mới trên cùng nguồn vẫn thấy bản ghi', async () => {
    const a = await open(['tasks']);
    await a.write([{ store: 'tasks', put: rec('t_000000000001') }]);
    a.close();
    const b = await open(['tasks']);
    const snap = await b.load();
    expect(snap.stores.tasks.map((r) => r.id)).toEqual(['t_000000000001']);
  });

  it('DB mới có schemaVersion bằng tham số, mở lại giữ nguyên giá trị đã lưu', async () => {
    const a = await open(['tasks'], 2);
    expect((await a.load()).schemaVersion).toBe(2);
    a.close();
    const b = await open(['tasks'], 5);
    expect((await b.load()).schemaVersion).toBe(2);
  });

  it('mở lại với store mới thì tạo store còn thiếu và giữ dữ liệu cũ', async () => {
    const a = await open(['tasks']);
    await a.write([{ store: 'tasks', put: rec('t_000000000001') }]);
    a.close();
    const b = await open(['tasks', 'notes']);
    const snap = await b.load();
    expect(snap.stores.notes).toEqual([]);
    expect(snap.stores.tasks).toHaveLength(1);
  });
});

describe('indexedDbAdapter lỗi trong giao dịch và mở/nâng cấp', () => {
  const bad = { createdAt: 'x', updatedAt: 'x' } as unknown as ReturnType<typeof rec>;

  it('NFR-REL-02 write lỗi giữa giao dịch: ném đúng một lỗi, DB không đổi', async () => {
    const a = await open(['tasks']);
    await expect(
      a.write([
        { store: 'tasks', put: rec('t_000000000001') },
        { store: 'tasks', put: bad },
      ]),
    ).rejects.toBeDefined();
    await new Promise((r) => setTimeout(r, 20));
    expect((await a.load()).stores.tasks).toEqual([]);
  });

  it('NFR-REL-02 replace lỗi giữa giao dịch: dữ liệu và schemaVersion cũ còn nguyên', async () => {
    const a = await open(['tasks'], 1);
    await a.write([{ store: 'tasks', put: rec('t_000000000001') }]);
    await expect(
      a.replace({ schemaVersion: 9, stores: { tasks: [rec('t_000000000002'), bad] } }),
    ).rejects.toBeDefined();
    await new Promise((r) => setTimeout(r, 20));
    const snap = await a.load();
    expect(snap.schemaVersion).toBe(1);
    expect(snap.stores.tasks.map((r) => r.id)).toEqual(['t_000000000001']);
  });

  it('thêm store khi kết nối khác không chịu đóng thì từ chối storage.blocked, không treo', async () => {
    const a = await open(['tasks']);
    a.close();
    const raw = factory.open('test-db');
    const held = await new Promise<IDBDatabase>((res) => {
      raw.onsuccess = () => res(raw.result);
    });
    await expect(open(['tasks', 'notes'])).rejects.toMatchObject({ code: 'storage.blocked' });
    held.close();
  });

  it('versionchange đóng adapter đang giữ để adapter khác nâng cấp được', async () => {
    const a = await open(['tasks']);
    const b = await open(['tasks', 'notes']);
    expect((await b.load()).stores.notes).toEqual([]);
    await expect(a.load()).rejects.toBeDefined();
  });

  it('schemaVersion được ghi cùng giao dịch tạo store', async () => {
    const a = await open(['tasks'], 4);
    a.close();
    const raw = factory.open('test-db');
    const v = await new Promise<unknown>((res) => {
      raw.onsuccess = () => {
        const g = raw.result.transaction('_meta').objectStore('_meta').get('schemaVersion');
        g.onsuccess = () => {
          raw.result.close();
          res(g.result);
        };
      };
    });
    expect(v).toBe(4);
  });
});
