// Chu kỳ 13 tuần: 12 tuần thực hiện + tuần 13 tổng kết (FR-CYC-01..06). Trạng thái không lưu: tính từ ngày bắt đầu và `closedAt`.
import { AppError } from '../../core/errors';
import {
  addDays,
  diffDays,
  isYmd,
  nowIso,
  startOfWeek,
  weekday,
  type FirstDay,
  type Ymd,
} from '../../core/util/date';
import { newId } from '../../core/util/id';
import type { Cycle, DayTask, Weekday } from '../model/types';
import { CYCLE_DAYS, PLAN_WEEKS, REVIEW_WEEK } from '../model/weeks';
import { collect, trashCascade } from './cascade';
import type { PlanCtx } from './context';
import { existing, today } from './context';

export type CycleStatus = 'upcoming' | 'running' | 'review' | 'closed';

/** 12 tuần thực hiện, rồi tuần 13 là tuần tổng kết. */
export { CYCLE_DAYS, PLAN_WEEKS, REVIEW_WEEK };

/** Ngày cuối tuần 12 (hết phần thực hiện). */
export const workEnd = (c: Pick<Cycle, 'start'>): Ymd => addDays(c.start, PLAN_WEEKS * 7 - 1);

/** Ngày cuối tuần 13 (hết cả chu kỳ). */
export const cycleEnd = (c: Pick<Cycle, 'start'>): Ymd => addDays(c.start, CYCLE_DAYS - 1);

export function cycleStatus(
  c: Pick<Cycle, 'start' | 'closedAt'>,
  today: Ymd,
  hasReview: boolean,
): CycleStatus {
  void hasReview; // trạng thái 'review' chỉ phụ thuộc ngày; tổng kết xong thì người dùng đóng chu kỳ
  if (c.closedAt) return 'closed';
  if (today < c.start) return 'upcoming';
  if (today <= workEnd(c)) return 'running';
  return 'review';
}

/** Tuần 1–13 của ngày trong chu kỳ; ngoài chu kỳ → null. Tuần bắt đầu đúng thứ của `start`. */
export function weekOf(c: Pick<Cycle, 'start'>, date: Ymd): number | null {
  const d = diffDays(c.start, date);
  return d < 0 || d >= CYCLE_DAYS ? null : Math.floor(d / 7) + 1;
}

export function dateOfWeek(c: Pick<Cycle, 'start'>, week: number, wd: Weekday): Ymd {
  const offset = (wd - weekday(c.start) + 7) % 7;
  return addDays(c.start, 7 * (week - 1) + offset);
}

const live = (ctx: PlanCtx): Cycle[] => ctx.store.all<Cycle>('cycles');

export function suggestStart(ctx: PlanCtx): Ymd {
  const cs = live(ctx);
  if (cs.length === 0) return today(ctx);
  const last = cs.map(cycleEnd).sort().at(-1) as Ymd;
  return addDays(last, 1);
}

/** `aligned` = true khi ngày đã bị dời về đầu tuần. */
export function alignStart(date: Ymd, firstDay: FirstDay): { date: Ymd; aligned: boolean } {
  const d = startOfWeek(date, firstDay);
  return { date: d, aligned: d !== date };
}

function checkName(ctx: PlanCtx, name: string, selfId?: string): string {
  const n = name.trim();
  if (!n) throw new AppError('plan.cycle.name_required');
  if (live(ctx).some((c) => c.id !== selfId && c.name === n)) {
    throw new AppError('plan.cycle.name_taken', n);
  }
  return n;
}

function checkStart(start: string): void {
  if (!isYmd(start)) throw new AppError('plan.cycle.bad_start', start);
}

export interface CycleInput {
  name: string;
  start: Ymd;
  vision?: string;
  thresholdWork?: number | null;
  thresholdSelf?: number | null;
}

export async function createCycle(ctx: PlanCtx, input: CycleInput): Promise<Cycle> {
  const name = checkName(ctx, input.name);
  checkStart(input.start);
  return ctx.store.put<Cycle>('cycles', {
    id: newId('cy'),
    name,
    start: input.start,
    vision: input.vision ?? '',
    thresholdWork: input.thresholdWork ?? null,
    thresholdSelf: input.thresholdSelf ?? null,
  });
}

/** Việc ngày của chu kỳ qua cây dây chuyền; `withTrashed` gồm cả việc trong thùng rác. */
function dayTasksOf(ctx: PlanCtx, cycleId: string, withTrashed: boolean): DayTask[] {
  return collect(ctx.store, 'cycles', cycleId, (r) => withTrashed || !r.deletedAt)
    .filter((n) => n.table === 'dayTasks')
    .map((n) => n.rec as DayTask);
}

/** Chỉ đếm việc còn sống; việc trong thùng rác vẫn được dời nhưng không hiện cho người dùng. */
export function previewStartChange(ctx: PlanCtx, id: string, newStart: Ymd): { dayTasks: number } {
  void newStart; // dời đều theo độ lệch nên số việc không phụ thuộc ngày mới
  return { dayTasks: dayTasksOf(ctx, id, false).length };
}

export async function updateCycle(
  ctx: PlanCtx,
  id: string,
  patch: Partial<CycleInput>,
): Promise<Cycle> {
  const cur = existing<Cycle>(ctx, 'cycles', id) as Cycle;
  const next: Cycle = { ...cur, ...patch };
  if (patch.name !== undefined) next.name = checkName(ctx, patch.name, id);
  let offset = 0;
  if (patch.start !== undefined) {
    checkStart(patch.start);
    offset = diffDays(cur.start, patch.start);
  }
  const moved = offset === 0 ? [] : dayTasksOf(ctx, id, true);
  let out = next;
  await ctx.store.batch((tx) => {
    out = tx.put<Cycle>('cycles', next);
    for (const d of moved) tx.put<DayTask>('dayTasks', { ...d, date: addDays(d.date, offset) });
  });
  return out;
}

export async function closeCycle(ctx: PlanCtx, id: string): Promise<void> {
  const cur = ctx.store.get<Cycle>('cycles', id);
  if (!cur) throw new AppError('record.not_found', `cycles/${id}`);
  await ctx.store.put<Cycle>('cycles', { ...cur, closedAt: nowIso(ctx.now()) });
}

export async function reopenCycle(ctx: PlanCtx, id: string): Promise<void> {
  const cur = ctx.store.get<Cycle>('cycles', id);
  if (!cur) throw new AppError('record.not_found', `cycles/${id}`);
  const rest: Cycle = { ...cur };
  delete rest.closedAt;
  await ctx.store.put<Cycle>('cycles', rest);
}

/** Mọi chu kỳ có ngày nằm trong khoảng, kể cả đã đóng (FR-CYC-05). */
export function runningCycles(ctx: PlanCtx, date: Ymd): Cycle[] {
  return live(ctx).filter((c) => date >= c.start && date <= cycleEnd(c));
}

/** Chu kỳ đang chạy; không có thì chu kỳ sắp tới gần nhất chưa đóng. */
export function currentOrNextCycle(ctx: PlanCtx, date: Ymd): Cycle | undefined {
  return (
    runningCycles(ctx, date)[0] ??
    ctx.store
      .all<Cycle>('cycles')
      .filter((c) => !c.closedAt && c.start > date)
      .sort((a, b) => a.start.localeCompare(b.start))[0]
  );
}

export function deleteCycle(ctx: PlanCtx, id: string): Promise<Record<string, number>> {
  return trashCascade(ctx, 'cycles', id);
}
