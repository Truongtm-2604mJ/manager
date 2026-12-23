import { indexedDbAdapter } from '../core/storage/indexeddb';
import { indexedDbKv, type KeyValue } from '../core/storage/kv';
import type { StorageAdapter } from '../core/storage/types';
import { createSync } from '../core/sync/engine';
import { guardSync } from '../core/sync/guard';
import { createSyncRunner } from '../core/sync/runner';
import type { FetchFn } from '../core/sync/transport';
import { hasFinanceSample } from '../finance/service/sample';
import { financeGuideRows } from '../finance/sheet/guide';
import { FINANCE_TABLES } from '../finance/sheet/tables';
import { financeViews } from '../finance/sheet/views';
import { FINANCE_SCHEMA_VERSION, FINANCE_STORES, openFinanceStore } from '../finance/store';
import type { FinanceServices } from '../finance/ui/finance-context';

export type { FinanceServices };

export const FINANCE_BACKUP = {
  format: 'manager-finance',
  app: 'finance',
  schemaVersion: FINANCE_SCHEMA_VERSION,
  migrations: [],
  stores: FINANCE_STORES,
};

const realFetch: FetchFn = (url, init) => globalThis.fetch(url, init);

/**
 * Mở dữ liệu Chi tiêu (IndexedDB riêng `manager-finance`) và dựng đồng bộ với Sheet Chi tiêu riêng
 * (mã kết nối riêng, lưu trong kv `manager-finance-kv`); gọi sau khi giữ khóa tab.
 */
export async function bootFinance(
  opts: { adapter?: StorageAdapter; kv?: KeyValue; fetch?: FetchFn; now?: () => Date } = {},
): Promise<FinanceServices> {
  const now = opts.now ?? (() => new Date());
  const adapter =
    opts.adapter ??
    (await indexedDbAdapter('manager-finance', FINANCE_STORES, FINANCE_SCHEMA_VERSION));
  const kv = opts.kv ?? (await indexedDbKv('manager-finance-kv'));
  const fetchFn = opts.fetch ?? realFetch;
  const store = await openFinanceStore(adapter, { now });
  const ctx = { store, now };
  const sync = guardSync(
    createSync({
      store,
      kv,
      tables: FINANCE_TABLES,
      backup: FINANCE_BACKUP,
      views: (s) => financeViews(s),
      guide: financeGuideRows,
      fetch: fetchFn,
      now,
      layout: 'finance-1',
    }),
    { lockName: 'manager.sync.finance' },
  );
  const runner = createSyncRunner({
    sync,
    kv,
    store,
    fetch: fetchFn,
    service: 'manager-finance',
    backup: FINANCE_BACKUP,
    canSync: () => (hasFinanceSample(ctx) ? 'finance.sample_present' : null),
  });
  await runner.init();
  const stop = runner.start();
  return { ctx, runner, stop };
}
