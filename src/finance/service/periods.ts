// Kỳ Chi tiêu: bắt đầu Thứ Hai gần ngày 5, kéo tới ngày trước kỳ sau. Chép đúng `ct02/finance/engine.js`.
import { AppError } from '../../core/errors';
import { addDays, diffDays, isYmd, type Ymd } from '../../core/util/date';
import { dow0, monday5, monthForStart, monthKey, nextMonth, prevMonth } from '../model/dates';
import { NOTE_MAX } from '../model/schema';
import { emptyJars, type Jars, type Period } from '../model/types';
import type { FinCtx } from './context';

export interface PeriodView extends Period {
  end: Ymd;
  weeks: number;
  year: number;
  month: number;
}

/** Số tuần gợi ý cho kỳ bắt đầu ngày `start`: tới Thứ Hai gần ngày 5 của tháng sau (4 hoặc 5). */
export function autoWeeks(start: Ymd): number {
  const m = monthForStart(start);
  const [ny, nm] = nextMonth(m.year, m.month);
  return Math.min(5, Math.max(4, Math.round(diffDays(start, monday5(ny, nm)) / 7)));
}

export function periods(ctx: FinCtx): Period[] {
  return ctx.store
    .all<Period>('periods')
    .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
}

/** Danh sách kỳ đã sắp xếp, kèm ngày kết thúc. */
export function periodList(ctx: FinCtx): PeriodView[] {
  const ps = periods(ctx);
  return ps.map((p, i) => {
    const next = ps[i + 1];
    const weeks = p.weeks || autoWeeks(p.start);
    const end = next ? addDays(next.start, -1) : addDays(p.start, 7 * weeks - 1);
    return {
      ...p,
      end,
      weeks: next ? Math.max(1, Math.round(diffDays(p.start, next.start) / 7)) : weeks,
      year: +p.id.slice(0, 4),
      month: +p.id.slice(5, 7),
    };
  });
}

const fail = (code: string, msg?: string): never => {
  throw new AppError(`finance.${code}`, msg);
};

const jarsOf = (base: Jars, over?: Partial<Jars>): Jars => {
  const out = { ...base };
  if (over) for (const k of Object.keys(over) as (keyof Jars)[]) out[k] = over[k] ?? null;
  return out;
};

/** Thêm hoặc sửa một kỳ. Trường không có thì giữ như cũ; `auto` mặc định false. */
export async function savePeriod(
  ctx: FinCtx,
  p: {
    id: string;
    start?: Ymd;
    weeks?: number | null;
    open?: Partial<Jars>;
    alloc?: Partial<Jars>;
    note?: string;
    auto?: boolean;
  },
): Promise<Period> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(p.id)) fail('bad_period', p.id);
  const old = ctx.store.get<Period>('periods', p.id);
  const start = p.start ?? old?.start;
  if (!start || !isYmd(start)) fail('bad_date', String(start));
  const clash = periods(ctx).find((x) => x.id !== p.id && x.start === start);
  if (clash) fail('dup_start', clash.id);
  const weeks = p.weeks !== undefined ? p.weeks : (old?.weeks ?? null);
  if (weeks != null && !(Number.isInteger(weeks) && weeks >= 1 && weeks <= 6)) {
    fail('bad_weeks', String(weeks));
  }
  return ctx.store.put<Period>('periods', {
    id: p.id,
    start: start!,
    weeks,
    open: jarsOf(old?.open ?? emptyJars(), p.open),
    alloc: jarsOf(old?.alloc ?? emptyJars(), p.alloc),
    note: (p.note !== undefined ? p.note : (old?.note ?? '')).trim().slice(0, NOTE_MAX),
    auto: p.auto ?? false,
    ...(old ? { createdAt: old.createdAt } : {}),
  });
}

/** Tạo sẵn các kỳ còn thiếu tới `today` (cờ `auto`). Trả số kỳ đã tạo. */
export async function ensurePeriods(ctx: FinCtx, today: Ymd): Promise<number> {
  let made = 0;
  let list = periodList(ctx);
  if (!list.length) {
    const y = +today.slice(0, 4);
    const m = +today.slice(5, 7);
    let start = monday5(y, m);
    if (today < start) start = monday5(...prevMonth(y, m));
    const mm = monthForStart(start);
    await savePeriod(ctx, {
      id: monthKey(mm.year, mm.month),
      start,
      weeks: autoWeeks(start),
      auto: true,
    });
    made++;
    list = periodList(ctx);
  }
  for (let guard = 0; guard < 60; guard++) {
    const last = list[list.length - 1];
    if (last.end >= today) break;
    const start = addDays(last.end, 1);
    const mm = monthForStart(start);
    let id = monthKey(mm.year, mm.month);
    if (list.some((p) => p.id === id)) id = monthKey(...nextMonth(last.year, last.month));
    await savePeriod(ctx, { id, start, weeks: autoWeeks(start), auto: true });
    made++;
    list = periodList(ctx);
  }
  return made;
}

