// Một Sheet giả lập chạy bản dựng `.gs` thật + các máy (createSync) nối vào nó qua transport.
// Dùng chung cho test đầu-cuối của lõi (bảng mẫu) và của từng phân hệ (bảng thật).
import type { Cell, TableDef } from '../../src/core/sheet/types';
import { memoryKv, type KeyValue } from '../../src/core/storage/kv';
import { memoryAdapter } from '../../src/core/storage/memory';
import { createRecordStore, type RecordStore } from '../../src/core/storage/record-store';
import type { BaseRecord, Snapshot } from '../../src/core/storage/types';
import { createSync, type SyncConfig } from '../../src/core/sync/engine';
import type { FetchFn } from '../../src/core/sync/transport';
import { makeGoogle, type FakeGoogle } from './fake-google';

export type Rec = BaseRecord & Record<string, unknown>;
export type Req = Record<string, unknown> & { action?: string };

export interface WorldOptions {
  /** Mã `.gs` đã dựng. */
  code: string;
  tables: TableDef[];
  stores: string[];
  backup: SyncConfig['backup'];
  views?: SyncConfig['views'];
  guide?: () => Cell[][];
  layout?: string;
}

export function snapshotOf(
  stores: string[],
  data: Record<string, Rec[]>,
  schemaVersion = 1,
): Snapshot {
  return {
    schemaVersion,
    stores: { ...Object.fromEntries(stores.map((s) => [s, []])), ...data },
  };
}

/** Một Sheet giả lập + các máy nối vào nó; mọi máy dùng chung đồng hồ với Sheet. */
export async function makeWorld(opts: WorldOptions, local: Record<string, Rec[]> = {}) {
  const clock = { t: Date.parse('2026-12-12T03:00:00.000Z') };
  const now = () => new Date(clock.t);
  const G: FakeGoogle = makeGoogle({ now: () => clock.t });
  G.run(opts.code);
  const conn = G.conn();
  const sent: Req[] = [];
  const sleeps: number[] = [];
  const hooks: {
    /** Chạy trước khi script nhận gói (một lần nếu trả 'once'). */
    before?: (req: Req) => Promise<unknown> | unknown;
    /** Sau khi script đã ghi: ném lỗi → app thấy lỗi mạng. */
    after?: (req: Req) => void;
  } = {};
  const fetch: FetchFn = async (_url, init) => {
    const req = G.decode(init.body) as Req;
    sent.push(req);
    await hooks.before?.(req);
    const out = await G.post(init.body);
    hooks.after?.(req);
    return { ok: true, status: 200, text: async () => JSON.stringify(out) };
  };
  /** `over`: thay bộ bảng, kho, sao lưu (máy chạy bản app khác, ví dụ app cũ nối vào script mới). */
  async function device(
    data: Record<string, Rec[]> = {},
    kv: KeyValue = memoryKv(),
    over: Partial<Pick<WorldOptions, 'tables' | 'stores' | 'backup' | 'guide'>> = {},
  ) {
    const o = { ...opts, ...over };
    const store: RecordStore = await createRecordStore(
      memoryAdapter(o.stores, snapshotOf(o.stores, data, o.backup.schemaVersion)),
      { now },
    );
    const sync = createSync({
      store,
      kv,
      tables: o.tables,
      backup: o.backup,
      views: o.views,
      guide: o.guide,
      fetch,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      now,
      layout: opts.layout ?? 'L1',
    });
    return { store, kv, sync, run: (o?: { manual?: boolean }) => sync.syncNow(conn, o) };
  }
  const me = await device(local);
  const tick = (ms = 1000) => {
    clock.t += ms;
  };
  const snaps = () => sent.filter((r) => r.action === 'snapshot');
  return { G, conn, sent, snaps, sleeps, hooks, clock, tick, device, ...me };
}
