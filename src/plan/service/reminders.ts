// Danh sách nhắc việc cần hẹn (FR-NOTI-01/02/04/06). Hàm thuần: không đụng thông báo thật.
import { t } from '../../core/i18n/i18n';
import { addDays, todayYmd, weekday, type Ymd } from '../../core/util/date';
import { toMinutes, type Hm } from '../../core/util/time';
import type { Cycle, CycleReview, DayTask, Tactic, WeekTask } from '../model/types';
import type { PlanCtx } from './context';
import { settings } from './context';
import { PLAN_WEEKS, runningCycles, weekOf, workEnd } from './cycle';
import { planIndex } from './index';
import { hasSampleData } from './sample';

export interface Reminder {
  id: number;
  key: string;
  at: Date;
  title: string;
  body: string;
  route: string;
}

export const REMINDER_DAYS = 14;
export const REMINDER_MAX = 150;
export const LEAD_CHOICES = [0, 5, 10, 15, 30, 60, 120] as const;

/** FNV-1a 32 bit, dịch phải 1 bit để dương (31 bit), không bao giờ là 0. */
export function reminderId(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 1 || 1;
}

/** Cấp dưới ghi đè cấp trên: việc ngày → nhiệm vụ → nhóm (FR-NOTI-06). `''`/thiếu = theo cấp trên. */
export function effectiveNotify(ctx: PlanCtx, d: DayTask): boolean {
  if (d.notify === 'on') return true;
  if (d.notify === 'off') return false;
  const wt = ctx.store.get<WeekTask>('weekTasks', d.weekTaskId);
  const tactic = wt ? ctx.store.get<Tactic>('tactics', wt.tacticId) : undefined;
  if (tactic?.notify === 'on') return true;
  if (tactic?.notify === 'off') return false;
  const group = planIndex(ctx.store).groupOf('dayTasks', d);
  return group ? settings(ctx).reminders.groups[group] : false;
}

/** Giờ địa phương của `date` + `hm` trừ `lead` phút; qua nửa đêm tự lùi sang ngày trước. */
function localAt(date: Ymd, hm: Hm, lead = 0): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, 0, toMinutes(hm) - lead);
}

export function planReminders(ctx: PlanCtx, now: Date): Reminder[] {
  if (hasSampleData(ctx)) return [];
  const s = settings(ctx).reminders;
  const idx = planIndex(ctx.store);
  const from = todayYmd(now);
  const last = addDays(from, REMINDER_DAYS - 1);
  const out: Reminder[] = [];
  const used = new Set<number>();
  const add = (key: string, at: Date, title: string, body: string, route: string): void => {
    if (at.getTime() <= now.getTime()) return;
    // Hai khóa trùng mã 31 bit sẽ ghi đè nhau trong hệ thống: giữ khóa đến trước, bỏ khóa sau.
    const id = reminderId(key);
    if (used.has(id)) return;
    used.add(id);
    out.push({ id, key, at, title, body, route });
  };

  for (const d of ctx.store.all<DayTask>('dayTasks')) {
    if (d.date < from || d.date > last || d.percent === 100 || !effectiveNotify(ctx, d)) continue;
    const wt = ctx.store.get<WeekTask>('weekTasks', d.weekTaskId);
    const cid = idx.cycleIdOf('dayTasks', d);
    const cycle = cid ? ctx.store.get<Cycle>('cycles', cid) : undefined;
    add(
      `day:${d.id}`,
      localAt(d.date, d.start, s.leadMinutes),
      d.name || wt?.name || '',
      t('plan.remind.dayBody', { start: d.start, end: d.end, cycle: cycle?.name ?? '' }),
      d.date === from ? '/plan/today' : `/plan/day/${d.date}/plan`,
    );
  }

  for (let date = from; date <= last; date = addDays(date, 1)) {
    const running = runningCycles(ctx, date);
    if (running.length === 0) continue;
    const tomorrow = addDays(date, 1);
    if (s.planTomorrow.on && runningCycles(ctx, tomorrow).length > 0) {
      add(
        `plan:${date}`,
        localAt(date, s.planTomorrow.at),
        t('plan.remind.planTomorrow'),
        t('plan.remind.planTomorrowBody'),
        `/plan/day/${tomorrow}/plan`,
      );
    }
    if (s.dayReview.on) {
      add(
        `review:${date}`,
        localAt(date, s.dayReview.at),
        t('plan.remind.dayReview'),
        t('plan.remind.dayReviewBody'),
        `/plan/day/${date}/review`,
      );
    }
    if (s.weekReview.on && weekday(date) === s.weekReview.day) {
      for (const c of running) {
        const week = weekOf(c, date);
        if (week === null || week > PLAN_WEEKS) continue;
        add(
          `week:${c.id}:${week}`,
          localAt(date, s.weekReview.at),
          t('plan.remind.weekReview'),
          t('plan.remind.weekReviewBody', { cycle: c.name, week }),
          `/plan/week/${c.id}/${week}/review`,
        );
      }
    }
    if (s.cycleReview.on) {
      for (const c of running) {
        if (addDays(workEnd(c), 1) !== date || c.closedAt) continue;
        if (ctx.store.get<CycleReview>('cycleReviews', c.id)?.doneAt) continue;
        add(
          `cycle:${c.id}`,
          localAt(date, s.cycleReview.at),
          t('plan.remind.cycleReview'),
          t('plan.remind.cycleReviewBody', { cycle: c.name }),
          `/plan/cycle/${c.id}/review`,
        );
      }
    }
  }

  out.sort((a, b) => a.at.getTime() - b.at.getTime() || (a.key < b.key ? -1 : 1));
  return out.slice(0, REMINDER_MAX);
}
