// Mở app trên dữ liệu kiểu 1: bản sao trước nâng cấp, chuyển sang 7 mặt, bỏ mốc đồng bộ, và các chỗ có thể tắt app giữa chừng.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { bootPlan } from '../../src/app/boot';
import { backupText, parseBackup } from '../../src/core/backup/backup';
import { indexedDbAdapter } from '../../src/core/storage/indexeddb';
import { memoryKv, type KeyValue } from '../../src/core/storage/kv';
import { memoryAdapter } from '../../src/core/storage/memory';
import type { Snapshot, StorageAdapter } from '../../src/core/storage/types';
import { SYNC_KEYS } from '../../src/core/sync/engine';
import type { Base } from '../../src/core/sync/types';
import {
  PLAN_BACKUP,
  PLAN_DB_STORES,
  PLAN_SCHEMA_VERSION,
  UPGRADE_COPY_KEY,
} from '../../src/plan/store';
import type { Area, LongGoal, Milestone } from '../../src/plan/model/types';
import { legacySeed } from '../plan/sheet/legacy-seed';
import { snapshotOf, type Rec } from '../helpers/gas-world';

const NOW = () => new Date('2026-12-21T08:00:00.000Z');
const OLD_STORES = PLAN_DB_STORES; // cùng danh sách kho ở hai phiên bản
const noFetch = async (): Promise<never> => {
  throw new Error('không được gọi mạng');
};
const booted: { stop(): void }[] = [];
afterEach(() => {
  for (const b of booted.splice(0)) b.stop();
});

const v1 = (): Snapshot => snapshotOf(OLD_STORES, legacySeed(), 1);
const boot = async (adapter: StorageAdapter, kv: KeyValue, now = NOW) => {
  const s = await bootPlan({ adapter, kv, fetch: noFetch, now });
  booted.push(s);
  return s;
};
const base = (): Base => ({
  at: '2026-12-01T00:00:00.000Z',
  rows: {
    visions: { vs1: ['work', 'x'] },
    areas: { ar1: ['self', 'Sức khỏe'] },
    longGoals: { lg1: ['x'] },
    cycles: { cy1: ['Chu kỳ 1'] },
    goals: { gl1: ['Chu kỳ 1'] },
  },
});
const seededKv = async (): Promise<KeyValue> => {
  const kv = memoryKv();
  await kv.set(SYNC_KEYS.base, base());
  await kv.set(SYNC_KEYS.safety, { at: 'x', data: v1(), base: base() });
  await kv.set(SYNC_KEYS.cache, { digest: 'd', tables: {} });
  return kv;
};

