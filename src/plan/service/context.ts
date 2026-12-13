import { AppError } from '../../core/errors';
import type { RecordStore } from '../../core/storage/record-store';
import type { BaseRecord } from '../../core/storage/types';
import { todayYmd, type Ymd } from '../../core/util/date';
import type { Settings } from '../model/settings';
import { getSettings } from '../store';

export interface PlanCtx {
  store: RecordStore;
  now: () => Date;
}

export const today = (ctx: PlanCtx): Ymd => todayYmd(ctx.now());
export const settings = (ctx: PlanCtx): Settings => getSettings(ctx.store);

/**
 * Bản ghi hiện có khi lưu theo `id`. Không có `id` → `undefined` (tạo mới). `id` không tồn tại →
 * `record.not_found`; đang trong thùng rác → `record.trashed` (giao diện đề nghị khôi phục).
 */
export function existing<T extends BaseRecord>(
  ctx: PlanCtx,
  table: string,
  id: string | undefined,
): T | undefined {
  if (!id) return undefined;
  const rec = ctx.store.get<T>(table, id, { includeTrashed: true });
  if (!rec) throw new AppError('record.not_found', `${table}/${id}`);
  return live(rec, table, id);
}

/** Như `existing` cho bảng khóa theo ngày / chu kỳ: chưa có thì `undefined`, trong thùng rác thì ném. */
export function existingByKey<T extends BaseRecord>(
  ctx: PlanCtx,
  table: string,
  key: string,
): T | undefined {
  const rec = ctx.store.get<T>(table, key, { includeTrashed: true });
  return rec ? live(rec, table, key) : undefined;
}

function live<T extends BaseRecord>(rec: T, table: string, id: string): T {
  if (rec.deletedAt) throw new AppError('record.trashed', `${table}/${id}`, { table, id });
  return rec;
}
