import type { Ymd } from '../../core/util/date';
import type { Cycle } from '../model/types';
import type { PlanCtx } from '../service/context';
import { REVIEW_WEEK, runningCycles, weekOf } from '../service/cycle';
import { isReadOnly } from './cycle/cycle-util';

/** Luật hiện nút ＋ tạo việc, gom một chỗ. Chu kỳ đang chạy hoặc sắp tới (lên kế hoạch trước) thì thêm được; đã đóng thì không. */
export const canAddInCycle = (cycle: Cycle): boolean => !isReadOnly(cycle);

/** Việc tuần: chu kỳ thêm được và không phải tuần 13 (tổng kết). */
export const canAddWeekTask = (cycle: Cycle | undefined, week: number): boolean =>
  cycle !== undefined && canAddInCycle(cycle) && week !== REVIEW_WEEK;

/** Việc ngày: ngày thuộc tuần 1–12 của một chu kỳ chưa đóng (tuần 13 và ngoài chu kỳ thì không). */
export function canAddDayTask(ctx: PlanCtx, date: Ymd): boolean {
  return runningCycles(ctx, date).some((c) => {
    const w = weekOf(c, date);
    return canAddInCycle(c) && w !== null && w < REVIEW_WEEK;
  });
}
