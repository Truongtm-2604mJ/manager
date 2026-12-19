// Nhiệm vụ tuần (FR-WEEK-01..03, FR-TACT-02). Đề xuất chỉ trả dữ liệu, chưa lưu.
import { AppError } from '../../core/errors';
import { newId } from '../../core/util/id';
import type { Hm } from '../../core/util/time';
import { isHm, toMinutes } from '../../core/util/time';
import type { DayTask, Priority, Tactic, Weekday, WeekTask } from '../model/types';
import { trashCascade } from './cascade';
import type { PlanCtx } from './context';
import { existing } from './context';
import { REVIEW_WEEK } from './cycle';
import { planIndex } from './index';
import { formatSteps, parseSteps } from './steps';
import { stepKey } from './step';

export type WeekTaskDraft = Omit<WeekTask, 'id' | 'createdAt' | 'updatedAt'>;

/** Nhiệm vụ đang hoạt động của chu kỳ có `fromWeek ≤ week ≤ toWeek` mà tuần đó chưa có việc tuần. */
export function suggestWeek(ctx: PlanCtx, cycleId: string, week: number): WeekTaskDraft[] {
  const idx = planIndex(ctx.store);
  const have = new Set(
    ctx.store
      .all<WeekTask>('weekTasks')
      .filter((w) => w.week === week)
      .map((w) => w.tacticId),
  );
  return ctx.store
    .all<Tactic>('tactics')
    .filter(
      (t) =>
        t.active &&
        t.fromWeek <= week &&
        week <= t.toWeek &&
        !have.has(t.id) &&
        idx.cycleIdOf('tactics', t) === cycleId,
    )
    .map((t) => {
      const d: WeekTaskDraft = {
        tacticId: t.id,
        week,
        name: t.name,
        desc: t.desc,
        priority: t.priority,
        steps: [],
        days: [...t.days],
      };
      if (t.start) d.start = t.start;
      if (t.end) d.end = t.end;
      return d;
    });
}

export interface WeekTaskInput {
  id?: string;
  tacticId: string;
  week: number;
  name?: string;
  desc?: string;
  priority?: Priority;
  steps?: string[];
  days?: Weekday[];
  start?: Hm | null;
  end?: Hm | null;
}

/** Lưu một lô; mọi bản nháp phải hợp lệ thì mới ghi (FR-WEEK-02). */
export async function saveWeekTasks(ctx: PlanCtx, drafts: WeekTaskInput[]): Promise<WeekTask[]> {
  const { store } = ctx;
  const recs: Omit<WeekTask, 'createdAt' | 'updatedAt'>[] = drafts.map((d) => {
    const tactic = d.tacticId ? store.get<Tactic>('tactics', d.tacticId) : undefined;
    if (!tactic) throw new AppError('plan.week.tactic_required', d.tacticId);
    if (!Number.isInteger(d.week) || d.week < 1 || d.week > REVIEW_WEEK) {
      throw new AppError('plan.week.week', String(d.week));
    }
    const cur = existing<WeekTask>(ctx, 'weekTasks', d.id);
    const name = (d.name ?? cur?.name ?? tactic.name).trim();
    if (!name) throw new AppError('plan.week.name_required');
    const start = d.start === undefined ? cur?.start : (d.start ?? undefined);
    const end = d.end === undefined ? cur?.end : (d.end ?? undefined);
    for (const h of [start, end]) if (h && !isHm(h)) throw new AppError('plan.week.time', h);
    if (
      (d.start !== undefined || d.end !== undefined) &&
      start &&
      end &&
      toMinutes(end) <= toMinutes(start)
    ) {
      throw new AppError('plan.week.end_before_start');
    }
    const rec: Omit<WeekTask, 'createdAt' | 'updatedAt'> = {
      id: cur?.id ?? d.id ?? newId('wt'),
      tacticId: d.tacticId,
      week: d.week,
      name,
      desc: d.desc ?? cur?.desc ?? tactic.desc,
      priority: d.priority ?? cur?.priority ?? tactic.priority,
      steps: d.steps ? d.steps.map((n) => n.trim()).filter(Boolean) : (cur?.steps ?? []),
      days: d.days ?? cur?.days ?? [...tactic.days],
    };
    if (start) rec.start = start;
    if (end) rec.end = end;
    return rec;
  });
  const out: WeekTask[] = [];
  await store.batch((tx) => {
    for (const r of recs) out.push(tx.put<WeekTask>('weekTasks', r));
    // FR-STEP-07: tên bị bỏ khỏi việc tuần thì cũng gỡ khỏi việc ngày con.
    for (const r of recs) {
      const cur = drafts.length ? store.get<WeekTask>('weekTasks', r.id) : undefined;
      if (!cur) continue;
      const keep = new Set(r.steps.map(stepKey));
      const dropped = new Set(cur.steps.map(stepKey).filter((k) => !keep.has(k)));
      if (dropped.size === 0) continue;
      for (const d of store.all<DayTask>('dayTasks')) {
        if (d.weekTaskId !== r.id || !d.steps?.some((n) => dropped.has(stepKey(n)))) continue;
        tx.put<DayTask>('dayTasks', {
          ...d,
          steps: d.steps.filter((n) => !dropped.has(stepKey(n))),
        });
      }
    }
  });
  return out;
}

/** Đánh dấu / bỏ đánh dấu một bước (FR-WEEK-03); trạng thái nằm trong chuỗi bước. */
export async function toggleStep(
  ctx: PlanCtx,
  weekTaskId: string,
  index: number,
): Promise<WeekTask> {
  const cur = ctx.store.get<WeekTask>('weekTasks', weekTaskId);
  if (!cur) throw new AppError('record.not_found', `weekTasks/${weekTaskId}`);
  const steps = parseSteps(cur.steps);
  if (!Number.isInteger(index) || index < 0 || index >= steps.length) {
    throw new AppError('plan.week.step_index', String(index));
  }
  steps[index] = { ...steps[index], done: !steps[index].done };
  return ctx.store.put<WeekTask>('weekTasks', { ...cur, steps: formatSteps(steps) });
}

/** Xóa việc tuần cùng việc ngày con vào thùng rác; trả số con theo bảng để hiện và hoàn tác (FR-WEEK-02). */
export function deleteWeekTask(ctx: PlanCtx, id: string): Promise<Record<string, number>> {
  return trashCascade(ctx, 'weekTasks', id);
}
