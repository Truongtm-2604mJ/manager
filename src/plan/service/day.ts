// Việc ngày (FR-DAY-01..05, FR-REV-01). Cảnh báo người dùng được bỏ qua trả về dạng dữ liệu.
import { AppError } from '../../core/errors';
import { weekday, type Ymd } from '../../core/util/date';
import { newId } from '../../core/util/id';
import { fromMinutes, isHm, toMinutes, type Hm } from '../../core/util/time';
import type {
  Cycle,
  DayTask,
  Group,
  Notify,
  Percent,
  Priority,
  Tactic,
  WeekTask,
} from '../model/types';
import type { PlanCtx } from './context';
import { existing, settings, today } from './context';
import { stepKey, withAutoPercent } from './step';
import { planIndex } from './index';
import { runningCycles, weekOf } from './cycle';

export const PERCENT_LEVELS: Percent[] = [0, 25, 50, 75, 100];

export interface DayTaskInput {
  id?: string;
  weekTaskId: string;
  date: Ymd;
  start: Hm;
  end: Hm;
  name?: string;
  desc?: string;
  priority?: Priority;
  /** Bỏ qua = giữ nguyên; `null` = xóa đánh giá. */
  percent?: Percent | null;
  feedback?: string;
  notify?: Notify;
  /** Bỏ qua = giữ nguyên; mỗi tên phải có trong `steps` của việc tuần cha. */
  steps?: string[];
}

const liveDay = (ctx: PlanCtx, date: Ymd): DayTask[] =>
  ctx.store.all<DayTask>('dayTasks').filter((d) => d.date === date);

const clash = (a: DayTask, b: DayTask): boolean =>
  toMinutes(a.start) < toMinutes(b.end) && toMinutes(b.start) < toMinutes(a.end);

/** Kiểm tra và dựng bản ghi; `pending` là các việc mới cùng lô, tính vào kiểm tra trùng giờ. */
function prepareDayTask(
  ctx: PlanCtx,
  input: DayTaskInput,
  pending: DayTask[],
): { rec: Omit<DayTask, 'createdAt' | 'updatedAt'>; warnings: string[] } {
  const { store } = ctx;
  const cur = existing<DayTask>(ctx, 'dayTasks', input.id);
  const wt = input.weekTaskId ? store.get<WeekTask>('weekTasks', input.weekTaskId) : undefined;
  if (!wt) throw new AppError('plan.day.week_task_required', input.weekTaskId);
  for (const h of [input.start, input.end]) if (!isHm(h)) throw new AppError('plan.day.time', h);
  if (toMinutes(input.end) <= toMinutes(input.start)) {
    throw new AppError('plan.day.end_before_start');
  }
  const rec: Omit<DayTask, 'createdAt' | 'updatedAt'> = {
    id: cur?.id ?? input.id ?? newId('dt'),
    weekTaskId: wt.id,
    date: input.date,
    start: input.start,
    end: input.end,
    name: input.name ?? cur?.name ?? '',
    desc: input.desc ?? cur?.desc ?? '',
    priority: input.priority ?? cur?.priority ?? wt.priority,
    percent: input.percent === undefined ? (cur?.percent ?? null) : input.percent,
    feedback: input.feedback ?? cur?.feedback ?? '',
  };
  const notify = input.notify ?? cur?.notify;
  if (notify) rec.notify = notify;
  if (input.steps !== undefined) {
    const names = input.steps.map((n) => n.trim()).filter(Boolean);
    const planned = new Set(wt.steps.map(stepKey));
    for (const n of names) {
      if (!planned.has(stepKey(n))) throw new AppError('plan.day.step_not_in_week', n, { name: n });
    }
    if (names.length > 0 || cur?.steps?.length) rec.steps = names;
  } else if (cur?.steps) {
    rec.steps = cur.steps;
  }
  if (cur?.autoPercent && input.percent === undefined) rec.autoPercent = true;

  if (input.steps !== undefined && input.percent === undefined) {
    const next = withAutoPercent(ctx, wt.tacticId, rec);
    Object.assign(rec, next);
    if (next.autoPercent === undefined) delete rec.autoPercent;
  }

  const warnings: string[] = [];
  const idx = planIndex(store);
  const cycleId = idx.cycleIdOf('weekTasks', wt);
  const cycle = cycleId ? store.get<Cycle>('cycles', cycleId) : undefined;
  if (!cycle || weekOf(cycle, input.date) !== wt.week) warnings.push('plan.day.outside_week');
  if (
    idx.groupOf('weekTasks', wt) === 'work' &&
    !settings(ctx).workDays.includes(weekday(input.date))
  ) {
    warnings.push('plan.day.non_working_day');
  }
  const probe = rec as DayTask;
  const others = [...liveDay(ctx, input.date), ...pending.filter((p) => p.date === input.date)];
  if (others.some((o) => o.id !== rec.id && clash(probe, o))) warnings.push('plan.day.overlap');
  return { rec, warnings };
}

