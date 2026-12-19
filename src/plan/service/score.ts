// Điểm thực hiện theo nhóm (FR-STAT-01/02). Điểm = số việc ngày xong (100%) ÷ số việc ngày đã lên
// kế hoạch, tính theo phần trăm 0–100 để so thẳng với ngưỡng. Không có việc nào thì `null`.
import { AppError } from '../../core/errors';
import type { Ymd } from '../../core/util/date';
import type { Cycle, DayTask, Group } from '../model/types';
import type { PlanCtx } from './context';
import { settings } from './context';
import { PLAN_WEEKS, REVIEW_WEEK, weekOf } from './cycle';
import { planIndex } from './index';

export type Score = { planned: number; done: number; value: number | null };
export type WeekScore = Score & { threshold: number; passed: boolean | null };
export type CycleScore = { average: number | null; weeksPassed: number };

export const GROUPS: Group[] = ['work', 'self'];

/** Việc ngày xong = 100%; điểm và dấu ✓ ở danh sách tuần dùng chung quy tắc này. */
export const isDayDone = (task: Pick<DayTask, 'percent'>): boolean => task.percent === 100;

const score = (planned: number, done: number): Score => ({
  planned,
  done,
  value: planned === 0 ? null : (done / planned) * 100,
});

function tally(rows: { group: Group; task: DayTask }[]): Record<Group, Score> {
  const out = { work: [0, 0], self: [0, 0] };
  for (const { group, task } of rows) {
    out[group][0] += 1;
    if (isDayDone(task)) out[group][1] += 1;
  }
  return {
    work: score(...(out.work as [number, number])),
    self: score(...(out.self as [number, number])),
  };
}

/** Việc ngày còn sống kèm nhóm và chu kỳ (suy từ chuỗi cha); thiếu nhóm thì bỏ. */
function rowsOf(ctx: PlanCtx): { group: Group; cycleId: string | null; task: DayTask }[] {
  const idx = planIndex(ctx.store);
  const out: { group: Group; cycleId: string | null; task: DayTask }[] = [];
  for (const task of ctx.store.all<DayTask>('dayTasks')) {
    const group = idx.groupOf('dayTasks', task);
    if (group) out.push({ group, cycleId: idx.cycleIdOf('dayTasks', task), task });
  }
  return out;
}

function getCycle(ctx: PlanCtx, id: string): Cycle {
  const c = ctx.store.get<Cycle>('cycles', id);
  if (!c) throw new AppError('record.not_found', `cycles/${id}`);
  return c;
}

/** Không có `cycleId` thì gộp mọi việc của ngày có tìm được nhóm. */
export function dayScore(ctx: PlanCtx, date: Ymd, cycleId?: string): Record<Group, Score> {
  return tally(
    rowsOf(ctx).filter((r) => r.task.date === date && (!cycleId || r.cycleId === cycleId)),
  );
}

const threshold = (ctx: PlanCtx, c: Cycle, g: Group): number =>
  (g === 'work' ? c.thresholdWork : c.thresholdSelf) ?? settings(ctx).thresholds[g];

function weekScores(ctx: PlanCtx, c: Cycle): Record<Group, WeekScore>[] {
  const rows = rowsOf(ctx).filter((r) => r.cycleId === c.id);
  return Array.from({ length: REVIEW_WEEK }, (_, i) => {
    const s = tally(rows.filter((r) => weekOf(c, r.task.date) === i + 1));
    const one = (g: Group): WeekScore => {
      const t = threshold(ctx, c, g);
      const v = s[g].value;
      return { ...s[g], threshold: t, passed: v === null ? null : v >= t };
    };
    return { work: one('work'), self: one('self') };
  });
}

export function weekScore(ctx: PlanCtx, cycleId: string, week: number): Record<Group, WeekScore> {
  const s = weekScores(ctx, getCycle(ctx, cycleId))[week - 1];
  if (!s) throw new AppError('plan.review.bad_week', String(week));
  return s;
}

export function weekTable(
  ctx: PlanCtx,
  cycleId: string,
): { week: number; work: WeekScore; self: WeekScore }[] {
  return weekScores(ctx, getCycle(ctx, cycleId))
    .slice(0, PLAN_WEEKS)
    .map((s, i) => ({ week: i + 1, ...s }));
}

export function cycleScore(ctx: PlanCtx, cycleId: string): Record<Group, CycleScore> {
  // Tuần 13 (tổng kết) không vào điểm chu kỳ.
  const weeks = weekScores(ctx, getCycle(ctx, cycleId)).slice(0, PLAN_WEEKS);
  const one = (g: Group): CycleScore => {
    const vals = weeks.map((w) => w[g].value).filter((v): v is number => v !== null);
    return {
      average: vals.length === 0 ? null : vals.reduce((a, b) => a + b, 0) / vals.length,
      weeksPassed: weeks.filter((w) => w[g].passed === true).length,
    };
  };
  return { work: one('work'), self: one('self') };
}
