// An toàn giữa các tab nay do khóa một tab của app (`manager.app`); khóa ở đây chỉ xếp hàng đồng bộ,
// nhập và hoàn tác trong cùng tab.
import type { Sync, SyncResult } from './engine';

/** Phần của `navigator.locks` mà app dùng. */
export interface LockManager {
  request<T>(name: string, fn: () => Promise<T>): Promise<T>;
}

/** Hàng đợi trong một tiến trình, khi không có `navigator.locks`; một hàm lỗi không làm kẹt hàng. */
const tails = new Map<string, Promise<unknown>>();
function fifo<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const prev = tails.get(name) ?? Promise.resolve();
  const p = prev.catch(() => undefined).then(fn);
  const tail = p.catch(() => undefined);
  tails.set(name, tail);
  void tail.then(() => {
    if (tails.get(name) === tail) tails.delete(name);
  });
  return p;
}

/** Chạy `fn` độc quyền giữa các tab (cùng tên khóa). `locks` null → chỉ xếp hàng trong tab này. */
export function withTabLock<T>(
  name: string,
  fn: () => Promise<T>,
  locks?: LockManager | null,
): Promise<T> {
  const lm =
    locks === undefined
      ? ((globalThis as { navigator?: { locks?: LockManager } }).navigator?.locks ?? null)
      : locks;
  return lm ? lm.request(name, fn) : fifo(name, fn);
}

export interface ChangeChannel {
  post(): void;
  onChange(fn: () => void): () => void;
  close(): void;
}

/** Báo cho các tab khác biết dữ liệu đã đổi. Không có BroadcastChannel thì không làm gì. */
export function createChangeChannel(
  name: string,
  Ctor?: typeof BroadcastChannel | null,
): ChangeChannel {
  const C = Ctor === undefined ? (globalThis.BroadcastChannel ?? null) : Ctor;
  if (!C) return { post() {}, onChange: () => () => {}, close() {} };
  const ch = new C(name);
  return {
    post: () => ch.postMessage('changed'),
    onChange(fn) {
      const l = (): void => fn();
      ch.addEventListener('message', l);
      return () => ch.removeEventListener('message', l);
    },
    close: () => ch.close(),
  };
}

/**
 * Bọc các lệnh ghi dữ liệu trong khóa liên tab và báo kênh khi có đổi.
 * Lượt đồng bộ đang chạy trong tab này được nhập chung (không xếp khóa để chờ chính nó); lần gọi tay chen vào
 * lượt tự động thì xếp một lượt tay sau nó. Nhờ vậy không bao giờ chờ khóa trong khi giữ khóa.
 */
export function guardSync(
  sync: Sync,
  opts: { lockName: string; channel?: ChangeChannel; locks?: LockManager | null },
): Sync {
  const { lockName, channel, locks } = opts;
  const locked = <T>(fn: () => Promise<T>, changed: (r: T) => boolean = () => true): Promise<T> =>
    withTabLock(
      lockName,
      async () => {
        const r = await fn();
        if (changed(r)) channel?.post();
        return r;
      },
      locks,
    );

  let running: Promise<SyncResult> | null = null;
  let runningManual = false;
  let pendingManual: Promise<SyncResult> | null = null;

  function start(conn: Parameters<Sync['syncNow']>[0], manual: boolean): Promise<SyncResult> {
    runningManual = manual;
    const p = locked(
      () => sync.syncNow(conn, { manual }),
      (r) => r.changedPhone > 0 && !r.superseded,
    );
    running = p;
    const clear = (): void => {
      if (running === p) running = null;
    };
    p.then(clear, clear);
    return p;
  }

  return {
    ...sync,
    syncNow(conn, o = {}) {
      const manual = !!o.manual;
      if (running) {
        if (!manual || runningManual) return running;
        if (pendingManual) return pendingManual;
        const f = running
          .catch(() => undefined)
          .then(() => {
            pendingManual = null;
            return start(conn, true);
          });
        pendingManual = f;
        return f;
      }
      return start(conn, manual);
    },
    undoLastSync: () => locked(() => sync.undoLastSync()),
    restoreFromSheet: (conn) => locked(() => sync.restoreFromSheet(conn)),
    importData: (data) => locked(() => sync.importData(data)),
  };
}
