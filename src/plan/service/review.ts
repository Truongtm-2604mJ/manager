// Tổng kết ngày / tuần / chu kỳ (FR-REV-02..04). Bỏ trống trường = giữ nguyên.
import { AppError } from '../../core/errors';
import { nowIso, type Ymd } from '../../core/util/date';
import type { Hm } from '../../core/util/time';
import type {
  Cycle,
  CycleReview,
  DayReview,
  DayTask,
  Goal,
  Group,
  WeekReview,
} from '../model/types';
import type { PlanCtx } from './context';
import { existingByKey, settings } from './context';
import { PLAN_WEEKS, suggestStart, workEnd } from './cycle';
import { goalProgress } from './goal';
import { cycleScore, dayScore, type CycleScore, type Score } from './score';

type Rec<T> = Partial<Omit<T, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>>;

function getCycle(ctx: PlanCtx, id: string): Cycle {
  const c = ctx.store.get<Cycle>('cycles', id);
  if (!c) throw new AppError('record.not_found', `cycles/${id}`);
  return c;
}

/** Tuần 13 không có tổng kết tuần: tổng kết chu kỳ thay cho nó. */
function checkWeek(week: number): void {
  if (!Number.isInteger(week) || week < 1 || week > PLAN_WEEKS) {
    throw new AppError('plan.review.bad_week', String(week));
  }
}

export type DayReviewPatch = Partial<
  Pick<DayReview, 'gratitude' | 'oneSentence' | 'notes' | 'freeFrom'>
>;

export async function saveDayReview(
  ctx: PlanCtx,
  date: Ymd,
  patch: DayReviewPatch,
): Promise<DayReview> {
  const cur = existingByKey<DayReview>(ctx, 'dayReviews', date);
  const next: Omit<DayReview, 'createdAt' | 'updatedAt'> = {
    id: date,
    date,
    gratitude: patch.gratitude ?? cur?.gratitude ?? '',
    oneSentence: patch.oneSentence ?? cur?.oneSentence ?? '',
    notes: patch.notes ?? cur?.notes ?? '',
    freeFrom: (patch.freeFrom ?? cur?.freeFrom ?? settings(ctx).freeFrom) as Hm,
  };
  if (cur?.doneAt) next.doneAt = cur.doneAt;
  return ctx.store.put<DayReview>('dayReviews', next);
}

export async function completeDayReview(ctx: PlanCtx, date: Ymd): Promise<DayReview> {
  const cur = await saveDayReview(ctx, date, {});
  return ctx.store.put<DayReview>('dayReviews', { ...cur, doneAt: nowIso(ctx.now()) });
}

export function dayReviewView(
  ctx: PlanCtx,
  date: Ymd,
): { unrated: DayTask[]; score: Record<Group, Score>; review: DayReview | null } {
  const unrated = ctx.store
    .all<DayTask>('dayTasks')
    .filter((d) => d.date === date && (d.percent ?? null) === null)
    .sort((a, b) => a.start.localeCompare(b.start) || (a.id < b.id ? -1 : 1));
  return {
    unrated,
    score: dayScore(ctx, date),
    review: ctx.store.get<DayReview>('dayReviews', date) ?? null,
  };
}

export type WeekReviewPatch = Partial<Pick<WeekReview, 'good' | 'obstacles' | 'adjust' | 'commit'>>;

export async function saveWeekReview(
  ctx: PlanCtx,
  cycleId: string,
  week: number,
  patch: WeekReviewPatch,
): Promise<WeekReview> {
  getCycle(ctx, cycleId);
  checkWeek(week);
  const id = `${cycleId}:${week}`;
  const cur = existingByKey<WeekReview>(ctx, 'weekReviews', id);
  const next: Omit<WeekReview, 'createdAt' | 'updatedAt'> = {
    id,
    cycleId,
    week,
    good: patch.good ?? cur?.good ?? '',
    obstacles: patch.obstacles ?? cur?.obstacles ?? '',
    adjust: patch.adjust ?? cur?.adjust ?? '',
    commit: patch.commit ?? cur?.commit ?? '',
  };
  if (cur?.doneAt) next.doneAt = cur.doneAt;
  return ctx.store.put<WeekReview>('weekReviews', next);
}

