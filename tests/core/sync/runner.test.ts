import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '../../../src/core/errors';
import type { Sync, SyncResult } from '../../../src/core/sync/engine';
import { guardSync, type LockManager } from '../../../src/core/sync/guard';
import { createSyncRunner, type SyncRunner } from '../../../src/core/sync/runner';
import type { FetchFn } from '../../../src/core/sync/transport';
import { memoryKv } from '../../../src/core/storage/kv';
import { memoryAdapter } from '../../../src/core/storage/memory';
import { createRecordStore, type RecordStore } from '../../../src/core/storage/record-store';

const KEY = 'k'.repeat(20);
const URL_ = 'https://script.google.com/macros/s/AKfake/exec';
const CODE = `${URL_}#${KEY}`;
const BACKUP = {
  format: 'manager-plan',
  app: 'manager',
  schemaVersion: 1,
  migrations: [],
  stores: ['t'],
};

const result = (over: Partial<SyncResult> = {}): SyncResult =>
  ({
    fromSheet: 0,
    created: 0,
    deleted: 0,
    toSheet: 0,
    overwrittenPhone: 0,
    overwrittenSheet: 0,
    rejected: [],
    ignoredSheets: [],
    changedPhone: 0,
    ...over,
  }) as SyncResult;

function fakeSync(impl?: () => Promise<SyncResult>) {
  const calls = { syncNow: 0, markDirty: 0, forget: 0, imported: 0, manual: [] as boolean[] };
  const sync: Sync = {
    syncNow: vi.fn(async (_c, o) => {
      calls.syncNow += 1;
      calls.manual.push(!!o?.manual);
      return impl ? impl() : result();
    }),
    undoLastSync: vi.fn(async () => 'at'),
    restoreFromSheet: vi.fn(async () => undefined),
    forgetSyncState: vi.fn(async () => {
      calls.forget += 1;
    }),
    importData: vi.fn(async () => {
      calls.imported += 1;
    }),
    markDirty: vi.fn(async () => {
      calls.markDirty += 1;
    }),
    status: vi.fn(async () => ({ dirty: false })),
  };
  return { sync, calls };
}

const pingFetch = (body: unknown, ok = true): FetchFn =>
  vi.fn(async () => ({ ok, status: ok ? 200 : 500, text: async () => JSON.stringify(body) }));

async function setup(
  o: {
    sync?: Sync;
    fetch?: FetchFn;
    canSync?: () => string | null;
    afterSync?: () => Promise<unknown>;
  } = {},
) {
  const kv = memoryKv();
  const store: RecordStore = await createRecordStore(memoryAdapter(['t']));
  const fk = fakeSync();
  const sync = o.sync ?? fk.sync;
  const runner: SyncRunner = createSyncRunner({
    sync,
    kv,
    store,
    fetch: o.fetch ?? pingFetch({ ok: true, service: 'manager-plan', version: '9' }),
    service: 'manager-plan',
    backup: BACKUP,
    canSync: o.canSync ?? (() => null),
    afterSync: o.afterSync,
  });
  return { runner, kv, store, sync, calls: fk.calls };
}
const code = async (p: Promise<unknown>): Promise<string> =>
  p.then(
    () => 'ok',
    (e: unknown) => (e instanceof AppError ? e.code : String(e)),
  );
