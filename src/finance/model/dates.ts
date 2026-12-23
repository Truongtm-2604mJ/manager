// Ngày của kỳ Chi tiêu, đúng cách app cũ (`ct02/finance/dates.js`).
import { addDays, diffDays, weekday, type Ymd } from '../../core/util/date';

const pad = (n: number): string => (n < 10 ? '0' : '') + n;

/** 0 = Thứ Hai … 6 = Chủ nhật. */
export const dow0 = (d: Ymd): number => weekday(d) - 1;

/** Thứ Hai gần ngày 5 của tháng nhất (hòa thì lấy Thứ Hai trước). */
export function monday5(year: number, month: number): Ymd {
  const d5 = `${year}-${pad(month)}-05`;
  const back = dow0(d5);
  const fwd = (7 - back) % 7;
  return back <= fwd ? addDays(d5, -back) : addDays(d5, fwd);
}

export const monthKey = (y: number, m: number): string => `${y}-${pad(m)}`;
export const nextMonth = (y: number, m: number): [number, number] =>
  m === 12 ? [y + 1, 1] : [y, m + 1];
export const prevMonth = (y: number, m: number): [number, number] =>
  m === 1 ? [y - 1, 12] : [y, m - 1];

/** Tháng có Thứ Hai gần ngày 5 sát ngày `start` nhất. */
export function monthForStart(start: Ymd): { year: number; month: number } {
  const y = +start.slice(0, 4);
  const m = +start.slice(5, 7);
  let best: { year: number; month: number; diff: number } | null = null;
  for (const [yy, mm] of [prevMonth(y, m), [y, m] as [number, number], nextMonth(y, m)]) {
    const diff = Math.abs(diffDays(start, monday5(yy, mm)));
    if (!best || diff < best.diff) best = { year: yy, month: mm, diff };
  }
  return { year: best!.year, month: best!.month };
}

/** `2026-12-07` → `7/12`. */
export const fmtDM = (d: Ymd): string => `${+d.slice(8, 10)}/${+d.slice(5, 7)}`;
