import { describe, expect, it } from 'vitest';
import type { Sync, SyncResult } from '../../../src/core/sync/engine';
import {
  createChangeChannel,
  guardSync,
  withTabLock,
  type LockManager,
} from '../../../src/core/sync/guard';

/** LockManager giả: mỗi tên một hàng đợi, ghi lại số hàm chạy cùng lúc. */
function fakeLocks() {
  const tails = new Map<string, Promise<unknown>>();
  const st = { running: 0, maxRunning: 0, order: [] as string[] };
  const locks: LockManager = {
    request<T>(name: string, fn: () => Promise<T>): Promise<T> {
      const prev = tails.get(name) ?? Promise.resolve();
      const p = prev
        .catch(() => undefined)
        .then(async () => {
          st.running += 1;
          st.maxRunning = Math.max(st.maxRunning, st.running);
          try {
            return await fn();
          } finally {
            st.running -= 1;
          }
        });
      tails.set(name, p);
      return p;
    },
  };
  return { locks, st };
}

/** BroadcastChannel giả: các kênh cùng tên nhận tin của nhau, không nhận tin của chính mình. */
function fakeBroadcast() {
  const open = new Map<string, Set<FakeBC>>();
  class FakeBC {
    private ls = new Set<(e: { data: unknown }) => void>();
    constructor(public name: string) {
      if (!open.has(name)) open.set(name, new Set());
      open.get(name)!.add(this);
    }
    postMessage(data: unknown) {
      for (const c of open.get(this.name) ?? []) if (c !== this) for (const l of c.ls) l({ data });
    }
    addEventListener(_t: string, l: (e: { data: unknown }) => void) {
      this.ls.add(l);
    }
    removeEventListener(_t: string, l: (e: { data: unknown }) => void) {
      this.ls.delete(l);
    }
    close() {
      open.get(this.name)?.delete(this);
    }
  }
  return FakeBC as unknown as typeof BroadcastChannel;
}

const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
};
const tick = () => new Promise<void>((r) => setTimeout(r, 0));

const RES = (changedPhone = 1): SyncResult => ({
  fromSheet: 0,
  created: 0,
  deleted: 0,
  toSheet: 0,
  overwrittenPhone: 0,
  overwrittenSheet: 0,
  rejected: [],
  ignoredSheets: [],
  changedPhone,
});

/** Sync giả: mỗi lệnh đợi cổng rồi trả; ghi lại thứ tự bắt đầu/kết thúc. */
function stubSync(log: string[], gates: Record<string, Promise<void>> = {}) {
  const run = async <T>(name: string, v: T): Promise<T> => {
    log.push(`start ${name}`);
    await gates[name];
    log.push(`end ${name}`);
    return v;
  };
  const s: Sync = {
    syncNow: () => run('sync', RES()),
    undoLastSync: () => run('undo', 'at'),
    restoreFromSheet: () => run('restore', undefined),
    importData: () => run('import', undefined),
    forgetSyncState: async () => undefined,
    markDirty: async () => undefined,
    status: async () => ({ dirty: false }),
  };
  return s;
}
const CONN = { url: 'https://script.google.com/macros/s/TEST/exec', key: 'k'.repeat(20) };

describe('withTabLock', () => {
  it('NFR-REL-02 hai tab: khóa xếp hàng, không chạy song song', async () => {
    const { locks, st } = fakeLocks();
    const g = deferred();
    const log: string[] = [];
    const a = withTabLock(
      'sync',
      async () => {
        log.push('a start');
        await g.promise;
        log.push('a end');
        return 1;
      },
      locks,
    );
    const b = withTabLock(
      'sync',
      async () => {
        log.push('b start');
        return 2;
      },
      locks,
    );
    await tick();
    expect(log).toEqual(['a start']);
    g.resolve();
    expect([await a, await b]).toEqual([1, 2]);
    expect(log).toEqual(['a start', 'a end', 'b start']);
    expect(st.maxRunning).toBe(1);
  });

  it('NFR-REL-02 không có navigator.locks vẫn xếp hàng', async () => {
    const g = deferred();
    const log: string[] = [];
    const a = withTabLock(
      'n',
      async () => {
        log.push('a start');
        await g.promise;
        log.push('a end');
      },
      null,
    );
    const b = withTabLock(
      'n',
      async () => {
        log.push('b start');
      },
      null,
    );
    await tick();
    expect(log).toEqual(['a start']);
    g.resolve();
    await Promise.all([a, b]);
    expect(log).toEqual(['a start', 'a end', 'b start']);
  });

  it('NFR-REL-02 hàng đợi dự phòng vẫn chạy tiếp sau một hàm bị từ chối', async () => {
    const a = withTabLock('n', () => Promise.reject(new Error('hỏng')), null);
    const b = withTabLock('n', async () => 'ok', null);
    await expect(a).rejects.toThrow('hỏng');
    expect(await b).toBe('ok');
    expect(await withTabLock('n', async () => 'lại', null)).toBe('lại');
  });
});

