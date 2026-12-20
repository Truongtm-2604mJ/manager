import { exportBackup, parseBackup } from '../backup/backup';
import { AppError } from '../errors';
import type { Migration } from '../migrate/migrate';
import { TECH, type Cell, type TableDef } from '../sheet/types';
import type { KeyValue } from '../storage/kv';
import { memoryAdapter } from '../storage/memory';
import { createRecordStore, type RecordStore, type RecordTx } from '../storage/record-store';
import type { BaseRecord, Snapshot } from '../storage/types';
import { nowIso, todayYmd } from '../util/date';
import { merge } from './merge';
import { callScript, type Connection, type FetchFn } from './transport';
import type { Base, MergeOp, MergeReport, PulledTables } from './types';

export const SYNC_KEYS = {
  base: 'sync.base',
  safety: 'sync.safety',
  cache: 'sync.cache',
  state: 'sync.state',
} as const;

export const BUSY_WAIT_MS = 7000;
export const BUSY_RETRIES = 3;

export type SyncResult = MergeReport & {
  changedPhone: number;
  skipped?: boolean;
  superseded?: boolean;
};

export type LastReport = {
  at: string;
  fromSheet: number;
  created: number;
  deleted: number;
  toSheet: number;
  overwrittenPhone: number;
  overwrittenSheet: number;
  /** Số dòng bị từ chối. */
  rejected: number;
  rejectedRows: MergeReport['rejected'];
  ignored: string[];
  scriptVersion: string;
  /** Trang `late` mà script trên Sheet chưa biết: bỏ qua cả lần đồng bộ, dữ liệu chỉ lưu trong máy. */
  missingSheets: string[];
};

export type SyncState = {
  lastOk?: string;
  lastError?: { at: string; message: string; code?: string };
  lastReport?: LastReport;
  lastVersion?: string;
  /** `YYYY-MM-DD|layout` của lần gửi gần nhất. */
  lastFull?: string;
  lastBackupHash?: string;
  lastBackupDay?: string;
  dirty?: boolean;
};

export type SyncStatus = {
  lastOk?: string;
  lastError?: { at: string; message: string; code?: string };
  lastReport?: LastReport;
  dirty: boolean;
};

export type Safety = { at: string; data: Snapshot; base: Base | null };
export type PullCache = { digest: string; tables: PulledTables; names?: string[] };

export interface SyncConfig {
  store: RecordStore;
  kv: KeyValue;
  /** Thứ tự cha → con. */
  tables: TableDef[];
  backup: {
    format: string;
    app: string;
    schemaVersion: number;
    migrations: Migration[];
    stores: string[];
  };
  views?: (store: RecordStore, today: string) => Record<string, Cell[][]>;
  guide?: () => Cell[][];
  fetch: FetchFn;
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
  /** Đổi khi thay bố cục trang xem: buộc gửi đủ một lần. */
  layout: string;
}

export interface Sync {
  syncNow(conn: Connection, opts?: { manual?: boolean }): Promise<SyncResult>;
  undoLastSync(): Promise<string>;
  restoreFromSheet(conn: Connection): Promise<void>;
  forgetSyncState(): Promise<void>;
  /** Thay toàn bộ dữ liệu (nhập, khôi phục): xóa mốc trước, rồi mới thay dữ liệu. */
  importData(data: Snapshot): Promise<void>;
  markDirty(): Promise<void>;
  status(): Promise<SyncStatus>;
}

/** Dấu vân tay chữ: hai hàm băm 32 bit độc lập (FNV-1a và kiểu Murmur) + độ dài. */
export function textHash(s: string): string {
  let h1 = 2166136261;
  let h2 = 0x9747b28c;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x5bd1e995);
    h2 = (h2 ^ (h2 >>> 15)) >>> 0;
  }
  return `${h1.toString(16)}${h2.toString(16).padStart(8, '0')}:${s.length}`;
}

const norm = (t: { headers: Cell[]; rows: Cell[][] }): string =>
  JSON.stringify([
    t.headers.map(String),
    t.rows.map((r) => t.headers.map((_, i) => (r[i] == null ? '' : String(r[i])))),
  ]);
