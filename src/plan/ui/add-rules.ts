import type { Ymd } from '../../core/util/date';
import type { PlanCtx } from '../service/context';
import { REVIEW_WEEK, runningCycles, weekOf } from '../service/cycle';
import { isReadOnly } from './cycle/cycle-util';

/** Có thể thêm việc ngày vào `date` khi ngày thuộc tuần 1–12 của một chu kỳ chưa đóng (tuần 13 và ngoài chu kỳ thì không). */
export function canAddDayTask(ctx: PlanCtx, date: Ymd): boolean {
  return runningCycles(ctx, date).some((c) => {
    const w = weekOf(c, date);
    return !isReadOnly(c) && w !== null && w < REVIEW_WEEK;
  });
}