describe('createChangeChannel', () => {
  it('kênh báo thay đổi gọi onChange ở tab kia', () => {
    const BC = fakeBroadcast();
    const t1 = createChangeChannel('m', BC);
    const t2 = createChangeChannel('m', BC);
    let n1 = 0;
    let n2 = 0;
    t1.onChange(() => n1++);
    const off = t2.onChange(() => n2++);
    t1.post();
    expect([n1, n2]).toEqual([0, 1]);
    off();
    t1.post();
    expect(n2).toBe(1);
    t2.close();
    t1.close();
  });

  it('không có BroadcastChannel thì không làm gì', () => {
    const ch = createChangeChannel('m', null);
    ch.post();
    ch.onChange(() => undefined)();
    ch.close();
  });
});

describe('guardSync', () => {
  it('NFR-REL-02 đồng bộ, hoàn tác, khôi phục, nhập đều chạy lần lượt trong khóa', async () => {
    const { locks, st } = fakeLocks();
    const g = deferred();
    const log: string[] = [];
    const sync = guardSync(stubSync(log, { sync: g.promise }), { lockName: 'x', locks });
    const p = [sync.syncNow(CONN), sync.undoLastSync(), sync.importData({} as never)];
    await tick();
    expect(log).toEqual(['start sync']);
    g.resolve();
    await Promise.all(p);
    expect(log).toEqual([
      'start sync',
      'end sync',
      'start undo',
      'end undo',
      'start import',
      'end import',
    ]);
    expect(st.maxRunning).toBe(1);
  });

  it('báo kênh sau mỗi lần có đổi dữ liệu, không báo khi đồng bộ không đổi gì', async () => {
    const BC = fakeBroadcast();
    const { locks } = fakeLocks();
    const other = createChangeChannel('c', BC);
    let n = 0;
    other.onChange(() => n++);
    const base = stubSync([]);
    const quiet = { ...base, syncNow: async () => RES(0) };
    const g1 = guardSync(quiet, { lockName: 'x', locks, channel: createChangeChannel('c', BC) });
    await g1.syncNow(CONN);
    expect(n).toBe(0);
    const g2 = guardSync(base, { lockName: 'x', locks, channel: createChangeChannel('c', BC) });
    await g2.syncNow(CONN);
    await g2.undoLastSync();
    await g2.restoreFromSheet(CONN);
    await g2.importData({} as never);
    expect(n).toBe(4);
  });

  it('không báo kênh khi lệnh lỗi', async () => {
    const BC = fakeBroadcast();
    const other = createChangeChannel('c', BC);
    let n = 0;
    other.onChange(() => n++);
    const bad = { ...stubSync([]), undoLastSync: () => Promise.reject(new Error('x')) };
    const g = guardSync(bad, {
      lockName: 'x',
      locks: fakeLocks().locks,
      channel: createChangeChannel('c', BC),
    });
    await expect(g.undoLastSync()).rejects.toThrow('x');
    expect(n).toBe(0);
  });

  it('không kẹt khi syncNow của engine nhập vào lượt đang chạy ngay trong khóa', async () => {
    const { locks } = fakeLocks();
    const g = deferred();
    const log: string[] = [];
    const raw = stubSync(log, { sync: g.promise });
    // Lượt đang chạy do chỗ khác khởi động (không qua khóa); syncNow của engine nhập vào nó.
    let inFlight: Promise<SyncResult> | null = null;
    raw.syncNow = () => (inFlight ??= raw.undoLastSync().then(() => RES()));
    const early = raw.syncNow(CONN);
    const sync = guardSync(raw, { lockName: 'x', locks });
    const guarded = sync.syncNow(CONN, { manual: true });
    await tick();
    g.resolve();
    // undo của stub không có cổng 'undo' nên chạy được; điều cần là không kẹt.
    await Promise.all([early, guarded]);
  });

  it('FR-DATA-04 hai lần đồng bộ tay khi đang chạy chỉ thêm một lượt, cùng nhận kết quả', async () => {
    const { locks } = fakeLocks();
    const g = deferred();
    const log: string[] = [];
    const sync = guardSync(stubSync(log, { sync: g.promise }), { lockName: 'x', locks });
    const first = sync.syncNow(CONN);
    await tick();
    const m1 = sync.syncNow(CONN, { manual: true });
    const m2 = sync.syncNow(CONN, { manual: true });
    const auto = sync.syncNow(CONN);
    expect(auto).toBe(first);
    expect(m2).toBe(m1);
    g.resolve();
    await Promise.all([first, m1, m2]);
    expect(log.filter((l) => l === 'start sync')).toHaveLength(2);
  });
});
