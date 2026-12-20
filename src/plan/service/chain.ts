// Chuỗi mục tiêu: mặt › kế hoạch dài hạn › mục tiêu › nhiệm vụ › việc tuần › việc ngày (FR-NAV-01).
import type { Area, DayTask, Goal, LongGoal, Tactic, WeekTask } from '../model/types';
import type { PlanCtx } from './context';

export type ChainTable = 'dayTasks' | 'weekTasks' | 'tactics' | 'goals' | 'longGoals' | 'areas';

export interface ChainNode {
  table: ChainTable;
  id: string;
  name: string;
  /** Dùng cho đường dẫn: chu kỳ + tuần (việc tuần), ngày (việc ngày). */
  cycleId?: string;
  week?: number;
  date?: string;
}

/** Cha cha-mất-tích dừng chuỗi; vòng lặp `parentId` bị cắt. */
export function chainOf(ctx: PlanCtx, table: ChainTable, id: string): ChainNode[] {
  const s = ctx.store;
  const up: ChainNode[] = [];
  /** Mặt đứng đầu chuỗi; không còn mặt (đã xóa) thì bỏ qua. */
  const areaUp = (areaId: string | undefined): void => {
    const a = areaId ? s.get<Area>('areas', areaId) : undefined;
    if (a) up.unshift({ table: 'areas', id: a.id, name: a.name });
  };
  /** Đi lên từ `startId`; trả mặt của kế hoạch trên cùng (gốc chuỗi), hoặc undefined nếu không có kế hoạch. */
  const longGoalUp = (startId: string | undefined, skipSelf = false): string | undefined => {
    const seen = new Set<string>();
    let lg = startId ? s.get<LongGoal>('longGoals', startId) : undefined;
    let top: string | undefined;
    while (lg && !seen.has(lg.id)) {
      seen.add(lg.id);
      if (!skipSelf || seen.size > 1) up.unshift({ table: 'longGoals', id: lg.id, name: lg.name });
      top = lg.areaId;
      lg = lg.parentId ? s.get<LongGoal>('longGoals', lg.parentId) : undefined;
    }
    return top;
  };
  const goalUp = (g: Goal | undefined): void => {
    if (!g) return;
    // Có kế hoạch thì mặt theo kế hoạch trên cùng; chưa gắn thì mặt gắn trực tiếp vào mục tiêu.
    areaUp(longGoalUp(g.longGoalId) ?? g.areaId);
    up.push({ table: 'goals', id: g.id, name: g.name, cycleId: g.cycleId });
  };
  const tacticUp = (t: Tactic | undefined): void => {
    if (!t) return;
    goalUp(s.get<Goal>('goals', t.goalId));
    up.push({ table: 'tactics', id: t.id, name: t.name });
  };
  const weekTaskUp = (w: WeekTask | undefined): void => {
    if (!w) return;
    const t = s.get<Tactic>('tactics', w.tacticId);
    tacticUp(t);
    const goal = t ? s.get<Goal>('goals', t.goalId) : undefined;
    up.push({
      table: 'weekTasks',
      id: w.id,
      name: w.name,
      week: w.week,
      ...(goal ? { cycleId: goal.cycleId } : {}),
    });
  };
  if (table === 'longGoals') {
    areaUp(longGoalUp(id, true));
  } else if (table === 'goals') {
    const g = s.get<Goal>('goals', id);
    if (g) areaUp(longGoalUp(g.longGoalId) ?? g.areaId);
  } else if (table === 'tactics') {
    const t = s.get<Tactic>('tactics', id);
    if (t) goalUp(s.get<Goal>('goals', t.goalId));
  } else if (table === 'weekTasks') {
    const w = s.get<WeekTask>('weekTasks', id);
    if (w) tacticUp(s.get<Tactic>('tactics', w.tacticId));
  } else {
    const d = s.get<DayTask>('dayTasks', id);
    if (d) weekTaskUp(s.get<WeekTask>('weekTasks', d.weekTaskId));
  }
  return up;
}

/** Con trực tiếp (không gồm bản ghi đã xóa). */
export function childrenOf(ctx: PlanCtx, table: ChainTable, id: string): ChainNode[] {
  const s = ctx.store;
  if (table === 'longGoals') {
    return [
      ...s
        .all<LongGoal>('longGoals')
        .filter((l) => l.parentId === id)
        .map((l): ChainNode => ({ table: 'longGoals', id: l.id, name: l.name })),
      ...s
        .all<Goal>('goals')
        .filter((g) => g.longGoalId === id)
        .map((g): ChainNode => ({ table: 'goals', id: g.id, name: g.name, cycleId: g.cycleId })),
    ];
  }
  if (table === 'goals') {
    return s
      .all<Tactic>('tactics')
      .filter((x) => x.goalId === id)
      .map((x): ChainNode => ({ table: 'tactics', id: x.id, name: x.name }));
  }
  if (table === 'tactics') {
    const goal = s.get<Goal>('goals', s.get<Tactic>('tactics', id)?.goalId ?? '');
    return s
      .all<WeekTask>('weekTasks')
      .filter((w) => w.tacticId === id)
      .sort((a, b) => a.week - b.week)
      .map((w): ChainNode => ({
        table: 'weekTasks',
        id: w.id,
        name: w.name,
        week: w.week,
        ...(goal ? { cycleId: goal.cycleId } : {}),
      }));
  }
  if (table === 'weekTasks') {
    const w = s.get<WeekTask>('weekTasks', id);
    return s
      .all<DayTask>('dayTasks')
      .filter((d) => d.weekTaskId === id)
      .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
      .map((d): ChainNode => ({
        table: 'dayTasks',
        id: d.id,
        name: d.name || w?.name || '',
        date: d.date,
      }));
  }
  return [];
}
