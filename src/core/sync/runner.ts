import { signal, type ReadonlySignal } from '@preact/signals';
import { parseBackup } from '../backup/backup';
import { AppError } from '../errors';
import type { KeyValue } from '../storage/kv';
import type { RecordStore } from '../storage/record-store';
import { nowIso } from '../util/date';
import type { Sync, SyncConfig, SyncResult, SyncStatus } from './engine';
import { callScript, parseConnection, type Connection, type FetchFn } from './transport';

export const CONNECTION_KEY = 'plan.connection';
export const AUTO_KEY = 'plan.autoSync';

export interface RunnerState {
  connected: boolean;
  running: boolean;
  auto: boolean;
  status: SyncStatus | null;
}

export interface SyncRunner {
  state: ReadonlySignal<RunnerState>;
  init(): Promise<void>;
  connect(code: string): Promise<{ version: string }>;
  disconnect(): Promise<void>;
  syncNow(): Promise<SyncResult>;
  setAuto(on: boolean): Promise<void>;
  start(): () => void;
  undoLastSync(): Promise<string>;
  restoreFromSheet(): Promise<void>;
  importText(text: string): Promise<void>;
}

export interface SyncRunnerOptions {
  /** Đã bọc `guardSync`. */
  sync: Sync;
  kv: KeyValue;
  store: RecordStore;
  fetch: FetchFn;
  service: string;
  backup: SyncConfig['backup'];
  /** Mã lỗi nếu chưa được đồng bộ, hoặc null. */
  canSync: () => string | null;
  /** Chạy sau lượt có thay đổi, ngoài khóa. */
  afterSync?: () => Promise<unknown>;
  debounceMs?: number;
  intervalMs?: number;
}

