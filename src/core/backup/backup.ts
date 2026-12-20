import { AppError } from '../errors';
import { migrate, type Migration } from '../migrate/migrate';
import type { RecordStore } from '../storage/record-store';
import type { BaseRecord, Snapshot } from '../storage/types';
import { nowIso, todayYmd } from '../util/date';

export type BackupFile = {
  format: string;
  schemaVersion: number;
  exportedAt: string;
  app: string;
  data: Record<string, BaseRecord[]>;
};

/** Serialises a snapshot (any schema version), trashed records included. */
export function backupText(
  snap: Snapshot,
  opts: { format: string; app: string; now?: () => Date },
): string {
  const file: BackupFile = {
    format: opts.format,
    schemaVersion: snap.schemaVersion,
    exportedAt: nowIso(opts.now ? opts.now() : new Date()),
    app: opts.app,
    data: snap.stores,
  };
  return JSON.stringify(file, null, 2);
}

/** Serialises every record, trashed ones included. */
export function exportBackup(
  store: RecordStore,
  opts: { format: string; app: string; now?: () => Date },
): string {
  return backupText(store.snapshot(), opts);
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

/** Validates and migrates a backup; never touches any store. Throws AppError on rejection. */
export function parseBackup(
  text: string,
  opts: { format: string; schemaVersion: number; migrations: Migration[]; stores: string[] },
): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new AppError('backup.invalid_json');
  }
  if (
    !isObj(raw) ||
    typeof raw.format !== 'string' ||
    typeof raw.exportedAt !== 'string' ||
    typeof raw.app !== 'string' ||
    typeof raw.schemaVersion !== 'number' ||
    !Number.isInteger(raw.schemaVersion) ||
    raw.schemaVersion < 0 ||
    !isObj(raw.data)
  ) {
    throw new AppError('backup.invalid_shape');
  }
  if (raw.format !== opts.format) throw new AppError('backup.wrong_format');
  if (raw.schemaVersion > opts.schemaVersion) throw new AppError('backup.too_new');

  const data: Record<string, BaseRecord[]> = {};
  for (const name of Object.keys(raw.data)) {
    const list = raw.data[name];
    if (!Array.isArray(list) || !list.every(isObj)) throw new AppError('backup.invalid_shape');
    data[name] = list as unknown as BaseRecord[];
  }
  let migrated: Snapshot;
  try {
    migrated = migrate(
      { schemaVersion: raw.schemaVersion, stores: data },
      opts.migrations,
      opts.schemaVersion,
    );
  } catch (e) {
    if (e instanceof AppError && e.code.startsWith('migrate.')) {
      throw new AppError('backup.migrate_failed', e.message);
    }
    throw e;
  }
  const stores: Record<string, BaseRecord[]> = {};
  for (const name of opts.stores) {
    const list = Object.hasOwn(migrated.stores, name) ? migrated.stores[name] : [];
    for (const r of list) {
      if (!isStr(r.id) || !isStr(r.createdAt) || !isStr(r.updatedAt)) {
        throw new AppError('backup.invalid_record');
      }
    }
    stores[name] = list;
  }
  return { schemaVersion: migrated.schemaVersion, stores };
}

export function backupFileName(prefix: string, now?: Date): string {
  return `${prefix}-${todayYmd(now)}.json`;
}
