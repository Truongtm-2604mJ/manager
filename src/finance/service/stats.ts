// Số liệu cho tab Thống kê và thẻ "Chi kỳ này" (như `overview`, `detail`, `trend` cũ).
import { diffDays, type Ymd } from '../../core/util/date';
import { JAR_KEYS, r3, type JarKey } from '../model/schema';
import type { Entry } from '../model/types';
import type { FinCtx } from './context';
import { OV_CATS, ledger, pickIndex, type LedgerRow } from './ledger';

export interface CatStat {
  name: string;
  now: number;
  prev: number | null;
  items: Entry[];
}

export interface PeriodStats {
  row: LedgerRow;
  prev: LedgerRow | null;
  /** Các kỳ chọn được (đã bắt đầu, hoặc kỳ đang chọn), mới nhất trước. */
  choices: { id: string; start: Ymd; end: Ymd }[];
  /** Số ngày đã qua của kỳ (kỳ đã hết thì cả kỳ), ít nhất 1. */
  daysUsed: number;
  avgPerDay: number;
  cats: CatStat[];
  jars: { k: JarKey; alloc: number; spent: number }[];
}

export function periodStats(ctx: FinCtx, today: Ymd, id?: string): PeriodStats | null {
  const rows = ledger(ctx);
  let i = id ? rows.findIndex((r) => r.p.id === id) : -1;
  if (i < 0) i = pickIndex(rows, today);
  if (i < 0) return null;
  const row = rows[i];
  const prev = i > 0 ? rows[i - 1] : null;
  const daysUsed = Math.max(1, Math.min(row.days, diffDays(row.p.start, today) + 1));
  return {
    row,
    prev,
    choices: rows
      .filter((r) => r.p.start <= today || r === row)
      .reverse()
      .map((r) => ({ id: r.p.id, start: r.p.start, end: r.p.end })),
    daysUsed,
    avgPerDay: r3(row.chi / daysUsed),
    cats: OV_CATS.map((c) => ({
      name: c,
      now: row.spentCat[c],
      prev: prev ? prev.spentCat[c] : null,
      items: row.items[c],
    })),
    jars: JAR_KEYS.map((k) => ({ k, alloc: row.alloc[k], spent: row.spent[k] })),
  };
}

export interface TrendPoint {
  id: string;
  thu: number;
  chi: number;
  /** Phân bổ vào Lọ 4 DH trong kỳ. */
  dh: number;
  /** Số dư Lọ 4 DH cuối kỳ. */
  dhClose: number;
}

/** Các kỳ đã bắt đầu, tối đa `n` kỳ gần nhất (n ≤ 0: tất cả). */
export function trend(ctx: FinCtx, today: Ymd, n = 12): TrendPoint[] {
  const rows = ledger(ctx).filter((r) => r.p.start <= today);
  return (n > 0 ? rows.slice(-n) : rows).map((r) => ({
    id: r.p.id,
    thu: r.thu,
    chi: r.chi,
    dh: r.alloc[4],
    dhClose: r.close[4],
  }));
}