export async function saveDayTask(
  ctx: PlanCtx,
  input: DayTaskInput,
): Promise<{ task: DayTask; warnings: string[] }> {
  const { rec, warnings } = prepareDayTask(ctx, input, []);
  const task = await ctx.store.put<DayTask>('dayTasks', rec);
  return { task, warnings };
}

/** Lưu nhiều việc ngày một lô: mọi việc phải hợp lệ thì mới ghi; `warnings[i]` của `inputs[i]`. */
export async function saveDayTasks(
  ctx: PlanCtx,
  inputs: DayTaskInput[],
): Promise<{ tasks: DayTask[]; warnings: string[][] }> {
  const prepared: Array<{ rec: Omit<DayTask, 'createdAt' | 'updatedAt'>; warnings: string[] }> = [];
  for (const input of inputs) {
    prepared.push(
      prepareDayTask(
        ctx,
        input,
        prepared.map((p) => p.rec as DayTask),
      ),
    );
  }
  const tasks: DayTask[] = [];
  await ctx.store.batch((tx) => {
    for (const p of prepared) tasks.push(tx.put<DayTask>('dayTasks', p.rec));
  });
  return { tasks, warnings: prepared.map((p) => p.warnings) };
}

/** Cặp id việc ngày trùng giờ trong ngày; mỗi cặp theo thứ tự id (FR-DAY-04). */
export function overlaps(ctx: PlanCtx, date: Ymd): Array<[string, string]> {
  const ts = liveDay(ctx, date).sort((a, b) => (a.id < b.id ? -1 : 1));
  const out: Array<[string, string]> = [];
  for (let i = 0; i < ts.length; i++) {
    for (let j = i + 1; j < ts.length; j++) if (clash(ts[i], ts[j])) out.push([ts[i].id, ts[j].id]);
  }
  return out;
}

function getDay(ctx: PlanCtx, id: string): DayTask {
  const d = ctx.store.get<DayTask>('dayTasks', id);
  if (!d) throw new AppError('record.not_found', `dayTasks/${id}`);
  return d;
}

/** Đưa việc ngày vào thùng rác (khôi phục được). */
export async function deleteDayTask(ctx: PlanCtx, id: string): Promise<void> {
  getDay(ctx, id);
  await ctx.store.trash('dayTasks', id);
}

/** Dời việc chưa xong sang ngày khác: giữ cha, xóa đánh giá (FR-DAY-03); việc đã 100% không dời được. */
export async function moveDayTask(ctx: PlanCtx, id: string, date: Ymd): Promise<DayTask> {
  const cur = getDay(ctx, id);
  if (cur.percent === 100) throw new AppError('plan.day.move_done', id);
  const rest = { ...cur };
  delete rest.autoPercent;
  return ctx.store.put<DayTask>('dayTasks', { ...rest, date, percent: null });
}

export async function rateDayTask(
  ctx: PlanCtx,
  id: string,
  percent: Percent,
  feedback?: string,
): Promise<DayTask> {
  if (!PERCENT_LEVELS.includes(percent)) throw new AppError('plan.day.percent', String(percent));
  const cur = getDay(ctx, id);
  const rest = { ...cur };
  delete rest.autoPercent;
  return ctx.store.put<DayTask>('dayTasks', {
    ...rest,
    percent,
    feedback: feedback ?? cur.feedback,
  });
}

export interface AgendaItem {
  task: DayTask;
  cycle: Cycle | null;
  group: Group | null;
  now: boolean;
}

/** Giờ địa phương HH:MM, cùng cách `todayYmd` lấy ngày. */
const localHm = (d: Date): number => d.getHours() * 60 + d.getMinutes();

export function dayAgenda(ctx: PlanCtx, date: Ymd): AgendaItem[] {
  const idx = planIndex(ctx.store);
  const nowMin = localHm(ctx.now());
  const isToday = date === today(ctx);
  return liveDay(ctx, date)
    .sort(
      (a, b) =>
        a.start.localeCompare(b.start) || a.end.localeCompare(b.end) || (a.id < b.id ? -1 : 1),
    )
    .map((task) => {
      const cid = idx.cycleIdOf('dayTasks', task);
      return {
        task,
        cycle: cid ? (ctx.store.get<Cycle>('cycles', cid) ?? null) : null,
        group: idx.groupOf('dayTasks', task),
        now: isToday && toMinutes(task.start) <= nowMin && nowMin < toMinutes(task.end),
      };
    });
}

const RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 };
type Win = [number, number];
/** Giờ cuối hợp lệ là 23:59 nên không khe nào được kết thúc sau mốc này. */
const LAST_MIN = 1439;

/**
 * Đề xuất việc ngày (FR-DAY-02). Xác định: không dùng giờ hiện tại hay ngẫu nhiên.
 * 1. Ứng viên: việc tuần của chu kỳ đang chạy trong ngày, ở tuần chứa ngày đó, mà `days` có thứ
 *    của ngày, hoặc nhiệm vụ còn thiếu buổi (`sessions` > số việc ngày đã xếp); bỏ việc đã có
 *    việc ngày ngay hôm đó. Mỗi việc tuần tối đa một việc/ngày.
 * 2. Thứ tự: ưu tiên cao trước, rồi tên, rồi id.
 * 3. Cửa sổ: nhóm `work` chỉ trong `workHours` và chỉ ngày làm việc; nhóm `self` từ `freeFrom`
 *    đến hết ngày.
 * 4. Việc có giờ riêng (start và/hoặc end) đặt trước, đúng giờ đó (thiếu một đầu thì dùng một
 *    ô `slotMinutes`); trùng chỗ đã có thì bỏ. Việc còn lại lấy khe trống đầu tiên, căn theo lưới
 *    `slotMinutes`, dài một ô.
 */
export function suggestDay(
  ctx: PlanCtx,
  date: Ymd,
): Omit<DayTask, 'id' | 'createdAt' | 'updatedAt'>[] {
  const { store } = ctx;
  const cfg = settings(ctx);
  const idx = planIndex(store);
  const slot = cfg.slotMinutes;
  const wd = weekday(date);
  const allDay = store.all<DayTask>('dayTasks');
  const occupied: Win[] = liveDay(ctx, date).map((d) => [toMinutes(d.start), toMinutes(d.end)]);
  const free = (s: number, e: number): boolean => !occupied.some(([a, b]) => s < b && a < e);

  type Cand = { wt: WeekTask; group: Group | null };
  const cands: Cand[] = [];
  for (const cycle of runningCycles(ctx, date)) {
    const week = weekOf(cycle, date);
    for (const wt of store.all<WeekTask>('weekTasks')) {
      if (wt.week !== week || idx.cycleIdOf('weekTasks', wt) !== cycle.id) continue;
      const mine = allDay.filter((d) => d.weekTaskId === wt.id);
      if (mine.some((d) => d.date === date)) continue;
      const sessions = store.get<Tactic>('tactics', wt.tacticId)?.sessions ?? null;
      const missing = sessions !== null && mine.length < sessions;
      if (wt.days.includes(wd) || missing) cands.push({ wt, group: idx.groupOf('weekTasks', wt) });
    }
  }
  cands.sort(
    (a, b) =>
      RANK[a.wt.priority] - RANK[b.wt.priority] ||
      a.wt.name.localeCompare(b.wt.name) ||
      (a.wt.id < b.wt.id ? -1 : 1),
  );

  const windows = (g: Group | null): Win[] => {
    if (g === 'self') return [[toMinutes(cfg.freeFrom), LAST_MIN]];
    if (!cfg.workDays.includes(wd)) return [];
    return cfg.workHours.map((h): Win => [toMinutes(h.start), toMinutes(h.end)]);
  };
  const out: Omit<DayTask, 'id' | 'createdAt' | 'updatedAt'>[] = [];
  const emit = ({ wt }: Cand, s: number, e: number): void => {
    occupied.push([s, e]);
    out.push({
      weekTaskId: wt.id,
      date,
      start: fromMinutes(s),
      end: fromMinutes(e),
      name: '',
      desc: '',
      priority: wt.priority,
      percent: null,
      feedback: '',
    });
  };

  const fixed = (c: Cand): Win | null => {
    const { start, end } = c.wt;
    if (!start && !end) return null;
    const s = start ? toMinutes(start) : toMinutes(end as Hm) - slot;
    const e = end ? toMinutes(end) : s + slot;
    return s >= 0 && e <= LAST_MIN && e > s ? [s, e] : null;
  };
  for (const c of cands) {
    if (!c.wt.start && !c.wt.end) continue;
    const w = fixed(c);
    if (w && free(w[0], w[1])) emit(c, w[0], w[1]);
  }
  for (const c of cands) {
    if (c.wt.start || c.wt.end) continue;
    place: for (const [ws, we] of windows(c.group)) {
      for (let s = Math.ceil(ws / slot) * slot; s + slot <= we; s += slot) {
        if (free(s, s + slot)) {
          emit(c, s, s + slot);
          break place;
        }
      }
    }
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}
