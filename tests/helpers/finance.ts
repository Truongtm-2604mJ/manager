import { memoryAdapter } from '../../src/core/storage/memory';
import type { FinCtx } from '../../src/finance/service/context';
import { FINANCE_STORES, openFinanceStore } from '../../src/finance/store';

/** Kho Chi tiêu trong bộ nhớ với đồng hồ giả: mỗi lần đọc giờ tiến 1 giây. `set` đặt lại giờ. */
export async function finCtx(
  start = '2026-12-15T03:00:00Z',
): Promise<FinCtx & { set: (iso: string) => void }> {
  let t = Date.parse(start);
  const now = (): Date => new Date((t += 1000));
  const store = await openFinanceStore(memoryAdapter(FINANCE_STORES), { now });
  return { store, now, set: (iso) => void (t = Date.parse(iso)) };
}
