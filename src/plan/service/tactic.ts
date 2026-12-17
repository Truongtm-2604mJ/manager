// Nhiệm vụ 12 tuần (FR-TACT-01..03). Nhóm kế thừa từ mục tiêu, tính qua planIndex, không lưu.
import { AppError } from '../../core/errors';
import { newId } from '../../core/util/id';
import type { Hm } from '../../core/util/time';
import type { Goal, Notify, Priority, Tactic, TacticKind, Weekday } from '../model/types';
import { trashCascade } from './cascade';
import type { PlanCtx } from './context';
import { PLAN_WEEKS } from './cycle';
import { existing } from './context';

export interface TacticInput {
  id?: string;
  goalId: string;
  name: string;
  fromWeek: number;
  toWeek: number;
  kind?: TacticKind;
  desc?: string;
  priority?: Priority;
  days?: Weekday[];
  sessions?: number | null;
  /** Bỏ trống = giữ nguyên; `null` = xóa giờ. */
  start?: Hm | null;
  end?: Hm | null;
  active?: boolean;
  notify?: Notify;
}

const isWeek = (n: number): boolean => Number.isInteger(n) && n >= 1 && n <= PLAN_WEEKS;

function getTactic(ctx: PlanCtx, id: string): Tactic {
  const t = ctx.store.get<Tactic>('tactics', id);
  if (!t) throw new AppError('record.not_found', `tactics/${id}`);
  return t;
}

export async function saveTactic(ctx: PlanCtx, input: TacticInput): Promise<Tactic> {
  const { store } = ctx;
  const cur = existing<Tactic>(ctx, 'tactics', input.id);
  if (!input.goalId || !store.get<Goal>('goals', input.goalId)) {
    throw new AppError('plan.tactic.goal_required', input.goalId);
  }
  const name = input.name.trim();
  if (!name) throw new AppError('plan.tactic.name_required');
  if (!isWeek(input.fromWeek) || !isWeek(input.toWeek) || input.fromWeek > input.toWeek) {
    throw new AppError('plan.tactic.weeks', `${input.fromWeek}-${input.toWeek}`);
  }
  const next: Omit<Tactic, 'createdAt' | 'updatedAt'> = {
    id: cur?.id ?? input.id ?? newId('ta'),
    goalId: input.goalId,
    kind: input.kind ?? cur?.kind ?? 'weekly',
    name,
    desc: input.desc ?? cur?.desc ?? '',
    priority: input.priority ?? cur?.priority ?? 'medium',
    fromWeek: input.fromWeek,
    toWeek: input.toWeek,
    days: input.days ?? cur?.days ?? [],
    sessions: input.sessions === undefined ? (cur?.sessions ?? null) : input.sessions,
    active: input.active ?? cur?.active ?? true,
  };
  const start = input.start === undefined ? cur?.start : (input.start ?? undefined);
  const end = input.end === undefined ? cur?.end : (input.end ?? undefined);
  const notify = input.notify ?? cur?.notify;
  if (start) next.start = start;
  if (end) next.end = end;
  if (notify) next.notify = notify;
  return store.put<Tactic>('tactics', next);
}

/** Tạm dừng / tiếp tục (FR-TACT-02). */
export async function setTacticActive(ctx: PlanCtx, id: string, active: boolean): Promise<Tactic> {
  return ctx.store.put<Tactic>('tactics', { ...getTactic(ctx, id), active });
}

export function deleteTactic(ctx: PlanCtx, id: string): Promise<Record<string, number>> {
  getTactic(ctx, id);
  return trashCascade(ctx, 'tactics', id);
}
