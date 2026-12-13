// Nhật ký, mỗi ngày một mục (FR-DIARY-01..03).
import { AppError } from '../../core/errors';
import { isYmd, type Ymd } from '../../core/util/date';
import type { DiaryEntry } from '../model/types';
import type { PlanCtx } from './context';
import { existingByKey } from './context';

export const DIARY_TITLE_MAX = 120;
export const DIARY_BODY_MAX = 10_000;

const STORE = 'diary';

export async function saveDiary(
  ctx: PlanCtx,
  date: Ymd,
  patch: { title?: string; body?: string },
): Promise<DiaryEntry> {
  if (!isYmd(date)) throw new AppError('plan.diary.bad_date', date);
  const cur = existingByKey<DiaryEntry>(ctx, STORE, date);
  const title = (patch.title ?? cur?.title ?? '').normalize('NFC');
  const body = (patch.body ?? cur?.body ?? '').normalize('NFC');
  if (title.length > DIARY_TITLE_MAX) {
    throw new AppError('plan.diary.too_long', 'title', { field: 'title', max: DIARY_TITLE_MAX });
  }
  if (body.length > DIARY_BODY_MAX) {
    throw new AppError('plan.diary.too_long', 'body', { field: 'body', max: DIARY_BODY_MAX });
  }
  return ctx.store.put<DiaryEntry>(STORE, { id: date, date, title, body });
}

const fold = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();

const newestFirst = (a: DiaryEntry, b: DiaryEntry): number => (a.date < b.date ? 1 : -1);

export function searchDiary(ctx: PlanCtx, query: string): DiaryEntry[] {
  const q = fold(query.trim());
  if (!q) return [];
  return ctx.store
    .all<DiaryEntry>(STORE)
    .filter((e) => fold(`${e.title}\n${e.body}`).includes(q))
    .sort(newestFirst);
}

export function diaryByMonth(ctx: PlanCtx, month: string): DiaryEntry[] {
  return ctx.store
    .all<DiaryEntry>(STORE)
    .filter((e) => e.date.startsWith(`${month}-`))
    .sort(newestFirst);
}

export function deleteDiary(ctx: PlanCtx, date: Ymd): Promise<void> {
  return ctx.store.trash(STORE, date);
}

export function restoreDiary(ctx: PlanCtx, date: Ymd): Promise<void> {
  return ctx.store.restore(STORE, date);
}