/** Đặt phân bổ Lọ 1..4 cho tháng `YYYY-MM` (thiếu kỳ thì tạo). Chỉ đổi các lọ có trong `alloc`. */
export async function allocate(
  ctx: FinCtx,
  month: string,
  alloc: Partial<Record<'1' | '2' | '3' | '4', number>>,
): Promise<Period> {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m || +m[2] < 1 || +m[2] > 12) fail('bad_period', month);
  const keys = Object.keys(alloc) as ('1' | '2' | '3' | '4')[];
  if (!keys.length) fail('no_jar');
  for (const k of keys) {
    const v = alloc[k];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) fail('bad_amount', `${k}`);
  }
  if (!ctx.store.get<Period>('periods', month)) {
    const start = monday5(+m![1], +m![2]);
    await savePeriod(ctx, { id: month, start, weeks: autoWeeks(start), auto: true });
  }
  return savePeriod(ctx, { id: month, alloc, auto: false });
}

/**
 * Tạo kỳ bằng tay: bắt đầu Thứ Hai, 1–5 tuần. `carry[k] === false` thì Lọ k không nối số dư kỳ trước
 * (số dư đầu = 0). Kỳ tự tạo trùng ngày bắt đầu nhường chỗ.
 */
export async function createPeriod(
  ctx: FinCtx,
  p: {
    start: Ymd;
    weeks: number;
    year: number;
    month: number;
    carry?: Partial<Record<'1' | '2' | '3' | '5', boolean>>;
  },
): Promise<Period> {
  if (!isYmd(p.start) || dow0(p.start) !== 0) fail('not_monday', p.start);
  if (!Number.isInteger(p.weeks) || p.weeks < 1 || p.weeks > 5) fail('bad_weeks', `${p.weeks}`);
  if (!Number.isInteger(p.year) || !Number.isInteger(p.month) || p.month < 1 || p.month > 12) {
    fail('bad_period', `${p.year}-${p.month}`);
  }
  const id = monthKey(p.year, p.month);
  const old = ctx.store.get<Period>('periods', id);
  if (old && !old.auto) fail('period_exists', id);
  const open: Partial<Jars> = {};
  for (const k of ['1', '2', '3', '5'] as const) open[k] = p.carry?.[k] === false ? 0 : null;
  const yielding = periods(ctx).filter((x) => x.auto && x.id !== id && x.start === p.start);
  if (yielding.length) {
    await ctx.store.batch((tx) => {
      for (const x of yielding) tx.remove('periods', x.id);
    });
  }
  return savePeriod(ctx, { id, start: p.start, weeks: p.weeks, open, auto: false });
}

/** Gợi ý kỳ mới cho màn Đầu tháng, chép `suggest` cũ: sau kỳ thật cuối cùng, hoặc chiếm chỗ kỳ tự tạo đang chạy. */
export function suggestPeriod(
  ctx: FinCtx,
  today: Ymd,
): { start: Ymd; weeks: number; year: number; month: number; id: string; last: string } {
  const list = periodList(ctx);
  const real = list.filter((x) => !x.auto || x.start <= today);
  let start: Ymd;
  let last = '';
  if (real.length) {
    const l = real[real.length - 1];
    start = addDays(l.end, 1);
    last = l.id;
    if (l.auto && l.start <= today) {
      start = l.start;
      last = real.length > 1 ? real[real.length - 2].id : '';
    }
  } else {
    const y = +today.slice(0, 4);
    const m = +today.slice(5, 7);
    start = monday5(y, m);
    if (diffDays(today, start) > 3) start = monday5(...prevMonth(y, m));
  }
  const mm = monthForStart(start);
  return {
    start,
    weeks: autoWeeks(start),
    year: mm.year,
    month: mm.month,
    id: monthKey(mm.year, mm.month),
    last,
  };
}
