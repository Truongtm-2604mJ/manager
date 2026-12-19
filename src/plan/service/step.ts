// Bước của nhiệm vụ 12 tuần (FR-STEP). Việc tuần/ngày tham chiếu bước theo tên.
import { AppError } from '../../core/errors';
import type { RecordTx } from '../../core/storage/record-store';
import { newId } from '../../core/util/id';
import type { DayTask, Step, WeekTask } from '../model/types';
import type { PlanCtx } from './context';
import { existing, today } from './context';

/** Khóa so tên bước: NFC, bỏ khoảng trắng hai đầu; phân biệt hoa thường. */
export const stepKey = (name: string): string => name.normalize('NFC').trim();

const byOrder = (a: Step, b: Step): number =>
  (a.order ?? Infinity) - (b.order ?? Infinity) || a.name.localeCompare(b.name);

/** Bước sống của nhiệm vụ, theo order rồi name. */
export function stepsOf(ctx: PlanCtx, tacticId: string): Step[] {
  return ctx.store
    .all<Step>('steps')
    .filter((s) => s.tacticId === tacticId)
    .sort(byOrder);
}

export function findStep(ctx: PlanCtx, tacticId: string, name: string): Step | undefined {
  const k = stepKey(name);
  return stepsOf(ctx, tacticId).find((s) => stepKey(s.name) === k);
}

const weekTasksOf = (ctx: PlanCtx, tacticId: string): WeekTask[] =>
  ctx.store.all<WeekTask>('weekTasks').filter((w) => w.tacticId === tacticId);

/** Tuần (tăng dần, không lặp) của việc tuần cùng nhiệm vụ có tên bước. */
export function stepWeeks(ctx: PlanCtx, step: Step): number[] {
  const k = stepKey(step.name);
  const weeks = weekTasksOf(ctx, step.tacticId)
    .filter((w) => w.steps.some((n) => stepKey(n) === k))
    .map((w) => w.week);
  return [...new Set(weeks)].sort((a, b) => a - b);
}

/** Thay (`to` = tên mới) hoặc gỡ (`to` = null) một tên bước ở mọi việc tuần/ngày của nhiệm vụ. */
function rewriteNames(
  ctx: PlanCtx,
  tx: RecordTx,
  tacticId: string,
  from: string,
  to: string | null,
): void {
  const k = stepKey(from);
  const fix = (names: string[]): string[] =>
    names.flatMap((n) => (stepKey(n) !== k ? [n] : to === null ? [] : [to]));
  const hit = (names: string[] | undefined): boolean =>
    !!names && names.some((n) => stepKey(n) === k);
  const wts = weekTasksOf(ctx, tacticId);
  for (const w of wts)
    if (hit(w.steps)) tx.put<WeekTask>('weekTasks', { ...w, steps: fix(w.steps) });
  const ids = new Set(wts.map((w) => w.id));
  for (const d of ctx.store.all<DayTask>('dayTasks')) {
    if (ids.has(d.weekTaskId) && hit(d.steps)) {
      tx.put<DayTask>('dayTasks', { ...d, steps: fix(d.steps as string[]) });
    }
  }
}

/**
 * Quy tắc 100% tự động theo danh sách bước của việc ngày: xong hết bước và chưa đánh giá thì
 * 100 + `autoPercent`; hết xong hết (hoặc không còn bước) mà đang `autoPercent` thì về chưa đánh
 * giá. Đánh giá tay không bao giờ bị đụng. `doneByKey` ghi đè trạng thái xong (để dùng trong lô).
 */
export function withAutoPercent<T extends Pick<DayTask, 'steps' | 'percent' | 'autoPercent'>>(
  ctx: PlanCtx,
  tacticId: string,
  d: T,
  doneByKey?: Map<string, boolean>,
): T {
  const done =
    doneByKey ?? new Map(stepsOf(ctx, tacticId).map((s) => [stepKey(s.name), s.done] as const));
  const names = d.steps ?? [];
  const allDone = names.length > 0 && names.every((n) => done.get(stepKey(n)) === true);
  if (allDone && d.percent == null) return { ...d, percent: 100, autoPercent: true };
  if (!allDone && d.autoPercent) {
    const rest = { ...d, percent: null };
    delete rest.autoPercent;
    return rest;
  }
  return d;
}