export function createSyncRunner(opts: SyncRunnerOptions): SyncRunner {
  const { sync, kv, store } = opts;
  const debounceMs = opts.debounceMs ?? 4000;
  const intervalMs = opts.intervalMs ?? 300_000;
  const state = signal<RunnerState>({ connected: false, running: false, auto: true, status: null });
  const patch = (p: Partial<RunnerState>): void => {
    state.value = { ...state.value, ...p };
  };

  let conn: Connection | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  /** Có sửa khi một lượt (tay hoặc tự động) đang chạy: chạy thêm một lượt sau khi nó xong. */
  let again = false;
  let autoRunning = false;
  /** Lượt đang chạy (tay hoặc tự động): ngắt kết nối và đổi Bảng tính đợi nó xong trước khi quên mốc. */
  let inFlight: Promise<unknown> | null = null;
  const settled = async (): Promise<void> => {
    while (inFlight) await inFlight.catch(() => undefined);
  };

  const refreshStatus = async (): Promise<void> => {
    patch({ status: await sync.status() });
  };
  const need = (): Connection => {
    if (!conn) throw new AppError('sync.not_connected');
    return conn;
  };
  const clearTimer = (): void => {
    if (timer) clearTimeout(timer);
    timer = null;
  };

  /** Một lượt qua `sync.syncNow`; `afterSync` chạy sau khi lượt đã xong (ngoài khóa), không nằm trong nó. */
  function runOnce(manual: boolean): Promise<SyncResult> {
    const p = runOnceInner(manual);
    const track = p.then(
      () => undefined,
      () => undefined,
    );
    inFlight = track;
    void track.then(() => {
      if (inFlight === track) inFlight = null;
    });
    return p;
  }

  async function runOnceInner(manual: boolean): Promise<SyncResult> {
    const c = need();
    const code = opts.canSync();
    if (code) throw new AppError(code);
    patch({ running: true });
    let result: SyncResult;
    try {
      result = await sync.syncNow(c, { manual });
    } catch (e) {
      patch({ running: false });
      await refreshStatus().catch(() => undefined);
      throw e;
    }
    patch({ running: false });
    if (result.changedPhone > 0 && !result.superseded && opts.afterSync) {
      await opts.afterSync().catch(() => undefined);
    }
    await refreshStatus().catch(() => undefined);
    return result;
  }

  async function runAuto(): Promise<void> {
    if (!conn || !state.value.auto || opts.canSync() || autoRunning) {
      if (autoRunning) again = true;
      return;
    }
    autoRunning = true;
    again = false;
    try {
      await runOnce(false);
    } catch (e) {
      // Lỗi của lượt tự động chỉ hiện ở trạng thái.
      const prev = state.value.status;
      if (!prev?.lastError) {
        const message = e instanceof Error ? e.message : String(e);
        const code = e instanceof AppError ? e.code : undefined;
        const lastError = { at: nowIso(), message, ...(code ? { code } : {}) };
        patch({ status: { ...(prev ?? { dirty: true }), lastError } });
      }
    } finally {
      autoRunning = false;
    }
    if (again) schedule();
  }

  function schedule(): void {
    clearTimer();
    if (!conn || !state.value.auto) return;
    timer = setTimeout(() => {
      timer = null;
      void runAuto();
    }, debounceMs);
  }

  return {
    state,

    async init() {
      conn = (await kv.get<Connection>(CONNECTION_KEY)) ?? null;
      const auto = (await kv.get<boolean>(AUTO_KEY)) ?? true;
      patch({ connected: !!conn, auto, status: await sync.status() });
    },

    async connect(code) {
      const blocked = opts.canSync();
      if (blocked) throw new AppError(blocked);
      const c = parseConnection(String(code ?? '').replace(/\s+/g, ''));
      if (!c) throw new AppError('sync.bad_code');
      const res = await callScript(c, { action: 'ping' }, { fetch: opts.fetch });
      if (res.service !== opts.service) throw new AppError('sync.wrong_service');
      const old = (await kv.get<Connection>(CONNECTION_KEY)) ?? conn;
      if (old && old.url !== c.url) {
        // Bảng tính khác: mốc cũ làm phép gộp coi dòng của Bảng mới là đã xóa.
        // Bỏ kết nối cũ trước khi đợi để không lượt nào bắt đầu với nó.
        const prevConn = conn;
        conn = null;
        clearTimer();
        try {
          await settled();
          await sync.forgetSyncState();
        } catch (e) {
          conn = prevConn;
          throw e;
        }
      }
      await kv.set(CONNECTION_KEY, c);
      conn = c;
      patch({ connected: true });
      return { version: typeof res.version === 'string' ? res.version : '' };
    },

    async disconnect() {
      // Không còn kết nối thì không lượt tự động mới nào bắt đầu; đợi lượt đang chạy xong rồi mới quên mốc.
      clearTimer();
      again = false;
      await kv.del(CONNECTION_KEY);
      conn = null;
      await settled();
      await sync.forgetSyncState();
      patch({ connected: false });
      await refreshStatus().catch(() => undefined);
    },

    async syncNow() {
      try {
        return await runOnce(true);
      } finally {
        // Có sửa trong lúc lượt tay chạy: lượt sau chạy sau khoảng chờ thường.
        if (again && !autoRunning) {
          again = false;
          schedule();
        }
      }
    },

    async setAuto(on) {
      await kv.set(AUTO_KEY, on);
      patch({ auto: on });
      if (!on) clearTimer();
    },

    start() {
      const unsub = store.subscribe(() => {
        void sync.markDirty().then(() => refreshStatus().catch(() => undefined));
        if (autoRunning || inFlight) again = true;
        schedule();
      });
      const iv = setInterval(() => void runAuto(), intervalMs);
      void runAuto();
      return () => {
        unsub();
        clearInterval(iv);
        clearTimer();
      };
    },

    async undoLastSync() {
      const at = await sync.undoLastSync();
      await refreshStatus();
      return at;
    },

    async restoreFromSheet() {
      await sync.restoreFromSheet(need());
      await refreshStatus();
    },

    async importText(text) {
      const data = parseBackup(text, opts.backup);
      await sync.importData(data);
      await refreshStatus();
    },
  };
}
