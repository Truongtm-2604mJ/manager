import { AppError } from '../core/errors';
import type { SyncConfig } from '../core/sync/engine';
import { openRecordStore } from '../core/storage/open';
import type { RecordStore } from '../core/storage/record-store';
import type { Snapshot, StorageAdapter } from '../core/storage/types';
import { isHm, toMinutes } from '../core/util/time';
import { toV2 } from './migrate/v2';
import { COLORS, DEFAULT_SETTINGS, type Settings } from './model/settings';
import { PLAN_STORES } from './sheet/tables';

/**
 * `visions` không còn là bảng Sheet nhưng vẫn là kho trong máy: dữ liệu kiểu 1 nằm ở đó khi chuyển, và
 * danh sách kho của IndexedDB không đổi giữa hai phiên bản.
 */
export const PLAN_DB_STORES: string[] = [...PLAN_STORES, 'visions', 'settings'];
/** 2: Cuộc sống 7 mặt (`migrate/v2.ts`). */
export const PLAN_SCHEMA_VERSION = 2;
/** Khóa trong kv: bản sao dữ liệu kiểu cũ, `{ at, text }` (text là file sao lưu), ghi trước khi chuyển. */
export const UPGRADE_COPY_KEY = 'plan.beforeUpgrade';

export const PLAN_BACKUP: SyncConfig['backup'] = {
  format: 'manager-plan',
  app: 'plan',
  schemaVersion: PLAN_SCHEMA_VERSION,
  migrations: [toV2],
  stores: PLAN_DB_STORES,
};

export function openPlanStore(
  adapter: StorageAdapter,
  opts: { now?: () => Date; beforeUpgrade?: (old: Snapshot) => Promise<void> } = {},
): Promise<RecordStore> {
  return openRecordStore(adapter, {
    schemaVersion: PLAN_SCHEMA_VERSION,
    migrations: [toV2],
    now: opts.now,
    beforeUpgrade: opts.beforeUpgrade,
  });
}

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends (infer U)[] ? U[] : T[K] extends object ? DeepPartial<T[K]> : T[K];
};

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function merge(base: unknown, over: unknown): unknown {
  if (isObj(base) && isObj(over)) {
    const out: Record<string, unknown> = { ...base };
    for (const k of Object.keys(over)) {
      if (over[k] === undefined) continue;
      out[k] = k in base ? merge(base[k], over[k]) : over[k];
    }
    return out;
  }
  return over === undefined ? base : structuredClone(over);
}

const SETTINGS_ID = 'settings';
const META = new Set(['id', 'createdAt', 'updatedAt', 'deletedAt']);

export function getSettings(store: RecordStore): Settings {
  const rec = store.get<
    Record<string, unknown> & { id: string; createdAt: string; updatedAt: string }
  >('settings', SETTINGS_ID);
  const stored: Record<string, unknown> = {};
  if (rec) for (const k of Object.keys(rec)) if (!META.has(k)) stored[k] = rec[k];
  return merge(structuredClone(DEFAULT_SETTINGS), stored) as Settings;
}

const bad = (what: string): never => {
  throw new AppError('plan.settings.invalid', what);
};

function validate(s: Settings): void {
  for (const g of ['work', 'self'] as const) {
    const t = s.thresholds[g];
    if (typeof t !== 'number' || !(t >= 0 && t <= 100)) bad(`thresholds.${g}`);
  }
  if (!isHm(s.freeFrom)) bad('freeFrom');
  if (![15, 30, 60].includes(s.slotMinutes)) bad('slotMinutes');
  for (const w of s.workHours) {
    if (!isHm(w.start) || !isHm(w.end) || toMinutes(w.start) >= toMinutes(w.end)) {
      bad('workHours');
    }
  }
  if (!COLORS.includes(s.color)) bad('color');
  if (![0, 5, 10, 15, 30, 60, 120].includes(s.reminders.leadMinutes)) bad('leadMinutes');
}

/** Lần lưu đang chờ của từng kho: lưu lần lượt để hai thay đổi liền nhau không ghi đè nhau. */
const saving = new WeakMap<RecordStore, Promise<unknown>>();

export function saveSettings(store: RecordStore, patch: DeepPartial<Settings>): Promise<Settings> {
  const run = async (): Promise<Settings> => {
    const next = merge(getSettings(store), patch) as Settings;
    validate(next);
    await store.put('settings', { id: SETTINGS_ID, ...next });
    return getSettings(store);
  };
  const before = saving.get(store);
  const result = before ? before.then(run, run) : run();
  saving.set(store, result);
  const done = (): void => {
    if (saving.get(store) === result) saving.delete(store);
  };
  result.then(done, done);
  return result;
}