export async function saveStep(
  ctx: PlanCtx,
  input: { id?: string; tacticId: string; name: string },
): Promise<Step> {
  const { store } = ctx;
  const cur = existing<Step>(ctx, 'steps', input.id);
  const name = input.name.trim();
  if (!name) throw new AppError('plan.step.name_required');
  const tacticId = cur?.tacticId ?? input.tacticId;
  const siblings = stepsOf(ctx, tacticId);
  if (siblings.some((s) => s.id !== cur?.id && stepKey(s.name) === stepKey(name))) {
    throw new AppError('plan.step.duplicate', name, { name });
  }
  let out!: Step;
  await store.batch((tx) => {
    if (!cur) {
      const max = Math.max(0, ...siblings.map((s) => s.order ?? 0));
      out = tx.put<Step>('steps', {
        id: newId('st'),
        tacticId,
        name,
        order: max + 1,
        done: false,
      });
      return;
    }
    if (cur.name !== name) rewriteNames(ctx, tx, tacticId, cur.name, name);
    out = tx.put<Step>('steps', { ...cur, name });
  });
  return out;
}

export async function moveStep(ctx: PlanCtx, id: string, dir: -1 | 1): Promise<void> {
  const cur = existing<Step>(ctx, 'steps', id);
  if (!cur) return;
  const list = stepsOf(ctx, cur.tacticId);
  const i = list.findIndex((s) => s.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  await ctx.store.batch((tx) => {
    list.forEach((s, n) => {
      if (s.order !== n + 1) tx.put<Step>('steps', { ...s, order: n + 1 });
    });
  });
}

export async function deleteStep(ctx: PlanCtx, id: string): Promise<void> {
  const cur = existing<Step>(ctx, 'steps', id);
  if (!cur) return;
  await ctx.store.batch((tx) => {
    rewriteNames(ctx, tx, cur.tacticId, cur.name, null);
    tx.trash('steps', id);
  });
}

export async function setStepDone(ctx: PlanCtx, id: string, done: boolean): Promise<void> {
  const cur = existing<Step>(ctx, 'steps', id);
  if (!cur) return;
  const k = stepKey(cur.name);
  const doneByKey = new Map(stepsOf(ctx, cur.tacticId).map((s) => [stepKey(s.name), s.done]));
  doneByKey.set(k, done);
  const ids = new Set(weekTasksOf(ctx, cur.tacticId).map((w) => w.id));
  await ctx.store.batch((tx) => {
    const next: Step = { ...cur, done };
    if (done) next.doneOn = today(ctx);
    else delete next.doneOn;
    tx.put<Step>('steps', next);
    for (const d of ctx.store.all<DayTask>('dayTasks')) {
      if (!ids.has(d.weekTaskId) || !d.steps?.some((n) => stepKey(n) === k)) continue;
      const next = withAutoPercent(ctx, cur.tacticId, d, doneByKey);
      if (next !== d) tx.put<DayTask>('dayTasks', next);
    }
  });
}

export interface StepChoice {
  step: Step;
  weeks: number[];
  leftover: boolean;
}

/** Bước để chọn: chưa xong, cộng bước đã xong có tên trong `keep` (FR-STEP-08). */
export function stepChoices(
  ctx: PlanCtx,
  tacticId: string,
  opts: { week?: number; keep?: string[] },
): StepChoice[] {
  const keep = new Set((opts.keep ?? []).map(stepKey));
  const rank = (c: StepChoice): number =>
    c.step.done ? 3 : c.weeks.length === 0 ? 0 : c.leftover ? 1 : 2;
  return stepsOf(ctx, tacticId)
    .filter((s) => !s.done || keep.has(stepKey(s.name)))
    .map((step): StepChoice => {
      const weeks = stepWeeks(ctx, step);
      const leftover = !step.done && opts.week !== undefined && weeks.some((w) => w < opts.week!);
      return { step, weeks, leftover };
    })
    .sort((a, b) => rank(a) - rank(b)); // sort ổn định giữ thứ tự order trong nhóm
}