const edit = (store: RecordStore, id = 'a') => store.batch((tx) => tx.put('t', { id } as never));

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('sync runner', () => {
  it('FR-SET-06 mã có khoảng trắng được nhận; mã Chi tiêu, sai dạng, mất mạng, sai khóa thì báo riêng và không lưu', async () => {
    const a = await setup();
    await a.runner.init();
    expect(await a.runner.connect(`  ${URL_}\n#${KEY} `)).toEqual({ version: '9' });
    expect(await a.kv.get('plan.connection')).toEqual({ url: URL_, key: KEY });
    expect(a.runner.state.value.connected).toBe(true);

    const b = await setup({
      fetch: pingFetch({ ok: true, service: 'manager-finance', version: '1' }),
    });
    expect(await code(b.runner.connect(CODE))).toBe('sync.wrong_service');
    expect(await code(b.runner.connect('rác'))).toBe('sync.bad_code');
    const net = await setup({
      fetch: vi.fn(async () => {
        throw new TypeError('offline');
      }),
    });
    expect(await code(net.runner.connect(CODE))).toBe('sync.network');
    const auth = await setup({ fetch: pingFetch({ ok: false, error: 'auth' }) });
    expect(await code(auth.runner.connect(CODE))).toBe('sync.auth');
    for (const s of [b, net, auth]) {
      expect(await s.kv.get('plan.connection')).toBeUndefined();
      expect(s.runner.state.value.connected).toBe(false);
    }
  });

  it('FR-SET-06 ngắt kết nối xóa mã và quên trạng thái đồng bộ', async () => {
    const s = await setup();
    await s.runner.connect(CODE);
    await s.runner.disconnect();
    expect(await s.kv.get('plan.connection')).toBeUndefined();
    expect(s.calls.forget).toBe(1);
    expect(s.runner.state.value.connected).toBe(false);
    expect(await code(s.runner.syncNow())).toBe('sync.not_connected');
    expect(await code(s.runner.restoreFromSheet())).toBe('sync.not_connected');
  });

  it('FR-SET-06 kết nối sang Bảng tính khác thì quên mốc đồng bộ cũ; cùng URL thì giữ', async () => {
    const s = await setup();
    await s.runner.connect(CODE);
    expect(s.calls.forget).toBe(0);
    await s.runner.connect(`${URL_}#${'z'.repeat(20)}`);
    expect(s.calls.forget).toBe(0);
    await s.runner.connect(`https://script.google.com/macros/s/AKother/exec#${KEY}`);
    expect(s.calls.forget).toBe(1);
  });

  it('FR-SET-06 ngắt kết nối khi đang đồng bộ thì chờ lượt đó xong rồi mới quên mốc', async () => {
    const order: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const fk = fakeSync(async () => {
      await gate;
      order.push('sync-done');
      return result();
    });
    vi.mocked(fk.sync.forgetSyncState).mockImplementation(async () => {
      order.push('forget');
    });
    const s = await setup({ sync: fk.sync });
    await s.runner.connect(CODE);
    const run = s.runner.syncNow();
    await vi.advanceTimersByTimeAsync(0);
    const d = s.runner.disconnect();
    await vi.advanceTimersByTimeAsync(10);
    expect(order).toEqual([]);
    release();
    await run;
    await d;
    expect(order).toEqual(['sync-done', 'forget']);
    expect(fk.calls.syncNow).toBe(1);
  });

  it('FR-SET-06 đổi sang Bảng tính khác khi đang đồng bộ: không lượt nào chạy với kết nối cũ sau khi bắt đầu đổi', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let n = 0;
    const fk = fakeSync(async () => {
      n += 1;
      if (n === 2) await gate;
      return result();
    });
    const s = await setup({ sync: fk.sync });
    await s.runner.connect(CODE);
    const stop = s.runner.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(fk.calls.syncNow).toBe(1);
    const run = s.runner.syncNow();
    await vi.advanceTimersByTimeAsync(0);
    const before = fk.calls.syncNow;
    const d = s.runner.connect(`https://script.google.com/macros/s/AKother/exec#${KEY}`);
    await vi.advanceTimersByTimeAsync(0);
    await edit(s.store);
    await vi.advanceTimersByTimeAsync(10_000);
    release();
    await run;
    await d;
    const after = vi.mocked(fk.sync.syncNow).mock.calls.slice(before);
    expect(after.every(([c]) => c.url !== URL_)).toBe(true);
    stop();
  });

  it('FR-DATA-04 sửa trong lúc đồng bộ tay thì lượt sau chạy sau 4 giây', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let n = 0;
    const fk = fakeSync(async () => {
      n += 1;
      if (n === 2) await gate;
      return result();
    });
    const s = await setup({ sync: fk.sync });
    await s.runner.connect(CODE);
    const stop = s.runner.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(fk.calls.syncNow).toBe(1);
    const run = s.runner.syncNow();
    await vi.advanceTimersByTimeAsync(0);
    expect(fk.calls.syncNow).toBe(2);
    await edit(s.store);
    await vi.advanceTimersByTimeAsync(1000);
    release();
    await run;
    await vi.advanceTimersByTimeAsync(3900);
    expect(fk.calls.syncNow).toBe(2);
    await vi.advanceTimersByTimeAsync(200);
    expect(fk.calls.syncNow).toBe(3);
    stop();
  });

  it('FR-DATA-04 sửa dữ liệu thì đồng bộ sau 4 giây kể từ lần sửa cuối, không đồng bộ nếu tắt tự động', async () => {
    const s = await setup();
    await s.runner.connect(CODE);
    const stop = s.runner.start();
    await vi.advanceTimersByTimeAsync(0);
    s.calls.syncNow = 0;
    await edit(s.store);
    await vi.advanceTimersByTimeAsync(3000);
    await edit(s.store, 'b');
    await vi.advanceTimersByTimeAsync(3999);
    expect(s.calls.syncNow).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(s.calls.syncNow).toBe(1);
    expect(s.calls.markDirty).toBe(2);
    expect(s.calls.manual.at(-1)).toBe(false);

    await s.runner.setAuto(false);
    expect(await s.kv.get('plan.autoSync')).toBe(false);
    await edit(s.store, 'c');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(s.calls.syncNow).toBe(1);
    stop();
  });

  it('FR-DATA-04 sửa trong lúc đang đồng bộ thì lượt sau vẫn gửi', async () => {
    let release!: () => void;
    let n = 0;
    const gate = new Promise<void>((r) => (release = r));
    const fk = fakeSync(async () => {
      if (++n === 1) await gate;
      return result();
    });
    const s = await setup({ sync: fk.sync });
    await s.runner.connect(CODE);
    const stop = s.runner.start();
    await vi.advanceTimersByTimeAsync(0); // lượt mở app đang treo
    expect(n).toBe(1);
    await edit(s.store);
    await vi.advanceTimersByTimeAsync(4000); // hẹn giờ chạy khi lượt 1 còn treo
    expect(n).toBe(1);
    release();
    await vi.advanceTimersByTimeAsync(4000);
    expect(n).toBe(2);
    stop();
  });

  it('FR-DATA-04 sau một lượt có thay đổi chỉ thêm tối đa một lượt rồi dừng', async () => {
    const holder: { store?: RecordStore } = {};
    let n = 0;
    const fk = fakeSync(async () => {
      n += 1;
      if (n === 1) {
        await edit(holder.store!, 'x'); // lượt ghi về máy
        return result({ changedPhone: 1 });
      }
      return result({ skipped: true });
    });
    const s = await setup({ sync: fk.sync });
    holder.store = s.store;
    await s.runner.connect(CODE);
    const stop = s.runner.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(n).toBe(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(n).toBe(2);
    stop();
  });

  it('FR-DATA-04 tự đồng bộ khi mở và định kỳ 5 phút khi đã kết nối', async () => {
    const off = await setup();
    const stop0 = off.runner.start();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(off.calls.syncNow).toBe(0);
    stop0();

    const s = await setup();
    await s.runner.connect(CODE);
    const stop = s.runner.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(s.calls.syncNow).toBe(1);
    await vi.advanceTimersByTimeAsync(300_000);
    expect(s.calls.syncNow).toBe(2);
    stop();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(s.calls.syncNow).toBe(2);
  });

  it('FR-DATA-04 tự đồng bộ không chạy và đồng bộ tay báo plan.sample.present khi canSync trả mã', async () => {
    let blocked = true;
    const t = await setup({ canSync: () => (blocked ? 'plan.sample.present' : null) });
    await t.kv.set('plan.connection', { url: URL_, key: KEY });
    await t.runner.init();
    const stop = t.runner.start();
    await vi.advanceTimersByTimeAsync(300_000);
    expect(t.calls.syncNow).toBe(0);
    expect(await code(t.runner.syncNow())).toBe('plan.sample.present');
    expect(await code(t.runner.connect(CODE))).toBe('plan.sample.present');
    blocked = false;
    expect(await code(t.runner.syncNow())).toBe('ok');
    stop();
  });

  it('NFR-USE-05 lỗi tự động của AppError ghi kèm mã', async () => {
    const fk = fakeSync(async () => {
      throw new AppError('sync.network');
    });
    const s = await setup({ sync: fk.sync });
    await s.runner.connect(CODE);
    const stop = s.runner.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(s.runner.state.value.status?.lastError?.code).toBe('sync.network');
    stop();
  });

  it('FR-DATA-05 lỗi của lượt tự động chỉ vào state.status, không ném ra ngoài', async () => {
    const fk = fakeSync(async () => {
      throw new AppError('sync.network');
    });
    vi.mocked(fk.sync.status).mockResolvedValue({
      dirty: true,
      lastError: { at: 'x', message: 'sync.network' },
    });
    const s = await setup({ sync: fk.sync });
    await s.runner.connect(CODE);
    const stop = s.runner.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(s.runner.state.value.status?.lastError?.message).toBe('sync.network');
    expect(s.runner.state.value.running).toBe(false);
    // đồng bộ tay vẫn ném
    expect(await code(s.runner.syncNow())).toBe('sync.network');
    stop();
  });

  it('FR-DATA-02 sau lượt đồng bộ có thay đổi thì chạy afterSync ngoài khóa', async () => {
    const st = { running: 0 };
    const tails: Promise<unknown>[] = [];
    const locks: LockManager = {
      request: <T>(_n: string, fn: () => Promise<T>): Promise<T> => {
        const p = (async () => {
          st.running += 1;
          try {
            return await fn();
          } finally {
            st.running -= 1;
          }
        })();
        tails.push(p);
        return p;
      },
    };
    const fk = fakeSync(async () => result({ changedPhone: 2 }));
    const guarded = guardSync(fk.sync, { lockName: 'manager.sync', locks });
    let nestedAtAfter = -1;
    let afterCalls = 0;
    const s = await setup({
      sync: guarded,
      afterSync: async () => {
        afterCalls += 1;
        nestedAtAfter = st.running;
      },
    });
    await s.runner.connect(CODE);
    await s.runner.syncNow();
    expect(afterCalls).toBe(1);
    expect(nestedAtAfter).toBe(0);
    // không chạy khi không có thay đổi
    vi.mocked(fk.sync.syncNow).mockResolvedValueOnce(result({ skipped: true }));
    await s.runner.syncNow();
    expect(afterCalls).toBe(1);
  });

  it('FR-DATA-07 importText sai định dạng thì báo lỗi, không đổi dữ liệu', async () => {
    const s = await setup();
    expect(await code(s.runner.importText('không phải json'))).toBe('backup.invalid_json');
    expect(await code(s.runner.importText('{"format":"x"}'))).toMatch(/^backup\./);
    expect(s.calls.imported).toBe(0);
  });
});
