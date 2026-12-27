// Lịch chi: tổng chi từng ngày trong kỳ, ngày nào chưa nhập, chi tiết một ngày.
import { addDays, type Ymd } from '../../core/util/date';
import { CATS, r3 } from '../model/schema';
import type { Entry } from '../model/types';
import type { FinCtx } from './context';
import { ledger, pickIndex } from './ledger';

const MEALS: readonly string[] = ['Ăn sáng', 'Ăn trưa', 'Ăn tối'];
/** Nhóm lọc trên lịch: ba bữa ăn gộp thành "Ăn", các mục khác giữ nguyên. */
export const CAL_GROUPS: readonly string[] = ['Ăn', ...CATS.filter((c) => !MEALS.includes(c))];
export const groupOf = (cat: string): string => (MEALS.includes(cat) ? 'Ăn' : cat);

const isSpendCat = (cat: string): boolean => (CATS as readonly string[]).includes(cat);

function spendEntries(ctx: FinCtx, group?: string): Entry[] {
  return ctx.store
    .all<Entry>('entries')
    .filter((e) => isSpendCat(e.cat) && (!group || groupOf(e.cat) === group));
}

export type DayState = 'done' | 'miss' | 'today' | 'future';
export interface CalDay {
  date: Ymd;
  /** Chi ròng trong ngày (nghìn, dương = chi; khoản hoàn trừ đi). */
  spent: number;
  n: number;
  state: DayState;
}

function dayState(date: Ymd, n: number, today: Ymd): DayState {
  if (date > today) return 'future';
  if (n > 0) return 'done';
  return date === today ? 'today' : 'miss';
}

/** Các ngày từ `start` tới `end`; `group` lọc theo một nhóm của `CAL_GROUPS`. */
export function calendar(ctx: FinCtx, start: Ymd, end: Ymd, today: Ymd, group?: string): CalDay[] {
  const by = new Map<Ymd, { spent: number; n: number }>();
  for (const e of spendEntries(ctx, group)) {
    if (e.date < start || e.date > end) continue;
    const d = by.get(e.date) ?? { spent: 0, n: 0 };
    d.spent -= e.amount;
    d.n++;
    by.set(e.date, d);
  }
  const out: CalDay[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const v = by.get(d) ?? { spent: 0, n: 0 };
    out.push({ date: d, spent: r3(v.spent), n: v.n, state: dayState(d, v.n, today) });
  }
  return out;
}

export interface DayGroup {
  group: string;
  total: number;
  items: Entry[];
}

/** Các khoản chi của một ngày, nhóm như hàng lọc, nhóm nhiều tiền trước. */
export function dayEntries(ctx: FinCtx, date: Ymd): DayGroup[] {
  const map = new Map<string, DayGroup>();
  for (const e of spendEntries(ctx)) {
    if (e.date !== date) continue;
    const g = groupOf(e.cat);
    const row = map.get(g) ?? { group: g, total: 0, items: [] };
    row.total = r3(row.total - e.amount);
    row.items.push(e);
    map.set(g, row);
  }
  const order = (c: string): number => CATS.indexOf(c as (typeof CATS)[number]);
  for (const g of map.values())
    g.items.sort((a, b) => order(a.cat) - order(b.cat) || (a.at < b.at ? -1 : 1));
  return [...map.values()].sort((a, b) => b.total - a.total);
}

export interface EntryStatus {
  /** Ngày gần nhất (không sau hôm nay) có khoản chi. */
  last: Ymd | null;
  /** Các ngày đã qua của kỳ hiện tại (trước hôm nay) chưa có khoản chi nào. */
  missing: Ymd[];
}

export function entryStatus(ctx: FinCtx, today: Ymd): EntryStatus {
  let last: Ymd | null = null;
  for (const e of spendEntries(ctx)) if (e.date <= today && (!last || e.date > last)) last = e.date;
  const rows = ledger(ctx);
  const i = pickIndex(rows, today);
  const p = i >= 0 ? rows[i].p : null;
  const missing =
    p && p.start <= today
      ? calendar(ctx, p.start, p.end, today)
          .filter((d) => d.state === 'miss')
          .map((d) => d.date)
      : [];
  return { last, missing };
}
