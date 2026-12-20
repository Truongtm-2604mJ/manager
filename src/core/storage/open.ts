import { AppError } from '../errors';
import { migrate, type Migration } from '../migrate/migrate';
import { createRecordStore, type RecordStore } from './record-store';
import type { Snapshot, StorageAdapter } from './types';

/**
 * Opens the record store, upgrading old data first (one `replace` transaction). Data newer than
 * the app is refused without writing anything. `beforeUpgrade` gets the old snapshot and is awaited
 * before `replace`; if it throws, nothing is replaced.
 */
export async function openRecordStore(
  adapter: StorageAdapter,
  opts: {
    schemaVersion: number;
    migrations: Migration[];
    now?: () => Date;
    beforeUpgrade?: (old: Snapshot) => Promise<void>;
  },
): Promise<RecordStore> {
  const snap = await adapter.load();
  if (snap.schemaVersion > opts.schemaVersion) {
    throw new AppError('storage.too_new', `${snap.schemaVersion} > ${opts.schemaVersion}`);
  }
  if (snap.schemaVersion < opts.schemaVersion) {
    const next = migrate(snap, opts.migrations, opts.schemaVersion);
    await opts.beforeUpgrade?.(snap);
    await adapter.replace(next);
  }
  return createRecordStore(adapter, { now: opts.now });
}