const sameOne = (
  a: { headers: Cell[]; rows: Cell[][] } | undefined,
  b: { headers: Cell[]; rows: Cell[][] } | undefined,
): boolean => !!a && !!b && norm(a) === norm(b);
/** Bỏ `lines`/`drop` (chỉ đúng với Sheet lúc pull) trước khi lưu làm bản Sheet đã biết. */
function plain(t: PulledTables): PulledTables {
  const out: PulledTables = {};
  for (const [k, v] of Object.entries(t)) out[k] = { headers: v.headers, rows: v.rows };
  return out;
}
/**
 * Bản đã lưu chỉ dùng lại được khi không dòng nào có thể kéo theo số dòng nguồn: số dòng của bản đã lưu
 * là thứ tự trong máy, không phải thứ tự thật trên Sheet. Dòng chưa có Mã, Mã trùng hoặc có ghi chú đồng bộ
 * (dòng bị từ chối) đều cần số dòng thật của lần pull.
 */
function needsRealLines(t: PulledTables): boolean {
  return Object.values(t).some((v) => {
    const head = v.headers.map((h) => String(h ?? '').trim());
    const i = head.indexOf(TECH.id);
    if (i < 0) return false;
    const n = head.indexOf(TECH.note);
    const ids = new Set<string>();
    return v.rows.some((r) => {
      const id = String(r[i] ?? '').trim();
      if (id === '' || ids.has(id)) return true;
      ids.add(id);
      return n >= 0 && String(r[n] ?? '').trim() !== '';
    });
  });
}
function sameTables(a: PulledTables, b: PulledTables): boolean {
  const ka = Object.keys(a).sort();
  const kb = Object.keys(b).sort();
  return ka.join('|') === kb.join('|') && ka.every((k) => norm(a[k]) === norm(b[k]));
}

const strList = (v: unknown): string[] | undefined =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : undefined;
/** Mốc không có các bảng này: bản ghi của chúng không bị xét là đã xóa khi bảng quay lại. */
function dropKeys(base: Base, keys: string[]): Base {
  const rows = { ...base.rows };
  for (const k of keys) delete rows[k];
  return { ...base, rows };
}
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const hasCode = (e: unknown, code: string): boolean => e instanceof AppError && e.code === code;
const errorInfo = (e: unknown): { message: string; code?: string } =>
  e instanceof AppError ? { message: messageOf(e), code: e.code } : { message: messageOf(e) };
const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const recKey = (store: string, id: string): string => `${store}\u0000${id}`;

function emptyReport(): MergeReport {
  return {
    fromSheet: 0,
    created: 0,
    deleted: 0,
    toSheet: 0,
    overwrittenPhone: 0,
    overwrittenSheet: 0,
    rejected: [],
    ignoredSheets: [],
  };
}

/** Nội dung dùng để biết bản sao lưu có đổi không: bỏ dấu thời gian kỹ thuật. */
function contentHash(s: Snapshot): string {
  const stores = Object.keys(s.stores)
    .sort()
    .map((k) => [
      k,
      [...s.stores[k]]
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        .map((r) => {
          const c: Record<string, unknown> = { ...r };
          delete c.createdAt;
          delete c.updatedAt;
          return c;
        }),
    ]);
  return textHash(JSON.stringify([s.schemaVersion, stores]));
}

/** Ghi thao tác gộp; `keep` false → bỏ qua thao tác đó. Bản ghi được put luôn là bản còn sống. */
function applyOps(tx: RecordTx, ops: MergeOp[], keep: (op: MergeOp) => boolean): void {
  for (const op of ops) {
    if (!keep(op)) continue;
    if (op.put) {
      const rec = { ...op.put };
      delete rec.deletedAt;
      tx.put(op.store, rec as unknown as BaseRecord);
    } else if (op.trash) {
      tx.trash(op.store, op.trash);
    } else if (op.remove) {
      tx.remove(op.store, op.remove);
    }
  }
}

/** Bỏ các bảng khỏi mốc đồng bộ, xóa bản an toàn và bản Sheet đã lưu: lần sau các bảng đó như lần đầu. */
export async function forgetBaseTables(kv: KeyValue, keys: string[]): Promise<void> {
  const base = await kv.get<Base>(SYNC_KEYS.base);
  if (base) await kv.set(SYNC_KEYS.base, dropKeys(base, keys));
  await Promise.all([kv.del(SYNC_KEYS.safety), kv.del(SYNC_KEYS.cache)]);
}

