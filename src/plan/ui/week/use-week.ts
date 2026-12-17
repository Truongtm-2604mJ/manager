import { addDays, type Ymd } from '../../../core/util/date';
import type { Cycle } from '../../model/types';
import { REVIEW_WEEK, runningCycles, weekOf } from '../../service/cycle';
import { usePlan } from '../plan-context';
import { useToday } from '../use-today';

export interface WeekRef {
  /** Các chu kỳ có mặt trong khoảng ngày của tuần này (chu kỳ chọn đứng đầu). */
  cycles: Cycle[];
  /** Chu kỳ chọn; rỗng khi không có chu kỳ nào chạy. */
  cycleId: string;
  week: number;
  /** Ngày đầu tuần của chu kỳ chọn. */
  start: Ymd | null;
  /** Đường dẫn trỏ tới chu kỳ không tồn tại. */
  missing: boolean;
}

/** Các tuần của chu kỳ `c` chạm vào bảy ngày bắt đầu từ `from`. */
export function weeksIn(c: Cycle, from: Ymd): number[] {
  const out = new Set<number>();
  for (let i = 0; i < 7; i++) {
    const w = weekOf(c, addDays(from, i));
    if (w !== null) out.add(w);
  }
  return [...out];
}

/** Tuần của chu kỳ `c` hiện trong bảy ngày từ `from` (ngày đầu tiên chu kỳ có mặt). */
export const labelWeek = (c: Cycle, from: Ymd): number =>
  weekOf(c, from < c.start ? c.start : from) ?? 1;

const ROUTE = /^\/plan\/week\/([\w-]+)\/(\d+)(\/review)?$/;

/** `#/plan/week` → chu kỳ đang chạy đầu tiên và tuần hiện tại; `#/plan/week/<id>/<n>` → đúng chu kỳ và tuần đó. */
export function useWeekRef(path: string): WeekRef {
  const { ctx } = usePlan();
  const today = useToday(ctx.now);
  const m = ROUTE.exec(path);
  const running = runningCycles(ctx, today);
  let selected: Cycle | undefined;
  let week: number;
  if (m) {
    selected = ctx.store.get<Cycle>('cycles', m[1]);
    week = Number(m[2]);
    if (!selected || week < 1 || week > REVIEW_WEEK)
      return { cycles: running, cycleId: m[1], week, start: null, missing: true };
  } else {
    selected = running[0];
    if (!selected) return { cycles: [], cycleId: '', week: 0, start: null, missing: false };
    week = weekOf(selected, today) ?? 1;
  }
  const start = addDays(selected.start, 7 * (week - 1));
  const others = ctx.store
    .all<Cycle>('cycles')
    .filter((c) => c.id !== selected.id && weeksIn(c, start).length > 0);
  return { cycles: [selected, ...others], cycleId: selected.id, week, start, missing: false };
}
