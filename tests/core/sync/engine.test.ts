import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { AppError } from '../../../src/core/errors';
import type { Cell } from '../../../src/core/sheet/types';
import { memoryKv, type KeyValue } from '../../../src/core/storage/kv';
import { memoryAdapter } from '../../../src/core/storage/memory';
import { createRecordStore, type RecordStore } from '../../../src/core/storage/record-store';
import type { BaseRecord, Snapshot } from '../../../src/core/storage/types';
import { SYNC_KEYS, createSync, forgetBaseTables } from '../../../src/core/sync/engine';
import { guardSync } from '../../../src/core/sync/guard';
import type { FetchFn } from '../../../src/core/sync/transport';
import type { PulledTables } from '../../../src/core/sync/types';
import { TABLES, TECH, addRow, col, rec, rowOf, setCell } from './fixtures';

const KEY = 'test_key_0123456789abcdef';
const CONN = { url: 'https://script.google.com/macros/s/TEST/exec', key: KEY };
const STORES = ['parents', 'children', 'days'];
const BACKUP = {
  format: 'manager-test',
  app: 'test',
  schemaVersion: 1,
  migrations: [],
  stores: STORES,
};

type Parent = BaseRecord & { name: string; note?: string };
type Child = BaseRecord & { parentId: string; title: string };

type Req = Record<string, unknown> & { action: string };
type Hook = (req: Req) => Promise<Record<string, unknown> | void> | Record<string, unknown> | void;

/** Script giả: giữ các trang trong bộ nhớ, trả digest như script thật. */
function fakeScript() {
  const s = {
    tables: {} as PulledTables,
    views: {} as Record<string, Cell[][]>,
    guide: undefined as Cell[][] | undefined,
    backup: null as string | null,
    version: 'v2-test',
    /** Script mới: trả `names` (các trang nó biết). Script cũ: để trống, và không nhận trang lạ. */
    known: undefined as string[] | undefined,
    reqs: [] as Req[],
    /** Chạy trước khi xử lý; trả object → dùng làm câu trả lời. */
    before: undefined as Hook | undefined,
    /** Chạy sau khi script đã ghi; ném lỗi → app thấy lỗi mạng. */
    after: undefined as ((req: Req) => Promise<void> | void) | undefined,
    digest(): string {
      return JSON.stringify(
        Object.keys(s.tables)
          .sort()
          .map((k) => [k, s.tables[k]]),
      );
    },
    count(action: string): number {
      return s.reqs.filter((r) => r.action === action).length;
    },
    last(action: string): Req {
      return s.reqs.filter((r) => r.action === action).at(-1)!;
    },
    handle(req: Req): Record<string, unknown> {
      switch (req.action) {
        case 'digest':
          return { ok: true, digest: s.digest(), version: s.version, names: s.known };
        case 'pull': {
          const tables: PulledTables = {};
          for (const n of req.names as string[]) if (s.tables[n]) tables[n] = s.tables[n];
          return {
            ok: true,
            tables: structuredClone(tables),
            digest: s.digest(),
            version: s.version,
            names: s.known,
          };
        }
        case 'snapshot': {
          if (req.digest !== s.digest()) return { ok: false, error: 'conflict' };
          if (typeof req.backup !== 'string' && req.keepBackup && !s.backup) {
            return { ok: false, error: 'need_backup' };
          }
          for (const [k, v] of Object.entries(req.tables as PulledTables)) {
            if (s.known && !s.known.includes(k)) continue;
            s.tables[k] = structuredClone(v);
          }
          s.views = structuredClone(req.sheets as Record<string, Cell[][]>);
          s.guide = req.guide as Cell[][] | undefined;
          if (typeof req.backup === 'string') s.backup = req.backup;
          return { ok: true, digest: req.wantDigest ? s.digest() : undefined };
        }
        case 'restore':
          return s.backup ? { ok: true, backup: s.backup } : { ok: true };
        default:
          return { ok: false, error: 'unknown action' };
      }
    },
    fetch: (async (url, init) => {
      expect(url).toBe(CONN.url);
      let req = JSON.parse(init.body) as Record<string, unknown>;
      if (req.key !== KEY) return reply({ ok: false, error: 'auth' });
      if (typeof req.gz === 'string') {
        req = JSON.parse(gunzipSync(Buffer.from(req.gz, 'base64')).toString('utf8'));
      }
      const r = req as Req;
      s.reqs.push(r);
      const pre = await s.before?.(r);
      if (pre) return reply(pre);
      const out = s.handle(r);
      await s.after?.(r);
      return reply(out);
    }) as FetchFn,
  };
  return s;
}

function reply(o: unknown) {
  return { ok: true, status: 200, text: async () => JSON.stringify(o) };
}

const rows = (s: ReturnType<typeof fakeScript>, sheet: string): Cell[][] =>
  s.tables[sheet]?.rows ?? [];
const names = (s: ReturnType<typeof fakeScript>): string[] =>
  rows(s, 'Cha')
    .map((r) => String(r[col(s.tables, 'Cha', 'Tên')]))
    .sort();
const localNames = (store: RecordStore): string[] =>
  store
    .all<Parent>('parents')
    .map((r) => r.name)
    .sort();

const snap = (stores: Record<string, BaseRecord[]>): Snapshot => ({
  schemaVersion: 1,
  stores: { parents: [], children: [], days: [], ...stores },
});

async function setup(
  local: Record<string, BaseRecord[]> = {},
  o: { kv?: KeyValue; tables?: typeof TABLES } = {},
) {
  const clock = { t: Date.parse('2026-12-12T03:00:00.000Z') };
  const now = () => new Date(clock.t);
  const store = await createRecordStore(memoryAdapter(STORES, snap(local)), { now });
  const kv = o.kv ?? memoryKv();
  const script = fakeScript();
  const sleeps: number[] = [];
  const make = (layout = 'L1') =>
    createSync({
      store,
      kv,
      tables: o.tables ?? TABLES,
      backup: BACKUP,
      views: (st, today) => ({ 'Tổng quan': [[today, st.all('parents').length]] }),
      guide: () => [['Hướng dẫn']],
      fetch: script.fetch,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      now,
      layout,
    });
  const sync = make();
  /** Tiến đồng hồ (ms) để updatedAt các lần sửa khác nhau. */
  const tick = (ms = 1000) => {
    clock.t += ms;
  };
  return { store, kv, script, sync, sleeps, clock, tick, make };
}