export async function completeWeekReview(
  ctx: PlanCtx,
  cycleId: string,
  week: number,
): Promise<{ next: { cycleId: string; week: number } | null; cycleReview?: string }> {
  const cur = await saveWeekReview(ctx, cycleId, week, {});
  if (!cur.doneAt)
    await ctx.store.put<WeekReview>('weekReviews', { ...cur, doneAt: nowIso(ctx.now()) });
  if (week < PLAN_WEEKS) return { next: { cycleId, week: week + 1 } };
  return { next: null, cycleReview: cycleId };
}

/** Mời tổng kết chu kỳ từ ngày cuối của tuần 12, trừ khi đã đóng hoặc đã tổng kết xong (FR-REV-04). */
export function cycleReviewAvailable(ctx: PlanCtx, cycleId: string, today: Ymd): boolean {
  const c = getCycle(ctx, cycleId);
  if (c.closedAt || ctx.store.get<CycleReview>('cycleReviews', cycleId)?.doneAt) return false;
  return today >= workEnd(c);
}

export function cycleReviewView(
  ctx: PlanCtx,
  cycleId: string,
): {
  score: Record<Group, CycleScore>;
  weeksPassed: Record<Group, number>;
  goals: { goal: Goal; progress: number | null }[];
  review: CycleReview | null;
} {
  getCycle(ctx, cycleId);
  const score = cycleScore(ctx, cycleId);
  return {
    score,
    weeksPassed: { work: score.work.weeksPassed, self: score.self.weeksPassed },
    goals: ctx.store
      .all<Goal>('goals')
      .filter((g) => g.cycleId === cycleId)
      .sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1))
      .map((goal) => ({ goal, progress: goalProgress(goal) })),
    review: ctx.store.get<CycleReview>('cycleReviews', cycleId) ?? null,
  };
}

export type CycleReviewPatch = Rec<Pick<CycleReview, 'lessons' | 'carryOver'>>;

export async function saveCycleReview(
  ctx: PlanCtx,
  cycleId: string,
  patch: CycleReviewPatch,
): Promise<CycleReview> {
  getCycle(ctx, cycleId);
  const cur = existingByKey<CycleReview>(ctx, 'cycleReviews', cycleId);
  const next: Omit<CycleReview, 'createdAt' | 'updatedAt'> = {
    id: cycleId,
    cycleId,
    lessons: patch.lessons ?? cur?.lessons ?? '',
    carryOver: patch.carryOver ?? cur?.carryOver ?? '',
  };
  if (cur?.doneAt) next.doneAt = cur.doneAt;
  return ctx.store.put<CycleReview>('cycleReviews', next);
}

/** Lưu `doneAt` và đóng chu kỳ trong một lô (FR-REV-04). */
export async function completeCycleReview(
  ctx: PlanCtx,
  cycleId: string,
): Promise<{ suggestStart: Ymd }> {
  const cycle = getCycle(ctx, cycleId);
  const cur = existingByKey<CycleReview>(ctx, 'cycleReviews', cycleId);
  if (cur?.doneAt) return { suggestStart: suggestStart(ctx) }; // đã hoàn tất: không đổi dấu thời gian
  const at = nowIso(ctx.now());
  await ctx.store.batch((tx) => {
    tx.put<CycleReview>('cycleReviews', {
      id: cycleId,
      cycleId,
      lessons: cur?.lessons ?? '',
      carryOver: cur?.carryOver ?? '',
      doneAt: at,
    });
    tx.put<Cycle>('cycles', { ...cycle, closedAt: at });
  });
  return { suggestStart: suggestStart(ctx) };
}
