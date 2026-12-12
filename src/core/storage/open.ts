import { AppError } from '../errors';
import { migrate, type Migration } from '../migrate/migrate';
import { createRecordStore, type RecordStore } from './record-store';
import type { StorageAdapter } from './types';

/**
 * Opens the record store, upgrading old data first (one `replace` transaction). Data newer than
 * the app is refused without writing anything.
 */
export async function openRecordStore(
  adapter: StorageAdapter,
  opts: { schemaVersion: number; migrations: Migration[]; now?: () => Date },
): Promise<RecordStore> {
  const snap = await adapter.load();
  if (snap.schemaVersion > opts.schemaVersion) {
    throw new AppError('storage.too_new', `${snap.schemaVersion} > ${opts.schemaVersion}`);
  }
  if (snap.schemaVersion < opts.schemaVersion) {
    await adapter.replace(migrate(snap, opts.migrations, opts.schemaVersion));
  }
  return createRecordStore(adapter, { now: opts.now });
}
