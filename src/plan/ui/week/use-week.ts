import { addDays, type Ymd } from '../../../core/util/date';
import type { Cycle } from '../../model/types';
import { runningCycles, weekOf } from '../../service/cycle';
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
    if (!selected) return { cycles: running, cycleId: m[1], week, start: null, missing: true };
  } else {
    selected = running[0];
    if (!selected) return { cycles: [], cycleId: '', week: 0, start: null, missing: false };
    week = weekOf(selected, today) ?? 1;
  }
  const start = addDays(selected.start, 7 * (week - 1));
  const others = ctx.store
    .all<Cycle>('cycles')
    .filter((c) => c.id !== selected.id && weekOf(c, start) !== null);
  return { cycles: [selected, ...others], cycleId: selected.id, week, start, missing: false };
}
