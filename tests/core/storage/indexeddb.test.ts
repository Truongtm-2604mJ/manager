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
