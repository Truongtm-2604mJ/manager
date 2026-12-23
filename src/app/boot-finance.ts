import { indexedDbAdapter } from '../core/storage/indexeddb';
import type { StorageAdapter } from '../core/storage/types';
import { FINANCE_SCHEMA_VERSION, FINANCE_STORES, openFinanceStore } from '../finance/store';
import type { FinanceServices } from '../finance/ui/finance-context';

export type { FinanceServices };

/** Mở dữ liệu Chi tiêu (IndexedDB riêng `manager-finance`); gọi sau khi giữ khóa tab. Chưa có đồng bộ. */
export async function bootFinance(
  opts: { adapter?: StorageAdapter; now?: () => Date } = {},
): Promise<FinanceServices> {
  const now = opts.now ?? (() => new Date());
  const adapter =
    opts.adapter ??
    (await indexedDbAdapter('manager-finance', FINANCE_STORES, FINANCE_SCHEMA_VERSION));
  const store = await openFinanceStore(adapter, { now });
  return { ctx: { store, now } };
}
