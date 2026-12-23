import { openRecordStore } from '../core/storage/open';
import type { RecordStore } from '../core/storage/record-store';
import type { StorageAdapter } from '../core/storage/types';

export const FINANCE_STORES: string[] = ['entries', 'periods', 'accounts', 'funds', 'fundRows'];
export const FINANCE_SCHEMA_VERSION = 1;

export function openFinanceStore(
  adapter: StorageAdapter,
  opts: { now?: () => Date } = {},
): Promise<RecordStore> {
  return openRecordStore(adapter, {
    schemaVersion: FINANCE_SCHEMA_VERSION,
    migrations: [],
    now: opts.now,
  });
}
