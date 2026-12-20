// Phần thời gian đã trôi qua (0–100) của mục tiêu trung hạn và chu kỳ 12 tuần. Chỉ để hiển thị, không lưu.
import { addDays, diffDays, todayYmd, type Ymd } from '../../core/util/date';
import type { Cycle, LongGoal, Milestone } from '../model/types';
import { PLAN_WEEKS } from '../model/weeks';
import type { PlanCtx } from './context';

/** Số ngày đã qua ÷ tổng số ngày, kẹp 0–100; khoảng không hợp lệ thì `null`. `end` là ngày vừa hết hạn. */
export function timeSpent(start: Ymd, end: Ymd, today: Ymd): number | null {
  const total = diffDays(start, end);
  if (!(total > 0)) return null;
  return Math.min(100, Math.max(0, (diffDays(start, today) / total) * 100));
}

/** Cộng năm theo lịch; 29/2 của năm không nhuận thành 28/2. */
export function addYears(d: Ymd, years: number): Ymd {
  const [y, m, day] = d.split('-');
  const year = Number(y) + years;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const dd = m === '02' && day === '29' && !leap ? '28' : day;
  return `${String(year).padStart(4, '0')}-${m}-${dd}`;
}

/** Ngày bắt đầu của mục tiêu: ngày đã ghi, không có thì ngày tạo bản ghi. */
export const startOf = (g: Pick<LongGoal, 'startOn' | 'createdAt'>): Ymd =>
  g.startOn || todayYmd(new Date(g.createdAt));

/** Ngày kết thúc: ngày đã ghi, không có thì bắt đầu cộng số năm; "cả đời" (hay mất mốc) thì `null`. */
export function endOf(ctx: PlanCtx, g: LongGoal): Ymd | null {
  if (g.due) return g.due;
  const years = ctx.store.get<Milestone>('milestones', g.milestoneId)?.years;
  return years ? addYears(startOf(g), years) : null;
}

export function longGoalTime(ctx: PlanCtx, g: LongGoal, today: Ymd): number | null {
  const end = endOf(ctx, g);
  return end ? timeSpent(startOf(g), end, today) : null;
}

/** 12 tuần làm việc (84 ngày); tuần 13 là tổng kết nên không tính. */
export const cycleTime = (c: Pick<Cycle, 'start'>, today: Ymd): number =>
  timeSpent(c.start, addDays(c.start, PLAN_WEEKS * 7), today) ?? 0;
