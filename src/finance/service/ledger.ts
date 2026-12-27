// Sổ lọ theo kỳ: thu, chi theo mục, số dư từng lọ (đầu kỳ + phân bổ − đã chi). Chép đúng `ledger` cũ.
import { diffDays, type Ymd } from '../../core/util/date';
import { INCOME, JARMAP, JARS, JAR_KEYS, r3, type JarKey } from '../model/schema';
import type { Entry, FundRow, JarId } from '../model/types';
import { accountValues, type AccountValue } from './accounts';
import type { FinCtx } from './context';
import { periodList, type PeriodView } from './periods';

/** Thứ tự mục trong thống kê (như trang Tổng quan cũ). */
export const OV_CATS = [
  'Ăn sáng',
  'Ăn trưa',
  'Ăn tối',
  'Nhà',
  'Nước',
  'Cầu lông',
  'TD',
  'GD',
  'Mua sắm',
  'Giải trí',
  'Hiếu hỉ',
  'Linh tinh',
  'Chênh lệch',
] as const;

export type JarNums = Record<JarKey, number>;

export interface LedgerRow {
  p: PeriodView;
  thu: number;
  chi: number;
  spentCat: Record<string, number>;
  items: Record<string, Entry[]>;
  spent: JarNums;
  open: JarNums;
  alloc: JarNums;
  close: JarNums;
  /** Dòng quỹ gắn lọ trong kỳ: + rút về lọ, − lấy từ lọ gửi vào quỹ. */
  fund: JarNums;
  days: number;
}

const jid = (k: JarKey): JarId => String(k) as JarId;
const zeros = (): JarNums => ({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });

export function ledger(ctx: FinCtx): LedgerRow[] {
  const list = periodList(ctx);
  const entries = ctx.store
    .all<Entry>('entries')
    .sort((a, b) =>
      a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.at < b.at ? -1 : a.at > b.at ? 1 : 0,
    );
  const fundRows = ctx.store.all<FundRow>('fundRows').filter((r) => r.jar != null);
  const out: LedgerRow[] = [];
  let prevClose: JarNums | null = null;
  for (const p of list) {
    const thu = r3(
      entries
        .filter((e) => e.cat === INCOME && e.date.slice(0, 7) === p.id)
        .reduce((s, e) => s + e.amount, 0),
    );
    const spentCat: Record<string, number> = {};
    const items: Record<string, Entry[]> = {};
    for (const c of OV_CATS) {
      spentCat[c] = 0;
      items[c] = [];
    }
    for (const e of entries) {
      if (e.date < p.start || e.date > p.end || !(e.cat in JARMAP)) continue;
      spentCat[e.cat] = r3(spentCat[e.cat] - e.amount);
      items[e.cat].push(e);
    }
    const spent = zeros();
    for (const c of Object.keys(spentCat)) spent[JARMAP[c]] = r3(spent[JARMAP[c]] + spentCat[c]);
    const open = zeros();
    const alloc = zeros();
    const close = zeros();
    for (const k of JAR_KEYS) {
      const o = p.open[jid(k)];
      open[k] = o != null ? o : prevClose ? prevClose[k] : 0;
    }
    for (const k of [1, 2, 3, 4] as const) alloc[k] = p.alloc[jid(k)] ?? 0;
    const anySet = ([1, 2, 3, 4] as const).some((k) => p.alloc[jid(k)] != null);
    const a5 = p.alloc['5'];
    alloc[5] =
      a5 != null ? a5 : anySet && thu ? r3(thu - alloc[1] - alloc[2] - alloc[3] - alloc[4]) : 0;
    const fund = zeros();
    for (const r of fundRows) {
      if (r.date < p.start || r.date > p.end || !JAR_KEYS.includes(r.jar as JarKey)) continue;
      const k = r.jar as JarKey;
      fund[k] = r3(fund[k] - r.amount);
    }
    for (const k of JAR_KEYS) close[k] = r3(open[k] + alloc[k] - spent[k] + fund[k]);
    const chi = r3(OV_CATS.reduce((s, c) => s + spentCat[c], 0));
    out.push({
      p,
      thu,
      chi,
      spentCat,
      items,
      spent,
      open,
      alloc,
      close,
      fund,
      days: diffDays(p.start, p.end) + 1,
    });
    prevClose = close;
  }
  return out;
}

/** Kỳ "hiện tại": kỳ cuối có ngày bắt đầu ≤ hôm nay; chưa tới kỳ nào thì kỳ đầu. */
export function pickIndex(rows: LedgerRow[], today: Ymd): number {
  let i = -1;
  rows.forEach((r, k) => {
    if (r.p.start <= today) i = k;
  });
  return i < 0 ? (rows.length ? 0 : -1) : i;
}

export interface JarBalance {
  k: JarKey;
  name: string;
  value: number;
  start: number;
  alloc: number;
}

export interface Balances {
  period: PeriodView;
  /** Tuần thứ mấy của kỳ (1..weeks). */
  week: number;
  jars: JarBalance[];
  lo4: number;
  accounts: AccountValue[];
}

export function balances(ctx: FinCtx, today: Ymd): Balances | null {
  const rows = ledger(ctx);
  const i = pickIndex(rows, today);
  if (i < 0) return null;
  const r = rows[i];
  const week = Math.min(r.p.weeks, Math.max(1, Math.floor(diffDays(r.p.start, today) / 7) + 1));
  const jars = ([1, 2, 3, 5] as const).map((k) => ({
    k,
    name: JARS[k - 1].name,
    value: r.close[k],
    start: r.open[k],
    alloc: r.alloc[k],
  }));
  return { period: r.p, week, jars, lo4: r.close[4], accounts: accountValues(ctx) };
}