describe('nâng cấp dữ liệu Kế hoạch 1 → 2 khi mở app', () => {
  it('chuyển dữ liệu, lưu bản sao kiểu 1 đọc lại được, xóa bản an toàn, bỏ mốc của ba bảng đổi cấu trúc', async () => {
    const kv = await seededKv();
    const adapter = memoryAdapter(OLD_STORES, v1());
    const { ctx } = await boot(adapter, kv);

    expect((await adapter.load()).schemaVersion).toBe(PLAN_SCHEMA_VERSION);
    expect(ctx.store.all<Area>('areas').map((a) => a.id)).toEqual(
      expect.arrayContaining(['ar-the-chat', 'ar-ca-nhan', 'ar1', 'ar3']),
    );
    expect(ctx.store.all<LongGoal>('longGoals')).toHaveLength(3);
    expect(ctx.store.all('visions', { includeTrashed: true })).toHaveLength(0);
    expect(ctx.store.all<Area>('areas').find((a) => a.id === 'ar-su-nghiep')?.vision).toBe(
      'Làm việc có trọng tâm',
    );

    const copy = await kv.get<{ at: string; text: string }>(UPGRADE_COPY_KEY);
    expect(copy?.at).toBe('2026-12-21T08:00:00.000Z');
    expect(JSON.parse(copy!.text)).toMatchObject({ schemaVersion: 1, format: 'manager-plan' });
    // Bản sao đọc lại được: qua bước chuyển ra đúng mô hình mới, và nguyên bản giữ đủ dữ liệu kiểu cũ.
    expect(parseBackup(copy!.text, PLAN_BACKUP).schemaVersion).toBe(2);
    expect(JSON.parse(copy!.text).data.visions).toHaveLength(2);
    expect(JSON.parse(copy!.text).data.areas[0]).toHaveProperty('group');

    expect(await kv.get(SYNC_KEYS.safety)).toBeUndefined();
    expect(await kv.get(SYNC_KEYS.cache)).toBeUndefined();
    const rows = (await kv.get<Base>(SYNC_KEYS.base))!.rows;
    expect(Object.keys(rows).sort()).toEqual(['cycles', 'goals']);
    expect(await kv.get('plan.baseSchema')).toBe(2);
  });

  it('kv.set lỗi: bootPlan ném lỗi và kho vẫn kiểu 1, nguyên dữ liệu', async () => {
    const kv = memoryKv();
    const failing: KeyValue = {
      ...kv,
      set: async () => {
        throw new Error('hết chỗ lưu');
      },
    };
    const adapter = memoryAdapter(OLD_STORES, v1());
    await expect(boot(adapter, failing)).rejects.toThrow('hết chỗ lưu');
    const after = await adapter.load();
    expect(after.schemaVersion).toBe(1);
    expect(after.stores.visions).toHaveLength(2);
    expect(after.stores.areas).toHaveLength(3);
    expect(await kv.get(UPGRADE_COPY_KEY)).toBeUndefined();
  });

  it('mở lần hai: không chuyển lại, không ghi đè bản sao dù dữ liệu đã đổi', async () => {
    const kv = await seededKv();
    const adapter = memoryAdapter(OLD_STORES, v1());
    const first = await boot(adapter, kv);
    const copy = await kv.get<{ at: string; text: string }>(UPGRADE_COPY_KEY);
    first.stop();
    await first.ctx.store.put<Area>('areas', {
      ...first.ctx.store.get<Area>('areas', 'ar-the-chat')!,
      vision: 'Viết sau nâng cấp',
    });
    const later = () => new Date('2026-12-22T09:00:00.000Z');
    const second = await boot(adapter, kv, later);
    expect(await kv.get(UPGRADE_COPY_KEY)).toEqual(copy);
    expect(second.ctx.store.get<Area>('areas', 'ar-the-chat')?.vision).toBe('Viết sau nâng cấp');
    expect(second.ctx.store.all('areas')).toHaveLength(9);
  });

  it('tắt app giữa lúc ghi bản sao và thay kho: lần sau nâng cấp lại từ dữ liệu cũ, bản sao vẫn là kiểu 1', async () => {
    const kv = await seededKv();
    const inner = memoryAdapter(OLD_STORES, v1());
    let crash = true;
    const adapter: StorageAdapter = {
      ...inner,
      replace: async (s) => {
        if (crash) throw new Error('tắt máy');
        await inner.replace(s);
      },
    };
    await expect(boot(adapter, kv)).rejects.toThrow('tắt máy');
    expect((await inner.load()).schemaVersion).toBe(1);
    const copy1 = await kv.get<{ at: string; text: string }>(UPGRADE_COPY_KEY);
    expect(JSON.parse(copy1!.text).schemaVersion).toBe(1);
    expect(await kv.get('plan.baseSchema')).toBeUndefined();
    expect(await kv.get(SYNC_KEYS.safety)).toBeDefined(); // chưa đụng tới mốc

    crash = false;
    await boot(adapter, kv);
    expect((await inner.load()).schemaVersion).toBe(2);
    const copy2 = await kv.get<{ at: string; text: string }>(UPGRADE_COPY_KEY);
    expect(JSON.parse(copy2!.text).data).toEqual(JSON.parse(copy1!.text).data);
    expect(await kv.get(SYNC_KEYS.safety)).toBeUndefined();
  });

  it('tắt app sau khi thay kho, trước khi bỏ xong mốc: lần sau vẫn bỏ mốc, bản sao không bị ghi đè', async () => {
    const real = await seededKv();
    let failBase = true;
    const kv: KeyValue = {
      get: (k) => real.get(k),
      del: (k) => real.del(k),
      set: async (k, v) => {
        if (k === SYNC_KEYS.base && failBase) throw new Error('tắt máy');
        await real.set(k, v);
      },
    };
    const adapter = memoryAdapter(OLD_STORES, v1());
    await expect(boot(adapter, kv)).rejects.toThrow('tắt máy');
    expect((await adapter.load()).schemaVersion).toBe(2);
    expect(await real.get('plan.baseSchema')).toBeUndefined();
    const copy = await real.get(UPGRADE_COPY_KEY);

    failBase = false;
    await boot(adapter, kv, () => new Date('2026-12-22T09:00:00.000Z'));
    expect(await real.get(UPGRADE_COPY_KEY)).toEqual(copy);
    expect(Object.keys((await real.get<Base>(SYNC_KEYS.base))!.rows).sort()).toEqual([
      'cycles',
      'goals',
    ]);
    expect(await real.get(SYNC_KEYS.safety)).toBeUndefined();
    expect(await real.get('plan.baseSchema')).toBe(2);
  });

  it('cài mới (kho trống): không có bản sao, không lỗi; có 7 mặt và 3 mốc; mở lần hai không thêm gì', async () => {
    const kv = memoryKv();
    for (const empty of [
      memoryAdapter(OLD_STORES), // kho trong bộ nhớ khởi tạo ở kiểu 1 nhưng chưa có gì
      memoryAdapter(OLD_STORES, { schemaVersion: 2, stores: {} }),
    ]) {
      const s = await boot(empty, kv);
      expect(await kv.get(UPGRADE_COPY_KEY)).toBeUndefined();
      expect(s.ctx.store.all<Area>('areas')).toHaveLength(7);
      expect(s.ctx.store.all<Milestone>('milestones').map((m) => m.name)).toEqual(
        expect.arrayContaining(['1 năm', '3 năm', '5 năm']),
      );
      expect(s.ctx.store.all('milestones')).toHaveLength(3);
      s.stop();
      const again = await boot(empty, kv);
      expect(again.ctx.store.all('areas')).toHaveLength(7);
      expect(again.ctx.store.all('milestones')).toHaveLength(3);
      again.stop();
    }
  });

  it('cài mới trên IndexedDB thật: kho khởi tạo thẳng ở kiểu 2, có sẵn mặt và mốc, không bản sao', async () => {
    const factory = new IDBFactory();
    const kv = memoryKv();
    const adapter = await indexedDbAdapter('db', PLAN_DB_STORES, PLAN_SCHEMA_VERSION, factory);
    const s = await boot(adapter, kv);
    expect(s.ctx.store.all('areas')).toHaveLength(7);
    expect(await kv.get(UPGRADE_COPY_KEY)).toBeUndefined();
  });

  it('IndexedDB: mở kho kiểu 1 bằng phiên bản 2 với cùng danh sách kho, không mất dữ liệu nào', async () => {
    const factory = new IDBFactory();
    const legacy = await indexedDbAdapter('db', PLAN_DB_STORES, 1, factory);
    await legacy.replace(v1());
    const idbVersion = (): Promise<number> =>
      new Promise((resolve, reject) => {
        const req = factory.open('db');
        req.onsuccess = () => {
          const v = req.result.version;
          req.result.close();
          resolve(v);
        };
        req.onerror = () => reject(req.error);
      });
    const before = await idbVersion();
    legacy.close();

    const kv = await seededKv();
    const adapter = await indexedDbAdapter('db', PLAN_DB_STORES, PLAN_SCHEMA_VERSION, factory);
    const s = await boot(adapter, kv);
    expect(await idbVersion()).toBe(before); // phiên bản IndexedDB không đổi: cùng danh sách kho
    const snap = s.ctx.store.snapshot();
    expect(snap.schemaVersion).toBe(2);
    const old = legacySeed();
    for (const k of ['cycles', 'goals', 'tactics', 'steps', 'weekTasks', 'dayTasks', 'blocks']) {
      expect(snap.stores[k].map((r) => r.id).sort(), k).toEqual(old[k].map((r) => r.id).sort());
    }
    expect(snap.stores.longGoals).toHaveLength(3);
    expect(snap.stores.diary).toHaveLength(old.diary.length);
    expect(snap.stores.dayReviews).toHaveLength(old.dayReviews.length);
    const copy = await kv.get<{ text: string }>(UPGRADE_COPY_KEY);
    expect(JSON.parse(copy!.text).data.visions).toHaveLength(2);
  });

  it('nhập file sao lưu kiểu 1 (và bản sao lưu kiểu 1 trên Sheet) đều qua bước chuyển: ra mô hình mới', async () => {
    const kv = memoryKv();
    const s = await boot(memoryAdapter(OLD_STORES, { schemaVersion: 2, stores: {} }), kv);
    const file = backupText(v1(), { format: 'manager-plan', app: 'plan', now: NOW });
    await s.runner.importText(file);
    const areas = s.ctx.store.all<Area>('areas');
    expect(areas.find((a) => a.id === 'ar-su-nghiep')?.vision).toBe('Làm việc có trọng tâm');
    expect(areas.every((a) => !('group' in a))).toBe(true);
    const lgs = s.ctx.store.all<LongGoal & { group?: string }>('longGoals');
    expect(lgs).toHaveLength(3);
    expect(lgs.every((g) => g.group === undefined && g.areaId)).toBe(true);
    expect(s.ctx.store.all('visions', { includeTrashed: true })).toHaveLength(0);
    // Cùng đường PLAN_BACKUP mà khôi phục từ Sheet dùng.
    const viaSheet = parseBackup(file, PLAN_BACKUP);
    expect(viaSheet.schemaVersion).toBe(2);
    expect(viaSheet.stores.longGoals).toHaveLength(3);
    expect((viaSheet.stores.areas[0] as Rec).group).toBeUndefined();
  });

  it('nhập file sao lưu kiểu 2 hiện tại giữ nguyên, kiểu mới hơn bị từ chối', async () => {
    const s = await boot(memoryAdapter(OLD_STORES, { schemaVersion: 2, stores: {} }), memoryKv());
    const file = backupText(s.ctx.store.snapshot(), {
      format: 'manager-plan',
      app: 'plan',
      now: NOW,
    });
    await s.runner.importText(file);
    expect(s.ctx.store.all('areas')).toHaveLength(7);
    const newer = JSON.stringify({ ...JSON.parse(file), schemaVersion: 3 });
    await expect(s.runner.importText(newer)).rejects.toMatchObject({ code: 'backup.too_new' });
  });
});