export function createSync(cfg: SyncConfig): Sync {
  const { store, kv } = cfg;
  const now = cfg.now ?? (() => new Date());
  const sleep = cfg.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const names = cfg.tables.map((t) => t.sheet);

  /** Tăng mỗi lần markDirty: đồng bộ chỉ xóa cờ dirty khi không có sửa nào sau lúc bắt đầu. */
  let dirtySeq = 0;
  let inFlight: Promise<SyncResult> | null = null;
  /** Lượt đang chạy là lượt tay: gọi tay khi đó không cần thêm lượt nào. */
  let inFlightManual = false;
  /** Lượt tay chờ chạy sau lượt tự động đang chạy; nhiều lần gọi tay chỉ có một lượt này. */
  let followUp: Promise<SyncResult> | null = null;
  /** Tăng khi mốc bị xóa hoặc thay (quên, hoàn tác, nhập): đồng bộ đang chạy thôi ghi mốc, như với `gen`. */
  let epoch = 0;

  /** Cập nhật `sync.state` tuần tự (đọc–sửa–ghi không mất cập nhật). */
  let stateTail: Promise<unknown> = Promise.resolve();
  function updateState(patch: (s: SyncState) => Partial<SyncState>): Promise<void> {
    const p = stateTail.then(async () => {
      const cur = (await kv.get<SyncState>(SYNC_KEYS.state)) ?? {};
      const next: Record<string, unknown> = { ...cur, ...patch(cur) };
      for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
      await kv.set(SYNC_KEYS.state, next);
    });
    stateTail = p.catch(() => undefined);
    return p;
  }

  /** Sheet bận (lần đồng bộ trước chưa xong): đợi rồi thử lại; `budget` dùng chung cho cả một lần đồng bộ. */
  async function call(
    conn: Connection,
    body: object,
    budget: { busy: number },
  ): Promise<Record<string, unknown>> {
    for (;;) {
      try {
        return await callScript(conn, body, { fetch: cfg.fetch });
      } catch (e) {
        if (hasCode(e, 'sync.busy') && budget.busy < BUSY_RETRIES) {
          budget.busy += 1;
          await sleep(BUSY_WAIT_MS);
          continue;
        }
        throw e;
      }
    }
  }

  function markDirty(): Promise<void> {
    dirtySeq += 1;
    return updateState(() => ({ dirty: true }));
  }

  async function forgetSyncState(): Promise<void> {
    epoch += 1;
    await Promise.all([kv.del(SYNC_KEYS.base), kv.del(SYNC_KEYS.safety), kv.del(SYNC_KEYS.cache)]);
    await markDirty();
  }

  async function run(
    conn: Connection,
    manual: boolean,
    gen0: number,
    seq0: number,
    epoch0: number,
  ): Promise<SyncResult> {
    const stale = (): boolean => store.gen() !== gen0 || epoch !== epoch0;
    const superseded = (rp: MergeReport = emptyReport()): SyncResult => ({
      ...rp,
      changedPhone: 0,
      superseded: true,
    });
    const st0 = (await kv.get<SyncState>(SYNC_KEYS.state)) ?? {};
    const startDirty = !!st0.dirty;
    const today = todayYmd(now());
    const full = `${today}|${cfg.layout}`;
    const budget = { busy: 0 };

    for (let attempt = 0; attempt < 2; attempt++) {
      // 1) Lấy Sheet: Sheet không đổi kể từ lần gửi trước (digest khớp) → dùng bản đã lưu.
      let pulled: {
        tables: PulledTables;
        digest: string;
        version: string;
        names?: string[];
        /** Các trang script vừa báo trong chính câu trả lời này (không lấy từ bản đã lưu). */
        answered?: string[];
      } | null = null;
      if (attempt === 0) {
        const cache = await kv.get<PullCache>(SYNC_KEYS.cache);
        // Bản đã lưu không dùng khi có dòng cần số dòng thật của lần pull (xem needsRealLines).
        if (cache?.digest && !needsRealLines(cache.tables)) {
          const dj = await call(conn, { action: 'digest', names }, budget);
          if (dj.digest === cache.digest) {
            pulled = {
              tables: cache.tables,
              digest: cache.digest,
              version: str(dj.version),
              names: strList(dj.names) ?? cache.names,
              answered: strList(dj.names),
            };
          }
        }
      }
      if (!pulled) {
        const pj = await call(conn, { action: 'pull', names }, budget);
        if (!isObj(pj.tables)) throw new AppError('sync.script', 'Script không trả về bảng');
        pulled = {
          tables: pj.tables as PulledTables,
          digest: str(pj.digest),
          version: str(pj.version),
          names: strList(pj.names),
          answered: strList(pj.names),
        };
      }
      // Trang bắt buộc mà script không báo (hoặc không báo `names` nào: script cũ): dừng trước khi ghi gì.
      if (cfg.tables.some((t) => t.must && !pulled!.answered?.includes(t.sheet))) {
        throw new AppError('sync.script_old');
      }
      const base0 = (await kv.get<Base>(SYNC_KEYS.base)) ?? null;
      // Chờ các ghi đang xếp hàng (kể cả replaceAll) xong để đọc đúng dữ liệu hiện tại.
      await store.batch(() => undefined);

      // 2) Gộp (đồng bộ, không await giữa kiểm gen và đọc máy).
      if (stale()) return superseded();
      // Trang `late` mà script không báo (script cũ, không có `names`) bị bỏ khỏi cả lần đồng bộ này.
      const known = pulled.names ?? [];
      const missing = cfg.tables.filter((t) => t.late && !known.includes(t.sheet));
      const active = cfg.tables.filter((t) => !missing.includes(t));
      const activeKeys = active.map((t) => t.key);
      const pulledTables: PulledTables = {};
      for (const t of active)
        if (pulled.tables[t.sheet]) pulledTables[t.sheet] = pulled.tables[t.sheet];
      const local: Record<string, BaseRecord[]> = {};
      const trashed: Record<string, BaseRecord[]> = {};
      const seen = new Map<string, string>();
      for (const k of activeKeys) {
        const all = store.all(k, { includeTrashed: true });
        local[k] = all.filter((r) => !r.deletedAt);
        trashed[k] = all.filter((r) => r.deletedAt);
        for (const r of all) seen.set(recKey(k, r.id), JSON.stringify(r));
      }
      const before = store.snapshot();
      const at = nowIso(now());
      const res = merge({
        tables: active,
        local,
        trashed,
        pulled: pulledTables,
        pulledAt: at,
        base:
          base0 && missing.length
            ? dropKeys(
                base0,
                missing.map((t) => t.key),
              )
            : base0,
        now: at,
      });
      const rp = res.report;
      const changed = res.changedPhone;
      const summary = (): LastReport => ({
        at,
        fromSheet: rp.fromSheet,
        created: rp.created,
        deleted: rp.deleted,
        toSheet: rp.toSheet,
        overwrittenPhone: rp.overwrittenPhone,
        overwrittenSheet: rp.overwrittenSheet,
        rejected: rp.rejected.length,
        rejectedRows: rp.rejected,
        ignored: rp.ignoredSheets,
        scriptVersion: pulled.version,
        missingSheets: missing.map((t) => t.sheet),
      });
      const clearDirty = (s: SyncState): Partial<SyncState> => ({
        dirty: dirtySeq === seq0 ? false : s.dirty,
      });

      // 3) Không đổi gì cả hai bên, trang xem đã của hôm nay → chỉ xác nhận đã khớp.
      if (
        !startDirty &&
        attempt === 0 &&
        changed === 0 &&
        rp.fromSheet + rp.created + rp.deleted + rp.overwrittenPhone + rp.overwrittenSheet === 0 &&
        rp.rejected.length === 0 &&
        st0.lastFull === full &&
        sameTables(pulledTables, res.tables)
      ) {
        if (stale()) return superseded(rp);
        await kv.set(SYNC_KEYS.base, res.base);
        await updateState((s) => ({
          lastOk: at,
          lastError: undefined,
          lastReport: summary(),
          ...clearDirty(s),
        }));
        return { ...rp, changedPhone: 0, skipped: true };
      }

      // 4) Dựng trạng thái sau gộp (bản chiếu, không đụng kho thật) cho trang xem và bản sao lưu.
      const viewNames = [
        ...new Set([...Object.keys(before.stores), ...cfg.tables.map((t) => t.key)]),
      ];
      const view = await createRecordStore(memoryAdapter(viewNames, before), {
        now: () => new Date(at),
      });
      await view.batch((tx) => applyOps(tx, res.ops, () => true));
      const backupText = exportBackup(view, {
        format: cfg.backup.format,
        app: cfg.backup.app,
        now: () => new Date(at),
      });
      const bh = contentHash(view.snapshot());

      const fullSend =
        (st0.lastFull ?? '').split('|')[1] !== cfg.layout || st0.lastVersion !== pulled.version;
      const sendTables: PulledTables = {};
      for (const k of Object.keys(res.tables)) {
        if (fullSend || !sameOne(pulledTables[k], res.tables[k])) sendTables[k] = res.tables[k];
      }
      const backupSame = st0.lastBackupHash === bh;
      // Máy chưa có mốc (máy trống, hoặc vừa nhập/khôi phục): không thay bản sao lưu trên Sheet, vì bản đó
      // có thể là bản đầy đủ duy nhất. Sheet chưa có bản nào thì `need_backup` vẫn buộc gửi.
      const sendBackup = base0 !== null && !backupSame && (manual || st0.lastBackupDay !== today);
      const payload: Record<string, unknown> = {
        action: 'snapshot',
        digest: pulled.digest,
        names,
        tables: sendTables,
        sheets: cfg.views ? cfg.views(view, today) : {},
        guide: cfg.guide ? cfg.guide() : undefined,
        backupHash: bh,
        at,
        wantDigest: true,
      };
      if (sendBackup) payload.backup = backupText;
      else payload.keepBackup = true;

      // 5) Gửi Sheet trước (NFR-REL-03), rồi mới ghi về máy.
      if (stale()) return superseded(rp);
      let snap: Record<string, unknown>;
      try {
        try {
          snap = await call(conn, payload, budget);
        } catch (e) {
          if (!hasCode(e, 'sync.need_backup')) throw e;
          delete payload.keepBackup;
          payload.backup = backupText;
          snap = await call(conn, payload, budget);
        }
      } catch (e) {
        if (hasCode(e, 'sync.conflict') && attempt === 0) continue;
        throw e;
      }

      // 6) Bản an toàn trước (dữ liệu + mốc trước lần này), rồi ghi lô, rồi mới lưu mốc.
      //    Trước mỗi bước đều kiểm gen: dữ liệu đã bị thay (nhập/hoàn tác/khôi phục) thì không ghi gì thêm.
      if (stale()) return superseded(rp);
      if (changed > 0) {
        await store.batch(() => undefined); // chờ các ghi đang xếp hàng để bản an toàn đúng hiện trạng
        if (stale()) return superseded(rp);
        const safety: Safety = { at, data: store.snapshot(), base: base0 };
        await kv.set(SYNC_KEYS.safety, safety);
      }
      if (stale()) return superseded(rp);
      if (res.ops.length > 0) {
        // Một batch duy nhất; bỏ qua bản ghi người dùng vừa sửa trong lúc chờ.
        await store.batch((tx) => {
          applyOps(tx, res.ops, (op) => {
            const id = String(op.put ? op.put.id : (op.trash ?? op.remove));
            const cur = store.get(op.store, id, { includeTrashed: true });
            return (cur ? JSON.stringify(cur) : undefined) === seen.get(recKey(op.store, id));
          });
        });
      }

      // 7) Mốc lưu cuối cùng.
      if (stale()) return superseded(rp);
      const sentBackup = typeof payload.backup === 'string';
      const digest = str(snap.digest);
      const writes: Promise<void>[] = [];
      writes.push(kv.set(SYNC_KEYS.base, res.base));
      writes.push(
        digest
          ? kv.set(SYNC_KEYS.cache, {
              digest,
              tables: plain({ ...pulledTables, ...sendTables }),
              ...(pulled.names ? { names: pulled.names } : {}),
            } satisfies PullCache)
          : kv.del(SYNC_KEYS.cache),
      );
      writes.push(
        updateState((s) => ({
          lastOk: at,
          lastError: undefined,
          lastReport: summary(),
          lastVersion: pulled.version,
          lastFull: full,
          lastBackupHash: sentBackup || backupSame ? bh : st0.lastBackupHash,
          lastBackupDay: sentBackup ? today : st0.lastBackupDay,
          ...clearDirty(s),
        })),
      );
      await Promise.all(writes);
      return { ...rp, changedPhone: changed };
    }
    /* c8 ignore next */
    throw new AppError('sync.conflict');
  }

  /** Đợi lượt đồng bộ đang chạy (kể cả lượt tay nối sau) xong, lỗi hay không, để thay dữ liệu không đè lên nó. */
  async function settle(): Promise<void> {
    while (inFlight || followUp) await (followUp ?? inFlight)?.catch(() => undefined);
  }

  async function importData(data: Snapshot): Promise<void> {
    await settle();
    // Mốc xóa trước, dữ liệu thay sau: thay lỗi thì lần sau là lần đầu (Sheet thắng, không xóa gì).
    // Thứ tự nằm ở một chỗ này để nơi gọi không thể làm sai.
    await forgetSyncState();
    await store.replaceAll(data);
    epoch += 1;
  }

  const api: Sync = {
    syncNow(conn, opts = {}) {
      // Một lần đồng bộ tại một thời điểm: gọi khi đang chạy → nhận lại đúng lần đang chạy.
      // Riêng gọi tay khi lượt đang chạy là lượt tự động: thêm đúng một lượt tay sau nó (để bản sao lưu
      // bắt buộc vẫn được gửi); mọi lần gọi tay chen vào cùng nhận kết quả lượt đó.
      if (inFlight) {
        if (!opts.manual || inFlightManual) return inFlight;
        if (followUp) return followUp;
        const prev = inFlight;
        const f: Promise<SyncResult> = prev
          .catch(() => undefined)
          .then(() => {
            followUp = null;
            return api.syncNow(conn, { manual: true });
          });
        followUp = f;
        return f;
      }
      inFlightManual = !!opts.manual;
      const gen0 = store.gen();
      const seq0 = dirtySeq;
      const epoch0 = epoch;
      const p = (async () => {
        try {
          return await run(conn, !!opts.manual, gen0, seq0, epoch0);
        } catch (e) {
          const at = nowIso(now());
          await updateState(() => ({ lastError: { at, ...errorInfo(e) } })).catch(() => undefined);
          throw e;
        } finally {
          inFlight = null;
        }
      })();
      inFlight = p;
      return p;
    },

    async undoLastSync() {
      await settle();
      const sf = await kv.get<Safety>(SYNC_KEYS.safety);
      if (!sf) throw new AppError('sync.no_safety');
      // Xóa mốc TRƯỚC khi thay dữ liệu: nếu thay hoặc ghi mốc lỗi giữa chừng, lần sau là lần đầu
      // (Sheet thắng, không dòng nào bị xóa khỏi Sheet).
      epoch += 1;
      await kv.del(SYNC_KEYS.base);
      await store.replaceAll(sf.data);
      epoch += 1;
      if (sf.base) await kv.set(SYNC_KEYS.base, sf.base);
      // Dùng một lần: hoàn tác lần nữa không được đưa lại cặp dữ liệu + mốc cũ.
      await kv.del(SYNC_KEYS.safety);
      await markDirty();
      return sf.at;
    },

    async restoreFromSheet(conn) {
      const j = await call(conn, { action: 'restore' }, { busy: 0 });
      if (typeof j.backup !== 'string' || j.backup === '') throw new AppError('sync.no_backup');
      const data = parseBackup(j.backup, cfg.backup);
      await importData(data);
    },

    importData,

    forgetSyncState,
    markDirty,

    async status() {
      const s = (await kv.get<SyncState>(SYNC_KEYS.state)) ?? {};
      const out: SyncStatus = { dirty: !!s.dirty };
      if (s.lastOk) out.lastOk = s.lastOk;
      if (s.lastError) out.lastError = s.lastError;
      if (s.lastReport) out.lastReport = s.lastReport;
      return out;
    },
  };
  return api;
}
