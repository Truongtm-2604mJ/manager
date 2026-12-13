// Chỉ mục cha: việc ngày → việc tuần → nhiệm vụ → mục tiêu → chu kỳ. Cha thiếu/đã xóa → null.
import type { RecordStore } from '../../core/storage/record-store';
import type { BaseRecord } from '../../core/storage/types';
import type { Cycle, DayTask, Goal, Group, Tactic, WeekTask } from '../model/types';

export interface PlanIndex {
  cycleOfGoal: Map<string, string>;
  goalOfTactic: Map<string, string>;
  tacticOfWeekTask: Map<string, string>;
  weekTaskOfDayTask: Map<string, string>;
  cycleIdOf(store: string, rec: BaseRecord): string | null;
  groupOf(store: string, rec: BaseRecord): Group | null;
}

const cache = new WeakMap<RecordStore, { gen: number; idx: PlanIndex }>();
const hooked = new WeakSet<RecordStore>();

function build(store: RecordStore): PlanIndex {
  const cycles = new Map(store.all<Cycle>('cycles').map((r) => [r.id, r]));
  const goals = new Map(store.all<Goal>('goals').map((r) => [r.id, r]));
  const tactics = new Map(store.all<Tactic>('tactics').map((r) => [r.id, r]));
  const weekTasks = new Map(store.all<WeekTask>('weekTasks').map((r) => [r.id, r]));
  const dayTasks = store.all<DayTask>('dayTasks');

  const cycleOfGoal = new Map<string, string>();
  for (const g of goals.values()) if (cycles.has(g.cycleId)) cycleOfGoal.set(g.id, g.cycleId);
  const goalOfTactic = new Map<string, string>();
  for (const t of tactics.values()) if (goals.has(t.goalId)) goalOfTactic.set(t.id, t.goalId);
  const tacticOfWeekTask = new Map<string, string>();
  for (const w of weekTasks.values()) {
    if (tactics.has(w.tacticId)) tacticOfWeekTask.set(w.id, w.tacticId);
  }
  const weekTaskOfDayTask = new Map<string, string>();
  for (const d of dayTasks)
    if (weekTasks.has(d.weekTaskId)) weekTaskOfDayTask.set(d.id, d.weekTaskId);

  const goalOfWeekTask = (id: string): string | null => {
    const t = tacticOfWeekTask.get(id);
    return t ? (goalOfTactic.get(t) ?? null) : null;
  };
  const goalOf = (store: string, rec: BaseRecord): string | null => {
    switch (store) {
      case 'goals':
        return goals.has(rec.id) ? rec.id : null;
      case 'tactics':
        return goalOfTactic.get(rec.id) ?? null;
      case 'weekTasks':
        return goalOfWeekTask(rec.id);
      case 'dayTasks': {
        const w = weekTaskOfDayTask.get(rec.id);
        return w ? goalOfWeekTask(w) : null;
      }
      default:
        return null;
    }
  };
  const cycleOk = (id: unknown): string | null =>
    typeof id === 'string' && cycles.has(id) ? id : null;

  const cycleIdOf = (st: string, rec: BaseRecord): string | null => {
    switch (st) {
      case 'cycles':
        return cycles.has(rec.id) ? rec.id : null;
      case 'blocks':
      case 'weekReviews':
      case 'cycleReviews':
        return cycleOk((rec as unknown as { cycleId: string }).cycleId);
      case 'goals':
        return cycleOk((rec as unknown as Goal).cycleId);
      default: {
        const g = goalOf(st, rec);
        return g ? (cycleOfGoal.get(g) ?? null) : null;
      }
    }
  };
  const groupOf = (st: string, rec: BaseRecord): Group | null => {
    if (st === 'visions' || st === 'areas' || st === 'longGoals' || st === 'goals') {
      return (rec as unknown as { group: Group }).group ?? null;
    }
    const g = goalOf(st, rec);
    return g ? (goals.get(g)?.group ?? null) : null;
  };
  return { cycleOfGoal, goalOfTactic, tacticOfWeekTask, weekTaskOfDayTask, cycleIdOf, groupOf };
}

export function planIndex(store: RecordStore): PlanIndex {
  if (!hooked.has(store)) {
    hooked.add(store);
    store.subscribe(() => cache.delete(store));
  }
  const gen = store.gen();
  const hit = cache.get(store);
  if (hit && hit.gen === gen) return hit.idx;
  const idx = build(store);
  cache.set(store, { gen, idx });
  return idx;
}
