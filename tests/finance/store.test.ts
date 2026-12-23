import { expect, it } from 'vitest';
import { memoryAdapter } from '../../src/core/storage/memory';
import { FINANCE_STORES, openFinanceStore } from '../../src/finance/store';

it('FIN-STORE mở kho Chi tiêu và ghi được', async () => {
  const store = await openFinanceStore(memoryAdapter(FINANCE_STORES));
  await store.put<{ id: string; date: string; createdAt: string; updatedAt: string }>('entries', {
    id: 'k1',
    date: '2026-12-08',
  });
  expect(store.all('entries')).toHaveLength(1);
});
