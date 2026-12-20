import { AppError } from '../../../src/core/errors';
import { memoryAdapter } from '../../../src/core/storage/memory';
import type { Group, Priority, Tactic, WeekTask } from '../../../src/plan/model/types';
import type { PlanCtx } from '../../../src/plan/service/context';
import { saveGoal } from '../../../src/plan/service/goal';
import { addMilestone } from '../../../src/plan/service/life';
import { saveTactic, type TacticInput } from '../../../src/plan/service/tactic';
import { saveWeekTasks } from '../../../src/plan/service/week';
import { openPlanStore, PLAN_DB_STORES } from '../../../src/plan/store';

/** Chu kỳ c1 bắt đầu Thứ Hai 2026-01-05; `now` mặc định là giờ địa phương 10:00 ngày 2026-01-05. */
export async function setup(now: () => Date = () => new Date(2026, 0, 5, 10, 0)) {
  const store = await openPlanStore(memoryAdapter(PLAN_DB_STORES), { now });
  const ctx: PlanCtx = { store, now };
  await store.put<never>('cycles', { id: 'c1', name: 'C1', start: '2026-01-05' } as never);
  return { ctx, store };
}

export async function addTactic(
  ctx: PlanCtx,
  group: Group,
  over: Partial<TacticInput> = {},
): Promise<Tactic> {
  const { goal } = await saveGoal(ctx, {
    cycleId: 'c1',
    group,
    name: `G-${group}-${ctx.store.all('goals').length}`,
  });
  return saveTactic(ctx, { goalId: goal.id, name: 'T', fromWeek: 1, toWeek: 12, ...over });
}

export async function addWeekTask(
  ctx: PlanCtx,
  tacticId: string,
  over: {
    name?: string;
    priority?: Priority;
    days?: WeekTask['days'];
    start?: string;
    end?: string;
  } = {},
): Promise<WeekTask> {
  const [wt] = await saveWeekTasks(ctx, [{ tacticId, week: 1, ...over }]);
  return wt;
}

export const code = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e as AppError;
  }
  throw new Error('không ném lỗi');
};

/** Kho mới có sẵn mốc 1, 3, 5 năm; thêm "10 năm" và "Cả đời" để thử cha con nhiều tầng. */
export async function addLongMilestones(ctx: PlanCtx): Promise<void> {
  await addMilestone(ctx, { name: '10 năm', years: 10 });
  await addMilestone(ctx, { name: 'Cả đời', years: null });
}