async function codeOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(AppError);
    return (e as AppError).code;
  }
  throw new Error('expected rejection');
}

const A = () => rec('p1', { name: 'A' });
const kv0 = (w: { kv: KeyValue }) => w.kv.get('sync.base');

describe('createSync', () => {
  it('FR-DATA-02 đồng bộ hai chiều cơ bản', async () => {
    const w = await setup({ parents: [A()] });
    const r1 = await w.sync.syncNow(CONN);
    expect(r1.toSheet).toBe(1);
    expect(names(w.script)).toEqual(['A']);
    expect(w.script.views['Tổng quan']).toEqual([['2026-12-12', 1]]);
    expect(w.script.guide).toEqual([['Hướng dẫn']]);
    expect(await w.kv.get('sync.base')).toBeTruthy();

    w.tick();
    addRow(w.script.tables, 'Cha', { Tên: 'B' });
    setCell(w.script.tables, 'Cha', 'p1', 'Ghi chú', 'từ Sheet');
    await w.store.put<Parent>('parents', { id: 'p2', name: 'C' });
    const r2 = await w.sync.syncNow(CONN);
    expect(r2.created).toBe(1);
    expect(r2.fromSheet).toBe(1);
    expect(r2.changedPhone).toBe(2);
    expect(localNames(w.store)).toEqual(['A', 'B', 'C']);
    expect(w.store.get<Parent>('parents', 'p1')?.note).toBe('từ Sheet');
    expect(names(w.script)).toEqual(['A', 'B', 'C']);
    const bId = w.store.all<Parent>('parents').find((r) => r.name === 'B')!.id;
    expect(rowOf(w.script.tables, 'Cha', bId)).toBeTruthy();
  });

  it('NFR-REL-01 syncNow tách khỏi đối tượng vẫn chạy được, kể cả lượt tay nối sau lượt tự động', async () => {
    const w = await setup({ parents: [A()] });
    const { syncNow } = w.sync;
    const auto = syncNow(CONN);
    const manual = syncNow(CONN, { manual: true });
    await auto;
    expect((await manual).toSheet).toBeGreaterThanOrEqual(0);
    expect(names(w.script)).toEqual(['A']);
  });

  it('NFR-REL-02 guardSync trên engine thật: đồng bộ gộp lượt, nhập file chờ đồng bộ xong, đồng bộ lại vẫn đúng', async () => {
    const w = await setup({ parents: [A()] });
    let posts = 0;
    const g = guardSync(w.sync, {
      lockName: 'manager-sync',
      locks: null,
      channel: { post: () => void posts++, onChange: () => () => {}, close() {} },
    });
    const r1 = g.syncNow(CONN);
    const r2 = g.syncNow(CONN);
    expect(r2).toBe(r1); // cùng một lượt
    const imp = g.importData(snap({ parents: [rec('p9', { name: 'Z' })] }));
    expect((await r1).toSheet).toBe(1);
    expect(names(w.script)).toEqual(['A']); // nhập chờ lượt đồng bộ xong, không chen giữa
    await imp;
    expect(localNames(w.store)).toEqual(['Z']);
    await g.syncNow(CONN);
    expect(localNames(w.store)).toContain('Z');
    expect(names(w.script)).toContain('Z');
    expect(posts).toBeGreaterThanOrEqual(1);
  });

  it('không đổi gì → skipped, không gửi snapshot, dùng digest thay cho pull', async () => {
    const w = await setup({ parents: [A()] });
    await w.sync.syncNow(CONN);
    const pulls = w.script.count('pull');
    const r = await w.sync.syncNow(CONN);
    expect(r.skipped).toBe(true);
    expect(w.script.count('snapshot')).toBe(2);
    expect(w.script.count('pull')).toBe(pulls);
    expect(w.script.count('digest')).toBe(1);
  });

  it('chỉ gửi các trang khác Sheet; đổi layout thì gửi đủ', async () => {
    const w = await setup({
      parents: [A()],
      children: [rec('c1', { parentId: 'p1', title: 'x' })],
    });
    await w.sync.syncNow(CONN);
    expect(Object.keys(w.script.last('snapshot').tables as object).sort()).toEqual([
      'Cha',
      'Con',
      'Ngày',
    ]);
    w.tick();
    await w.store.put<Parent>('parents', { ...A(), note: 'n' });
    await w.sync.syncNow(CONN);
    expect(Object.keys(w.script.last('snapshot').tables as object)).toEqual(['Cha']);
    const r = await w.make('L2').syncNow(CONN);
    expect(r.skipped).toBeFalsy();
    expect(Object.keys(w.script.last('snapshot').tables as object)).toHaveLength(3);
  });

  it('Sheet đổi trang xem cũ (ngày mới) → không skip', async () => {
    const w = await setup({ parents: [A()] });
    await w.sync.syncNow(CONN);
    w.tick(24 * 3600 * 1000);
    const r = await w.sync.syncNow(CONN);
    expect(r.skipped).toBeFalsy();
    expect(w.script.count('snapshot')).toBe(3);
  });

  it('FR-DATA-06 hoàn tác lần nhận trả cả dữ liệu lẫn mốc; đồng bộ sau đó không xóa dòng nào trên Sheet', async () => {
    const w = await setup({ parents: [A()] });
    await w.sync.syncNow(CONN);
    await expect(codeOf(w.sync.undoLastSync())).resolves.toBe('sync.no_safety');
    const base1 = await w.kv.get('sync.base');

    w.tick();
    setCell(w.script.tables, 'Cha', 'p1', 'Ghi chú', 'sửa trên Sheet');
    addRow(w.script.tables, 'Cha', { Tên: 'B' });
    const r = await w.sync.syncNow(CONN);
    expect(r.changedPhone).toBe(2);
    expect(localNames(w.store)).toEqual(['A', 'B']);

    const at = await w.sync.undoLastSync();
    expect(at).toBe(new Date(w.clock.t).toISOString());
    expect(localNames(w.store)).toEqual(['A']);
    expect(w.store.get<Parent>('parents', 'p1')?.note).toBeUndefined();
    expect(await w.kv.get('sync.base')).toEqual(base1);

    w.tick();
    await w.sync.syncNow(CONN);
    expect(names(w.script)).toEqual(['A', 'B']);
    expect(rows(w.script, 'Cha')).toHaveLength(2);
  });

  it('NFR-REL-01 replaceAll trong lúc chờ pull → superseded, không ghi lô, không ghi mốc', async () => {
    const w = await setup({ parents: [A()] });
    await w.sync.syncNow(CONN);
    w.tick();
    setCell(w.script.tables, 'Cha', 'p1', 'Ghi chú', 'n1');
    addRow(w.script.tables, 'Cha', { Tên: 'B' });
    const imported = snap({ parents: [rec('p9', { name: 'Z' })] });
    w.script.before = async (req) => {
      if (req.action !== 'pull' && req.action !== 'digest') return;
      w.script.before = undefined;
      void w.store.replaceAll(imported);
      await w.sync.forgetSyncState();
    };
    const r = await w.sync.syncNow(CONN);
    expect(r.superseded).toBe(true);
    expect(w.script.count('snapshot')).toBe(2);
    expect(localNames(w.store)).toEqual(['Z']);
    expect(await w.kv.get('sync.base')).toBeUndefined();
    expect(await w.kv.get('sync.safety')).toBeUndefined();

    // Lần sau là lần đầu: Sheet thắng, không xóa gì.
    w.tick();
    const r2 = await w.sync.syncNow(CONN);
    expect(r2.deleted).toBe(0);
    expect(localNames(w.store)).toEqual(['A', 'B', 'Z']);
    expect(names(w.script)).toEqual(['A', 'B', 'Z']);
    expect(w.store.get<Parent>('parents', 'p1')?.note).toBe('n1');
  });

  it('NFR-REL-01 replaceAll trong lúc chờ snapshot → superseded, không ghi lô, không ghi mốc', async () => {
    const w = await setup({ parents: [A()] });
    await w.sync.syncNow(CONN);
    const base1 = await w.kv.get('sync.base');
    w.tick();
    addRow(w.script.tables, 'Cha', { Tên: 'B' });
    const imported = snap({ parents: [rec('p9', { name: 'Z' })] });
    w.script.after = async (req) => {
      if (req.action !== 'snapshot') return;
      w.script.after = undefined;
      void w.store.replaceAll(imported);
      await w.sync.forgetSyncState();
    };
    const r = await w.sync.syncNow(CONN);
    expect(r.superseded).toBe(true);
    expect(localNames(w.store)).toEqual(['Z']);
    expect(await w.kv.get('sync.base')).toBeUndefined();
    expect(base1).toBeTruthy();

    w.tick();
    const r2 = await w.sync.syncNow(CONN);
    expect(r2.deleted).toBe(0);
    expect(localNames(w.store)).toEqual(['A', 'B', 'Z']);
    expect(names(w.script)).toEqual(['A', 'B', 'Z']);
    expect(w.store.all('parents')).toHaveLength(3);
  });

  it('FR-DATA-06 hoàn tác gọi trong lúc chờ snapshot → chờ lượt đó xong rồi mới hoàn tác, mốc là mốc đã trả', async () => {
    const w = await setup({ parents: [A()] });
    await w.sync.syncNow(CONN);
    w.tick();
    setCell(w.script.tables, 'Cha', 'p1', 'Ghi chú', 'n1');
    await w.sync.syncNow(CONN);
    const baseBefore = await kv0(w);

    w.tick();
    addRow(w.script.tables, 'Cha', { Tên: 'B' });
    let undo!: Promise<string>;
    w.script.after = async (req) => {
      if (req.action !== 'snapshot') return;
      w.script.after = undefined;
      undo = w.sync.undoLastSync();
    };
    const r = await w.sync.syncNow(CONN);
    expect(r.superseded).toBeUndefined();
    await undo;
    expect(localNames(w.store)).toEqual(['A']);
    expect(await w.kv.get('sync.base')).toEqual(baseBefore);

    w.tick();
    await w.sync.syncNow(CONN);
    expect(localNames(w.store)).toEqual(['A', 'B']);
    expect(names(w.script)).toEqual(['A', 'B']);
  });

  it('FR-DATA-08 restoreFromSheet dựng lại dữ liệu, xóa mốc; lần sau Sheet thắng, không xóa gì', async () => {
    const old = await setup({ parents: [A(), rec('p2', { name: 'B' })] });
    await old.sync.syncNow(CONN);
    {
      const w = await setup();
      w.script.tables = old.script.tables;
      w.script.backup = old.script.backup;
      await w.kv.set('sync.base', { at: 'x', rows: {} });
      await w.kv.set('sync.safety', { at: 'x', data: snap({}), base: null });
      await w.kv.set('sync.cache', { digest: 'd', tables: {} });
      await w.sync.restoreFromSheet(CONN);
      expect(localNames(w.store)).toEqual(['A', 'B']);
      expect(w.store.get('parents', 'p1')).toEqual(old.store.get('parents', 'p1'));
      expect(await w.kv.get('sync.base')).toBeUndefined();
      expect(await w.kv.get('sync.safety')).toBeUndefined();
      expect(await w.kv.get('sync.cache')).toBeUndefined();

      w.tick();
      const r = await w.sync.syncNow(CONN);
      expect(r.deleted).toBe(0);
      expect(r.changedPhone).toBe(0);
      expect(names(w.script)).toEqual(['A', 'B']);
    }
  });

  it('restoreFromSheet: Sheet chưa có bản sao lưu → sync.no_backup, dữ liệu giữ nguyên', async () => {
    const w = await setup({ parents: [A()] });
    expect(await codeOf(w.sync.restoreFromSheet(CONN))).toBe('sync.no_backup');
    expect(localNames(w.store)).toEqual(['A']);
  });

  it('FR-DATA-07 forgetSyncState sau nhập file → lần sau là lần đầu', async () => {
    const w = await setup({ parents: [A(), rec('p2', { name: 'B' })] });
    await w.sync.syncNow(CONN);
    w.tick();
    await w.store.replaceAll(snap({ parents: [rec('p3', { name: 'C' })] }));
    await w.sync.forgetSyncState();
    expect(await w.kv.get('sync.base')).toBeUndefined();
    expect(await w.kv.get('sync.safety')).toBeUndefined();
    expect(await w.kv.get('sync.cache')).toBeUndefined();
    const r = await w.sync.syncNow(CONN);
    expect(r.deleted).toBe(0);
    expect(names(w.script)).toEqual(['A', 'B', 'C']);
    expect(localNames(w.store)).toEqual(['A', 'B', 'C']);
  });

  it('NFR-REL-03 snapshot lỗi mạng sau khi script đã ghi → lần sau không tạo dòng trùng', async () => {
    const w = await setup({ parents: [A()] });
    await w.sync.syncNow(CONN);
    const base1 = await w.kv.get('sync.base');
    w.tick();
    addRow(w.script.tables, 'Cha', { Tên: 'B' });
    w.script.after = (req) => {
      if (req.action !== 'snapshot') return;
      w.script.after = undefined;
      throw new TypeError('Failed to fetch');
    };
    expect(await codeOf(w.sync.syncNow(CONN))).toBe('sync.network');
    expect(localNames(w.store)).toEqual(['A']);
    expect(await w.kv.get('sync.base')).toEqual(base1);
    const written = rows(w.script, 'Cha').find((x) => x[1] === 'B')!;
    expect(written[0]).not.toBe('');

    w.tick();
    await w.sync.syncNow(CONN);
    expect(names(w.script)).toEqual(['A', 'B']);
    expect(localNames(w.store)).toEqual(['A', 'B']);
    expect(w.store.get('parents', String(written[0]))).toBeTruthy();
  });

  it('busy → thử lại sau 7 giây tối đa 3 lần (sleep giả)', async () => {
    const w = await setup({ parents: [A()] });
    let n = 0;
    w.script.before = (req) =>
      req.action === 'pull' && n++ < 3 ? { ok: false, error: 'busy' } : undefined;
    await w.sync.syncNow(CONN);
    expect(w.sleeps).toEqual([7000, 7000, 7000]);
    expect(names(w.script)).toEqual(['A']);

    const v = await setup({ parents: [A()] });
    v.script.before = (req) => (req.action === 'pull' ? { ok: false, error: 'busy' } : undefined);
    expect(await codeOf(v.sync.syncNow(CONN))).toBe('sync.busy');
    expect(v.sleeps).toEqual([7000, 7000, 7000]);
    expect(v.script.count('pull')).toBe(4);
    expect(v.script.count('snapshot')).toBe(0);
  });

  it('busy ở snapshot cũng thử lại', async () => {
    const w = await setup({ parents: [A()] });
    let n = 0;
    w.script.before = (req) =>
      req.action === 'snapshot' && n++ < 1 ? { ok: false, error: 'busy' } : undefined;
    await w.sync.syncNow(CONN);
    expect(w.sleeps).toEqual([7000]);
    expect(names(w.script)).toEqual(['A']);
  });

  it('conflict → làm lại một lần (pull lại đủ)', async () => {
    const w = await setup({ parents: [A()] });
    await w.sync.syncNow(CONN);
    w.tick();
    await w.store.put<Parent>('parents', { ...A(), note: 'máy' });
    let n = 0;
    w.script.before = (req) => {
      if (req.action === 'snapshot' && n++ === 0) {
        addRow(w.script.tables, 'Cha', { Tên: 'B' }); // ai đó sửa Sheet giữa pull và snapshot
        return { ok: false, error: 'conflict' };
      }
    };
    const pulls = w.script.count('pull');
    await w.sync.syncNow(CONN);
    expect(w.script.count('pull')).toBe(pulls + 1);
    expect(localNames(w.store)).toEqual(['A', 'B']);
    expect(names(w.script)).toEqual(['A', 'B']);

    w.script.before = (req) =>
      req.action === 'snapshot' ? { ok: false, error: 'conflict' } : undefined;
    w.tick();
    await w.store.put<Parent>('parents', { ...A(), note: 'máy 2' });
    expect(await codeOf(w.sync.syncNow(CONN))).toBe('sync.conflict');
  });

  it('need_backup → gửi lại kèm bản sao lưu', async () => {
    const w = await setup({ parents: [A()] });
    await w.sync.syncNow(CONN);
    w.script.backup = null; // trang _Sao lưu bị xóa
    w.tick();
    await w.store.put<Parent>('parents', { ...A(), note: 'n' });
    await w.sync.syncNow(CONN);
    const snaps = w.script.reqs.filter((r) => r.action === 'snapshot');
    expect(snaps).toHaveLength(4);
    expect(snaps[2].keepBackup).toBe(true);
    expect(snaps[2].backup).toBeUndefined();
    expect(typeof snaps[3].backup).toBe('string');
    const parsed = JSON.parse(w.script.backup!) as { data: { parents: { note?: string }[] } };
    expect(parsed.data.parents[0].note).toBe('n');
  });

  it('bản sao lưu chỉ gửi khi đổi, tối đa mỗi ngày một lần, đồng bộ tay thì gửi', async () => {
    const w = await setup({ parents: [A()] });
    const sent = () => typeof w.script.last('snapshot').backup === 'string';
    await w.sync.syncNow(CONN);
    expect(sent()).toBe(true);

    w.tick();
    await w.store.put<Parent>('parents', { ...A(), note: '1' });
    await w.sync.syncNow(CONN);
    expect(sent()).toBe(false);
    expect(w.script.last('snapshot').keepBackup).toBe(true);

    w.tick();
    await w.store.put<Parent>('parents', { ...A(), note: '2' });
    await w.sync.syncNow(CONN, { manual: true });
    expect(sent()).toBe(true);
    expect(JSON.parse(w.script.backup!).data.parents[0].note).toBe('2');

    // Ngày mới, dữ liệu không đổi → không gửi.
    w.tick(24 * 3600 * 1000);
    await w.sync.syncNow(CONN);
    expect(w.script.count('snapshot')).toBe(5);
    expect(sent()).toBe(false);

    // Dữ liệu đổi, cùng ngày đó lần đầu gửi → gửi.
    w.tick();
    await w.store.put<Parent>('parents', { ...A(), note: '3' });
    await w.sync.syncNow(CONN);
    expect(sent()).toBe(true);

    // Đồng bộ tay mà không đổi gì → không gửi lại bản giống hệt.
    w.tick();
    await w.store.put<Parent>('parents', { ...A(), note: '3' });
    await w.sync.markDirty();
    await w.sync.syncNow(CONN, { manual: true });
    expect(w.script.count('snapshot')).toBe(7);
    expect(sent()).toBe(false);
  });

  it('bản sao lưu gửi lên đã gồm thay đổi nhận từ Sheet; lần sau không coi là đổi', async () => {
    const w = await setup({ parents: [A()] });
    await w.sync.syncNow(CONN);
    w.tick();
    setCell(w.script.tables, 'Cha', 'p1', 'Ghi chú', 'từ Sheet');
    await w.sync.syncNow(CONN, { manual: true });
    expect(JSON.parse(w.script.backup!).data.parents[0].note).toBe('từ Sheet');
    w.tick();
    await w.store.put<Child>('children', { id: 'c1', parentId: 'p1', title: 't' });
    await w.store.remove('children', 'c1');
    await w.sync.markDirty();
    await w.sync.syncNow(CONN, { manual: true });
    expect(w.script.count('snapshot')).toBe(4);
    expect(typeof w.script.last('snapshot').backup).toBe('undefined');
  });

  it('FR-DATA-05 status có lastOk, lastError có lý do, lastReport có số dòng từ chối', async () => {
    const w = await setup({ parents: [A()] });
    expect(await w.sync.status()).toEqual({ dirty: false });
    await w.sync.syncNow(CONN);
    w.tick();
    addRow(w.script.tables, 'Con', { Cha: 'Không có', 'Tiêu đề': 'x' });
    await w.sync.syncNow(CONN);
    const st = await w.sync.status();
    expect(st.lastOk).toBe(new Date(w.clock.t).toISOString());
    expect(st.lastError).toBeUndefined();
    expect(st.lastReport?.rejected).toBe(1);
    expect(st.lastReport?.rejectedRows?.[0]).toMatchObject({ sheet: 'Con' });
    const noteCol = col(w.script.tables, 'Con', TECH.note);
    expect(rows(w.script, 'Con')[0][noteCol]).not.toBe('');

    w.tick();
    w.script.before = () => {
      throw new TypeError('offline');
    };
    expect(await codeOf(w.sync.syncNow(CONN))).toBe('sync.network');
    const st2 = await w.sync.status();
    expect(st2.lastError).toEqual({
      at: new Date(w.clock.t).toISOString(),
      message: 'offline',
      code: 'sync.network',
    });
    expect(st2.lastOk).toBe(st.lastOk);
  });

  it('dirty: markDirty bật, đồng bộ xong tắt; sửa trong lúc đồng bộ thì giữ', async () => {
    const w = await setup({ parents: [A()] });
    await w.sync.markDirty();
    expect((await w.sync.status()).dirty).toBe(true);
    await w.sync.syncNow(CONN);
    expect((await w.sync.status()).dirty).toBe(false);
    expect(((await w.kv.get('sync.state')) as { dirty: boolean }).dirty).toBe(false);

    w.script.before = async (req) => {
      if (req.action !== 'snapshot') return;
      w.script.before = undefined;
      await w.sync.markDirty();
    };
    w.tick();
    await w.store.put<Parent>('parents', { ...A(), note: 'x' });
    await w.sync.syncNow(CONN);
    expect((await w.sync.status()).dirty).toBe(true);
  });

  it('dirty thì không skip dù Sheet không đổi', async () => {
    const w = await setup({ parents: [A()] });
    await w.sync.syncNow(CONN);
    await w.sync.markDirty();
    const r = await w.sync.syncNow(CONN);
    expect(r.skipped).toBeFalsy();
    expect(w.script.count('snapshot')).toBe(3);
  });

  it('NFR-REL-01 sửa trong máy lúc chờ snapshot không bị ghi đè; lần sau lên Sheet', async () => {
    const w = await setup({ parents: [A()] });
    await w.sync.syncNow(CONN);
    w.tick();
    setCell(w.script.tables, 'Cha', 'p1', 'Ghi chú', 'Sheet');
    w.script.after = async (req) => {
      if (req.action !== 'snapshot') return;
      w.script.after = undefined;
      w.tick();
      await w.store.put<Parent>('parents', { ...A(), note: 'máy' });
    };
    await w.sync.syncNow(CONN);
    expect(w.store.get<Parent>('parents', 'p1')?.note).toBe('máy');
    w.tick();
    await w.sync.syncNow(CONN);
    expect(rowOf(w.script.tables, 'Cha', 'p1')[col(w.script.tables, 'Cha', 'Ghi chú')]).toBe('máy');
  });

  it('bản ghi trong thùng rác được Sheet sửa → khôi phục, bỏ deletedAt', async () => {
    const w = await setup({ parents: [A()] });
    await w.sync.syncNow(CONN);
    w.tick();
    await w.store.trash('parents', 'p1');
    setCell(w.script.tables, 'Cha', 'p1', 'Ghi chú', 'sửa');
    w.tick();
    await w.sync.syncNow(CONN);
    const p = w.store.get<Parent>('parents', 'p1');
    expect(p?.note).toBe('sửa');
    expect(p?.deletedAt).toBeUndefined();
  });

  it('dấu Xóa trên Sheet → vào thùng rác, có bản an toàn để hoàn tác', async () => {
    const w = await setup({ parents: [A(), rec('p2', { name: 'B' })] });
    await w.sync.syncNow(CONN);
    w.tick();
    setCell(w.script.tables, 'Cha', 'p2', TECH.del, 'x');
    const r = await w.sync.syncNow(CONN);
    expect(r.deleted).toBe(1);
    expect(localNames(w.store)).toEqual(['A']);
    expect(w.store.get('parents', 'p2', { includeTrashed: true })?.deletedAt).toBeTruthy();
    expect(names(w.script)).toEqual(['A']);
    await w.sync.undoLastSync();
    expect(localNames(w.store)).toEqual(['A', 'B']);
  });

  it('thứ tự ghi: bản an toàn trước, rồi một batch duy nhất, mốc lưu cuối cùng', async () => {
    const log: string[] = [];
    const inner = memoryKv();
    const kv: KeyValue = {
      get: (k) => inner.get(k),
      set: async (k, v) => {
        await inner.set(k, v);
        log.push(`kv:${k}`);
      },
      del: (k) => inner.del(k),
    };
    const w = await setup({ parents: [A()] }, { kv });
    await w.sync.syncNow(CONN);
    w.store.subscribe(() => log.push('store'));
    w.tick();
    setCell(w.script.tables, 'Cha', 'p1', 'Ghi chú', 'từ Sheet');
    addRow(w.script.tables, 'Cha', { Tên: 'B' });
    addRow(w.script.tables, 'Cha', { Tên: 'C' });
    log.length = 0;
    const r = await w.sync.syncNow(CONN);
    expect(r.changedPhone).toBe(3);
    expect(log.filter((x) => x === 'store')).toHaveLength(1);
    const safety = log.indexOf('kv:sync.safety');
    const batch = log.indexOf('store');
    const base = log.indexOf('kv:sync.base');
    expect(safety).toBeGreaterThanOrEqual(0);
    expect(safety).toBeLessThan(batch);
    expect(batch).toBeLessThan(base);
    const sf = await w.kv.get<{ data: Snapshot }>('sync.safety');
    expect(sf!.data.stores.parents.map((x) => x.id)).toEqual(['p1']);
  });

  it('NFR-REL-01 replaceAll trong lúc lưu bản an toàn → superseded, không ghi lô, không ghi mốc', async () => {
    let hook: (() => Promise<void>) | undefined;
    const inner = memoryKv();
    const kv: KeyValue = {
      get: (k) => inner.get(k),
      set: async (k, v) => {
        await inner.set(k, v);
        if (k === 'sync.safety' && hook) {
          const h = hook;
          hook = undefined;
          await h();
        }
      },
      del: (k) => inner.del(k),
    };
    const w = await setup({ parents: [A()] }, { kv });
    await w.sync.syncNow(CONN);
    w.tick();
    addRow(w.script.tables, 'Cha', { Tên: 'B' });
    hook = async () => {
      void w.store.replaceAll(snap({ parents: [rec('p9', { name: 'Z' })] }));
      await w.sync.forgetSyncState();
    };
    const r = await w.sync.syncNow(CONN);
    expect(r.superseded).toBe(true);
    expect(localNames(w.store)).toEqual(['Z']);
    expect(await w.kv.get('sync.base')).toBeUndefined();
    expect(await w.kv.get('sync.cache')).toBeUndefined();
  });

  it('busy: tối đa 3 lần cho cả một lần đồng bộ', async () => {
    const w = await setup({ parents: [A()] });
    let n = 0;
    w.script.before = (req) =>
      (req.action === 'pull' && n++ < 2) || req.action === 'snapshot'
        ? { ok: false, error: 'busy' }
        : undefined;
    expect(await codeOf(w.sync.syncNow(CONN))).toBe('sync.busy');
    expect(w.sleeps).toEqual([7000, 7000, 7000]);
    expect(w.script.count('snapshot')).toBe(2);
  });

  it('NFR-REL-03 bản ghi tạo ở máy lên Sheet rồi snapshot lỗi mạng → lần sau đúng một dòng, không trash', async () => {
    const w = await setup({ parents: [A()] });
    await w.sync.syncNow(CONN);
    const base1 = await w.kv.get('sync.base');
    w.tick();
    await w.store.put<Parent>('parents', { id: 'p2', name: 'B' });
    w.script.after = (req) => {
      if (req.action !== 'snapshot') return;
      w.script.after = undefined;
      throw new TypeError('Failed to fetch');
    };
    expect(await codeOf(w.sync.syncNow(CONN))).toBe('sync.network');
    expect(rows(w.script, 'Cha').filter((x) => x[0] === 'p2')).toHaveLength(1);
    expect(await w.kv.get('sync.base')).toEqual(base1);

    w.tick();
    const r = await w.sync.syncNow(CONN);
    expect(r.deleted).toBe(0);
    expect(r.changedPhone).toBe(0);
    expect(rows(w.script, 'Cha').filter((x) => x[0] === 'p2')).toHaveLength(1);
    expect(names(w.script)).toEqual(['A', 'B']);
    expect(w.store.get('parents', 'p2')?.deletedAt).toBeUndefined();
    expect(localNames(w.store)).toEqual(['A', 'B']);
    expect(await w.kv.get('sync.safety')).toBeUndefined();
  });

  it('FR-DATA-06 hoàn tác dùng một lần: lần hoàn tác thứ hai báo sync.no_safety, dữ liệu giữ nguyên', async () => {
    const w = await setup({ parents: [A()] });
    await w.sync.syncNow(CONN);
    w.tick();
    addRow(w.script.tables, 'Cha', { Tên: 'B' });
    await w.sync.syncNow(CONN);
    await w.sync.undoLastSync();
    expect(await w.kv.get('sync.safety')).toBeUndefined();
    expect(localNames(w.store)).toEqual(['A']);
    await w.store.put<Parent>('parents', { id: 'p3', name: 'C' });
    expect(await codeOf(w.sync.undoLastSync())).toBe('sync.no_safety');
    expect(localNames(w.store)).toEqual(['A', 'C']);
  });

  it('một lần đồng bộ tại một thời điểm: gọi khi đang chạy nhận lại lần đang chạy', async () => {
    const w = await setup({ parents: [A()] });
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    w.script.before = async (req) => {
      if (req.action === 'pull') await gate;
    };
    const p1 = w.sync.syncNow(CONN);
    const p2 = w.sync.syncNow(CONN);
    expect(p2).toBe(p1);
    release();
    await p1;
    expect(w.script.count('pull')).toBe(1);
    expect(w.script.count('snapshot')).toBe(2);
    // Xong rồi thì lần gọi sau chạy lần mới.
    w.script.before = undefined;
    await w.sync.markDirty();
    await w.sync.syncNow(CONN);
    expect(w.script.count('snapshot')).toBe(3);
  });
  it('FR-DATA-06 hoàn tác chờ lượt đồng bộ đang chạy', async () => {
    const w = await setup({ parents: [A()] });
    await w.sync.syncNow(CONN);
    w.tick();
    addRow(w.script.tables, 'Cha', { Tên: 'B' });
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    w.script.before = async (req) => {
      if (req.action === 'pull') await gate;
    };
    const run = w.sync.syncNow(CONN);
    let undone = false;
    const undo = w.sync.undoLastSync().then((at) => {
      undone = true;
      return at;
    });
    await new Promise((r) => setTimeout(r, 5));
    expect(undone).toBe(false);
    release();
    await run;
    await undo;
    // Hoàn tác thấy bản an toàn do lượt vừa xong ghi: dữ liệu về lại như trước lượt đó.
    expect(localNames(w.store)).toEqual(['A']);
  });

  it('FR-DATA-06 nhập dữ liệu chờ lượt đồng bộ đang chạy', async () => {
    const w = await setup({ parents: [A()] });
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    w.script.before = async (req) => {
      if (req.action === 'pull') await gate;
    };
    const run = w.sync.syncNow(CONN);
    let done = false;
    const imp = w.sync.importData(snap({ parents: [rec('p9', { name: 'Z' })] })).then(() => {
      done = true;
    });
    await new Promise((r) => setTimeout(r, 5));
    expect(done).toBe(false);
    release();
    await run;
    await imp;
    expect(localNames(w.store)).toEqual(['Z']);
  });

  it('FR-DATA-04 đồng bộ tay chen vào lượt tự động vẫn chạy thêm một lượt tay', async () => {
    const w = await setup({ parents: [A()] });
    await w.sync.syncNow(CONN);
    w.tick();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    w.script.before = async (req) => {
      if (req.action === 'pull') await gate;
    };
    await w.store.put<Parent>('parents', { id: 'p2', name: 'B' });
    const auto = w.sync.syncNow(CONN);
    const m1 = w.sync.syncNow(CONN, { manual: true });
    const m2 = w.sync.syncNow(CONN, { manual: true });
    expect(m1).not.toBe(auto);
    expect(m2).toBe(m1);
    release();
    await auto;
    const r = await m1;
    expect(await m2).toBe(r);
    // Lượt tay thật sự chạy (không bị nuốt): đúng hai lượt sau lượt đầu (tự động rồi tay), không hơn.
    expect(w.script.reqs.filter((q) => q.action === 'snapshot')).toHaveLength(3);
    w.script.before = undefined;
  });

  it('FR-DATA-04 lượt đang chạy đã là lượt tay thì gọi tay nhận lại đúng lượt đó', async () => {
    const w = await setup({ parents: [A()] });
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    w.script.before = async (req) => {
      if (req.action === 'pull') await gate;
    };
    const p1 = w.sync.syncNow(CONN, { manual: true });
    expect(w.sync.syncNow(CONN, { manual: true })).toBe(p1);
    release();
    await p1;
  });

  it('NFR-REL-01 hoàn tác: ghi mốc lỗi sau khi thay dữ liệu → lần sau là lần đầu, không dòng nào bị xóa khỏi Sheet', async () => {
    const mem = memoryKv();
    let failBase = false;
    const kv: KeyValue = {
      get: (k) => mem.get(k),
      del: (k) => mem.del(k),
      set: (k, v) =>
        failBase && k === 'sync.base' ? Promise.reject(new Error('quota')) : mem.set(k, v),
    };
    const w = await setup({ parents: [A()] }, { kv });
    await w.sync.syncNow(CONN);
    w.tick();
    addRow(w.script.tables, 'Cha', { Tên: 'B' }); // dòng chỉ có trên Sheet, máy nhận về rồi hoàn tác
    await w.sync.syncNow(CONN);
    expect(localNames(w.store)).toEqual(['A', 'B']);
    failBase = true;
    await expect(w.sync.undoLastSync()).rejects.toThrow('quota');
    failBase = false;
    expect(localNames(w.store)).toEqual(['A']);
    expect(await mem.get('sync.base')).toBeUndefined(); // mốc cũ (có B) không còn
    w.tick();
    const r = await w.sync.syncNow(CONN);
    expect(r.deleted).toBe(0);
    expect(names(w.script)).toEqual(['A', 'B']); // B vẫn còn trên Sheet
    expect(localNames(w.store)).toEqual(['A', 'B']);
  });

  it('NFR-REL-01 importData: thay dữ liệu lỗi sau khi xóa mốc → lần sau là lần đầu, Sheet không mất dòng', async () => {
    const w = await setup({ parents: [A(), rec('p2', { name: 'B' })] });
    await w.sync.syncNow(CONN);
    expect(await w.kv.get('sync.base')).toBeTruthy();
    const real = w.store.replaceAll.bind(w.store);
    w.store.replaceAll = () => Promise.reject(new Error('đĩa đầy'));
    await expect(w.sync.importData(snap({ parents: [rec('p9', { name: 'Z' })] }))).rejects.toThrow(
      'đĩa đầy',
    );
    w.store.replaceAll = real;
    expect(await w.kv.get('sync.base')).toBeUndefined();
    expect(await w.kv.get('sync.cache')).toBeUndefined();
    // Máy trống sau một lần nhập lỗi nửa chừng cũng không xóa gì trên Sheet.
    await w.store.remove('parents', 'p2');
    w.tick();
    const r = await w.sync.syncNow(CONN);
    expect(r.deleted).toBe(0);
    expect(names(w.script)).toEqual(['A', 'B']);
  });

  it('FR-DATA-08 importData thay dữ liệu và xóa mốc theo đúng thứ tự', async () => {
    const w = await setup({ parents: [A()] });
    await w.sync.syncNow(CONN);
    const order: string[] = [];
    const del = w.kv.del.bind(w.kv);
    w.kv.del = async (k) => {
      if (k === 'sync.base') order.push('del base');
      return del(k);
    };
    const real = w.store.replaceAll.bind(w.store);
    w.store.replaceAll = (d) => {
      order.push('replaceAll');
      return real(d);
    };
    await w.sync.importData(snap({ parents: [rec('p9', { name: 'Z' })] }));
    expect(order).toEqual(['del base', 'replaceAll']);
    expect(localNames(w.store)).toEqual(['Z']);
  });

  it('NFR-REL-01 mốc bị quên trong lúc đồng bộ đang chạy (dù chưa thay dữ liệu) → superseded, không ghi lại mốc cũ', async () => {
    const w = await setup({ parents: [A()] });
    await w.sync.syncNow(CONN);
    w.tick();
    await w.store.put<Parent>('parents', { ...A(), note: 'x' });
    w.script.before = async (req) => {
      if (req.action !== 'snapshot') return;
      w.script.before = undefined;
      await w.sync.forgetSyncState();
    };
    const r = await w.sync.syncNow(CONN);
    expect(r.superseded).toBe(true);
    expect(await w.kv.get('sync.base')).toBeUndefined();
  });

  it('FR-DATA-08 máy chưa có mốc đồng bộ trước: gửi keepBackup, không thay bản sao lưu trên Sheet', async () => {
    const w = await setup({ parents: [A()] });
    w.script.backup = '{"cũ":"đầy đủ"}';
    await w.sync.syncNow(CONN);
    expect(w.script.last('snapshot').keepBackup).toBe(true);
    expect(w.script.last('snapshot').backup).toBeUndefined();
    expect(w.script.backup).toBe('{"cũ":"đầy đủ"}');
    expect(w.script.count('snapshot')).toBe(1);
  });

  it('FR-STEP-19 bảng late mà script không báo thì không bị coi là bị xóa, không gửi, không vào mốc', async () => {
    const late = TABLES.map((t) => (t.key === 'days' ? { ...t, late: true } : t));
    const day = rec('2026-12-01', { day: '2026-12-01', body: 'x' });
    const w = await setup({ parents: [A()], days: [day] }, { tables: late });
    w.script.known = ['Cha', 'Con', 'Ngày'];
    await w.sync.syncNow(CONN);
    expect(rows(w.script, 'Ngày')).toHaveLength(1);

    // Script cũ: không có `names`, không biết trang Ngày, Sheet không còn trang đó.
    w.script.known = ['Cha', 'Con'];
    delete w.script.tables['Ngày'];
    const respond = w.script.handle;
    w.script.handle = (req) => {
      const out = respond(req);
      delete out.names;
      return out;
    };
    for (let i = 0; i < 2; i++) {
      w.tick();
      await w.store.put<Parent>('parents', { ...A(), name: `A${i}` });
      await w.sync.syncNow(CONN);
      expect(w.store.get('days', '2026-12-01')?.deletedAt).toBeUndefined();
      expect(Object.keys(w.script.last('snapshot').tables as object)).not.toContain('Ngày');
      expect((await w.sync.status()).lastReport?.missingSheets).toEqual(['Ngày']);
      const base = (await kv0(w)) as { rows: Record<string, unknown> };
      expect(Object.keys(base.rows)).not.toContain('days');
    }

    // Script mới biết trang: bản ghi được gửi.
    w.script.handle = respond;
    w.script.known = ['Cha', 'Con', 'Ngày'];
    w.tick();
    await w.sync.syncNow(CONN);
    expect(rows(w.script, 'Ngày')).toHaveLength(1);
    expect(w.store.get('days', '2026-12-01')?.deletedAt).toBeUndefined();
    expect((await w.sync.status()).lastReport?.missingSheets).toEqual([]);
  });

  describe('trang must: script cũ không được ghi gì', () => {
    const must = TABLES.map((t) => (t.key === 'days' ? { ...t, late: true, must: true } : t));
    const day = () => rec('2026-12-01', { day: '2026-12-01', body: 'x' });

    async function expectOld(w: Awaited<ReturnType<typeof setup>>, before: Snapshot) {
      expect(await codeOf(w.sync.syncNow(CONN))).toBe('sync.script_old');
      expect(w.script.count('snapshot')).toBe(0);
      expect(w.store.snapshot()).toEqual(before);
    }

    it('names thiếu trang must → sync.script_old, không gửi snapshot, dữ liệu máy không đổi', async () => {
      const w = await setup({ parents: [A()], days: [day()] }, { tables: must });
      w.script.known = ['Cha', 'Con'];
      await expectOld(w, w.store.snapshot());
      expect((await w.sync.status()).lastError?.code).toBe('sync.script_old');
    });

    it('script không trả names → cũng là script cũ', async () => {
      const w = await setup({ parents: [A()] }, { tables: must });
      w.script.known = undefined;
      await expectOld(w, w.store.snapshot());
    });

    it('đường digest (Sheet không đổi, có bản lưu) vẫn kiểm trước khi ghi', async () => {
      const w = await setup({ parents: [A()], days: [day()] }, { tables: must });
      w.script.known = ['Cha', 'Con', 'Ngày'];
      await w.sync.syncNow(CONN);
      expect(await w.kv.get(SYNC_KEYS.cache)).toBeTruthy();
      const snaps = w.script.count('snapshot');
      w.tick();
      await w.store.put<Parent>('parents', { ...A(), name: 'sửa' });
      w.script.known = ['Cha', 'Con']; // script bị dán lại bản cũ, Sheet y nguyên
      const before = w.store.snapshot();
      expect(await codeOf(w.sync.syncNow(CONN))).toBe('sync.script_old');
      expect(w.script.count('digest')).toBeGreaterThan(0);
      expect(w.script.count('snapshot')).toBe(snaps);
      expect(w.store.snapshot()).toEqual(before);
    });

    it('digest không trả names dù bản lưu có names → script cũ', async () => {
      const w = await setup({ parents: [A()], days: [day()] }, { tables: must });
      w.script.known = ['Cha', 'Con', 'Ngày'];
      await w.sync.syncNow(CONN);
      const snaps = w.script.count('snapshot');
      w.script.known = undefined;
      w.tick();
      await w.store.put<Parent>('parents', { ...A(), name: 'sửa' });
      expect(await codeOf(w.sync.syncNow(CONN))).toBe('sync.script_old');
      expect(w.script.count('snapshot')).toBe(snaps);
    });

    it('script báo đủ trang must thì đồng bộ bình thường; trang late không must vẫn bỏ qua như cũ', async () => {
      const w = await setup({ parents: [A()], days: [day()] }, { tables: must });
      w.script.known = ['Cha', 'Con', 'Ngày'];
      await w.sync.syncNow(CONN);
      expect(rows(w.script, 'Ngày')).toHaveLength(1);
    });
  });

  it('forgetBaseTables bỏ bảng khỏi mốc, xóa bản an toàn và bản Sheet đã lưu', async () => {
    const w = await setup({ parents: [A()], days: [rec('2026-12-01', { day: '2026-12-01' })] });
    await w.sync.syncNow(CONN);
    w.tick();
    setCell(w.script.tables, 'Cha', 'p1', 'Tên', 'B'); // Sheet đổi → máy nhận → có bản an toàn
    await w.sync.syncNow(CONN);
    expect(await w.kv.get(SYNC_KEYS.safety)).toBeTruthy();
    expect(await w.kv.get(SYNC_KEYS.cache)).toBeTruthy();
    await forgetBaseTables(w.kv, ['days']);
    const base = (await kv0(w)) as { rows: Record<string, unknown> };
    expect(Object.keys(base.rows).sort()).toEqual(['children', 'parents']);
    expect(await w.kv.get(SYNC_KEYS.safety)).toBeUndefined();
    expect(await w.kv.get(SYNC_KEYS.cache)).toBeUndefined();
    await forgetBaseTables(memoryKv(), ['days']); // chưa có mốc: không lỗi
  });
});
