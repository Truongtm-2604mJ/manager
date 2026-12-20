// Mục tiêu 12 tuần (FR-GOAL-01..06).
import { AppError } from '../../core/errors';
import { newId } from '../../core/util/id';
import type { Area, Cycle, Goal, Group, LongGoal } from '../model/types';
import { trashCascade } from './cascade';
import type { PlanCtx } from './context';
import { existing } from './context';

/** Quá số này trong một nhóm thì cảnh báo (FR-GOAL-02). */
const GOAL_SOFT_LIMIT = 3;

export interface GoalInput {
  id?: string;
  cycleId: string;
  group: Group;
  /** Bỏ trống = giữ nguyên; `null` = gỡ. */
  longGoalId?: string | null;
  areaId?: string | null;
  name: string;
  why?: string;
  metric?: string;
  start?: number | null;
  current?: number | null;
  target?: number | null;
  unit?: string;
  tradeoff?: string;
  obstacle?: string;
  solution?: string;
}

function getGoal(ctx: PlanCtx, id: string): Goal {
  const g = ctx.store.get<Goal>('goals', id);
  if (!g) throw new AppError('record.not_found', `goals/${id}`);
  return g;
}

function checkParent(ctx: PlanCtx, longGoalId: string): void {
  if (!ctx.store.get<LongGoal>('longGoals', longGoalId)) {
    throw new AppError('record.not_found', `longGoals/${longGoalId}`);
  }
}

export async function saveGoal(
  ctx: PlanCtx,
  input: GoalInput,
): Promise<{ goal: Goal; warnings: string[] }> {
  const { store } = ctx;
  const cur = existing<Goal>(ctx, 'goals', input.id);
  if (!input.cycleId || !store.get<Cycle>('cycles', input.cycleId)) {
    throw new AppError('plan.goal.cycle_required', input.cycleId);
  }
  if (input.group !== 'work' && input.group !== 'self')
    throw new AppError('plan.goal.group_required');
  const name = input.name.trim();
  if (!name) throw new AppError('plan.goal.name_required');
  const others = store
    .all<Goal>('goals')
    .filter((g) => g.cycleId === input.cycleId && g.id !== input.id);
  if (others.some((g) => g.name === name)) throw new AppError('plan.goal.name_taken', name);
  let longGoalId = input.longGoalId;
  if (longGoalId === undefined) {
    // Liên kết thừa hưởng đã mất (xóa từ máy khác): bỏ im lặng để còn sửa được mục tiêu.
    longGoalId =
      cur?.longGoalId && store.get<LongGoal>('longGoals', cur.longGoalId)
        ? cur.longGoalId
        : undefined;
  }
  if (longGoalId) checkParent(ctx, longGoalId);
  // Mặt chỉ lưu khi chưa gắn kế hoạch dài hạn (đã gắn thì mặt theo kế hoạch). Mặt đã mất (xóa từ máy khác) thì bỏ.
  const areaId = input.areaId === undefined ? cur?.areaId : input.areaId;
  const area = !longGoalId && areaId ? store.get<Area>('areas', areaId) : undefined;
  const next: Omit<Goal, 'createdAt' | 'updatedAt'> = {
    id: cur?.id ?? input.id ?? newId('go'),
    cycleId: input.cycleId,
    group: input.group,
    name,
    why: input.why ?? cur?.why ?? '',
    metric: input.metric ?? cur?.metric ?? '',
    start: input.start === undefined ? (cur?.start ?? null) : input.start,
    current: input.current === undefined ? (cur?.current ?? null) : input.current,
    target: input.target === undefined ? (cur?.target ?? null) : input.target,
    unit: input.unit ?? cur?.unit ?? '',
    achieved: cur?.achieved ?? false,
    tradeoff: input.tradeoff ?? cur?.tradeoff ?? '',
    obstacle: input.obstacle ?? cur?.obstacle ?? '',
    solution: input.solution ?? cur?.solution ?? '',
  };
  if (longGoalId) next.longGoalId = longGoalId;
  if (area) next.areaId = area.id;
  const goal = await store.put<Goal>('goals', next);
  const inGroup = others.filter((g) => g.group === input.group).length;
  return { goal, warnings: inGroup >= GOAL_SOFT_LIMIT ? ['plan.goal.too_many'] : [] };
}

/** (hiện tại − đầu) ÷ (đích − đầu), kẹp 0..1; thiếu số hoặc đích = đầu thì `null` (FR-GOAL-03). */
export function goalProgress(g: Pick<Goal, 'start' | 'current' | 'target'>): number | null {
  const { start, current, target } = g;
  if (start === null || current === null || target === null || target === start) return null;
  return Math.min(1, Math.max(0, (current - start) / (target - start)));
}

export async function setGoalCurrent(
  ctx: PlanCtx,
  id: string,
  value: number | null,
): Promise<Goal> {
  return ctx.store.put<Goal>('goals', { ...getGoal(ctx, id), current: value });
}

export async function setGoalAchieved(ctx: PlanCtx, id: string, achieved: boolean): Promise<Goal> {
  return ctx.store.put<Goal>('goals', { ...getGoal(ctx, id), achieved });
}

/** Gắn lại / gỡ kế hoạch dài hạn (gắn thì bỏ mặt gắn trực tiếp); không chặn chu kỳ đã đóng (FR-GOAL-06). */
export async function relinkGoal(
  ctx: PlanCtx,
  id: string,
  longGoalId: string | null,
): Promise<Goal> {
  const cur = getGoal(ctx, id);
  const next = { ...cur };
  if (longGoalId) {
    checkParent(ctx, longGoalId);
    next.longGoalId = longGoalId;
    delete next.areaId;
  } else {
    delete next.longGoalId;
  }
  return ctx.store.put<Goal>('goals', next);
}

export function deleteGoal(ctx: PlanCtx, id: string): Promise<Record<string, number>> {
  getGoal(ctx, id);
  return trashCascade(ctx, 'goals', id);
}
