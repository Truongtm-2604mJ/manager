// Ghi, sửa, xóa khoản thu chi. Sửa giữ nguyên `id`, `at`, `src` (số dư tài khoản tính theo `at`).
import { AppError } from '../../core/errors';
import { isYmd, nowIso, todayYmd, type Ymd } from '../../core/util/date';
import { newId } from '../../core/util/id';
import {
  ADJUST,
  CATS,
  INCOME,
  NOTE_MAX,
  TRANSFER,
  defAcct,
  isAcct,
  r3,
  type Acct,
} from '../model/schema';
import type { Entry } from '../model/types';
import { accountValues } from './accounts';
import type { FinCtx } from './context';
import { ensurePeriods } from './periods';

const fail = (code: string, msg?: string): never => {
  throw new AppError(`finance.${code}`, msg);
};
// Chênh lệch chỉ tạo từ Đối chiếu, nhưng sửa được như một khoản chi.
const SPEND: readonly string[] = [...CATS, ADJUST];
const cleanNote = (s: string | undefined): string =>
  String(s ?? '')
    .trim()
    .slice(0, NOTE_MAX);
const positive = (n: unknown): number => {
  const v = Number(n);
  if (typeof n !== 'number' || !Number.isFinite(v) || v <= 0) fail('bad_amount', String(n));
  return r3(v);
};
const checkDate = (d: string): Ymd => (isYmd(d) ? d : fail('bad_date', d));
const acctOr = (a: string | undefined, cat: string): Acct => {
  if (a === undefined || a === '') return defAcct(cat);
  return isAcct(a) ? a : fail('bad_acct', a);
};
const BASE_RE = /^[A-Za-z0-9_-]{2,70}$/;
const ID_OK = /^[A-Za-z0-9_#-]{2,80}$/;
const today = (ctx: FinCtx): Ymd => todayYmd(ctx.now());
const exists = (ctx: FinCtx, id: string): boolean =>
  !!ctx.store.get('entries', id, { includeTrashed: true });

export interface EntryInput {
  kind: 'spend' | 'income';
  cat?: string;
  amount: number;
  date: Ymd;
  note?: string;
  acct?: string;
  id?: string;
}

export async function addEntry(ctx: FinCtx, e: EntryInput): Promise<Entry> {
  const amount = positive(e.amount);
  const cat = e.kind === 'income' ? INCOME : String(e.cat ?? '');
  if (e.kind === 'spend' && !SPEND.includes(cat)) fail('bad_cat', cat);
  const date = checkDate(e.date);
  const given = e.id && ID_OK.test(e.id) ? e.id : null;
  if (given) {
    const old = ctx.store.get<Entry>('entries', given, { includeTrashed: true });
    if (old) return old;
  }
  const rec = await ctx.store.put<Entry>('entries', {
    id: given ?? newId('k'),
    date,
    cat,
    amount: e.kind === 'income' ? amount : -amount,
    note: cleanNote(e.note),
    acct: acctOr(e.acct, cat),
    src: 'app',
    at: nowIso(ctx.now()),
  });
  const t = today(ctx);
  await ensurePeriods(ctx, date > t ? date : t);
  return rec;
}

export interface TransferInput {
  from: string;
  to: string;
  amount: number;
  date: Ymd;
  note?: string;
  id?: string;
}

/** Chuyển khoản: hai dòng `X#a` (trừ ở tk đi), `X#b` (cộng ở tk đến), cùng `at`. Trả mã gốc `X`. */
export async function addTransfer(ctx: FinCtx, t: TransferInput): Promise<string> {
  const amount = positive(t.amount);
  if (!isAcct(t.from) || !isAcct(t.to) || t.from === t.to) fail('bad_acct', `${t.from}>${t.to}`);
  const from = t.from as Acct;
  const to = t.to as Acct;
  const date = checkDate(t.date);
  const base = t.id && BASE_RE.test(t.id) ? t.id : newId('ck');
  if (exists(ctx, `${base}#a`)) return base;
  const at = nowIso(ctx.now());
  const note = cleanNote(t.note) || `${from} → ${to}`;
  await ctx.store.batch((tx) => {
    const row = { date, cat: TRANSFER, note, src: 'app', at };
    tx.put<Entry>('entries', { ...row, id: `${base}#a`, amount: -amount, acct: from });
    tx.put<Entry>('entries', { ...row, id: `${base}#b`, amount, acct: to });
  });
  return base;
}

const mustGet = (ctx: FinCtx, id: string): Entry =>
  ctx.store.get<Entry>('entries', id) ?? fail('not_found', id);

export async function updateEntry(
  ctx: FinCtx,
  id: string,
  patch: { date?: Ymd; cat?: string; amount?: number; note?: string; acct?: string },
): Promise<Entry> {
  const old = mustGet(ctx, id);
  if (old.cat === TRANSFER) fail('kind_change', id);
  const cat = patch.cat ?? old.cat;
  const income = old.cat === INCOME;
  if (income ? cat !== INCOME : !SPEND.includes(cat)) fail('kind_change', cat);
  const amount = patch.amount !== undefined ? positive(patch.amount) : Math.abs(old.amount);
  const date = patch.date !== undefined ? checkDate(patch.date) : old.date;
  const rec = await ctx.store.put<Entry>('entries', {
    ...old,
    date,
    cat,
    amount: old.amount < 0 ? -amount : amount,
    note: patch.note !== undefined ? cleanNote(patch.note) : old.note,
    acct: patch.acct !== undefined ? acctOr(patch.acct, cat) : old.acct,
  });
  const t = today(ctx);
  await ensurePeriods(ctx, date > t ? date : t);
  return rec;
}

export async function updateTransfer(
  ctx: FinCtx,
  base: string,
  patch: { from?: string; to?: string; amount?: number; date?: Ymd; note?: string },
): Promise<void> {
  const a = mustGet(ctx, `${base}#a`);
  const b = mustGet(ctx, `${base}#b`);
  const from = patch.from ?? a.acct;
  const to = patch.to ?? b.acct;
  if (!isAcct(from) || !isAcct(to) || from === to) fail('bad_acct', `${from}>${to}`);
  const amount = patch.amount !== undefined ? positive(patch.amount) : Math.abs(b.amount);
  const date = patch.date !== undefined ? checkDate(patch.date) : a.date;
  // Ghi chú mặc định ("VTM → VCB") đi theo chiều mới; ghi chú tự viết thì giữ.
  const given = patch.note !== undefined ? cleanNote(patch.note) : a.note;
  const note = !given || given === `${a.acct} → ${b.acct}` ? `${from} → ${to}` : given;
  await ctx.store.batch((tx) => {
    tx.put<Entry>('entries', { ...a, date, note, amount: -amount, acct: from as Acct });
    tx.put<Entry>('entries', { ...b, date, note, amount, acct: to as Acct });
  });
}

const pairIds = (e: Entry): string[] => {
  if (e.cat !== TRANSFER || !/#[ab]$/.test(e.id)) return [e.id];
  const base = e.id.slice(0, -2);
  return [`${base}#a`, `${base}#b`];
};

/** Bỏ vào thùng rác; một nửa chuyển khoản thì bỏ cả cặp. Trả các mã đã bỏ (để Hoàn tác). */
export async function removeEntry(ctx: FinCtx, id: string): Promise<string[]> {
  const e = mustGet(ctx, id);
  const ids = pairIds(e).filter((x) => ctx.store.get('entries', x));
  await ctx.store.batch((tx) => {
    for (const x of ids) tx.trash('entries', x);
  });
  return ids;
}

export async function restoreEntries(ctx: FinCtx, ids: string[]): Promise<void> {
  const live = ids.filter((x) => ctx.store.get('entries', x, { includeTrashed: true }));
  await ctx.store.batch((tx) => {
    for (const x of live) tx.restore('entries', x);
  });
}

export type RecentRow =
  | { kind: 'entry'; entry: Entry }
  | {
      kind: 'transfer';
      id: string;
      from: Acct;
      to: Acct;
      amount: number;
      date: Ymd;
      note: string;
      at: string;
    };

const desc = (x: string, y: string): number => (x < y ? 1 : x > y ? -1 : 0);

/** Các khoản ghi gần nhất (theo lúc ghi); cặp chuyển khoản gộp thành một dòng. */
export function recentEntries(ctx: FinCtx, limit = 30): RecentRow[] {
  const all = ctx.store.all<Entry>('entries');
  const byId = new Map(all.map((e) => [e.id, e]));
  all.sort((a, b) => desc(a.at, b.at) || desc(a.date, b.date) || desc(a.id, b.id));
  const out: RecentRow[] = [];
  const seen = new Set<string>();
  for (const e of all) {
    if (out.length >= limit) break;
    if (e.cat === TRANSFER && /#[ab]$/.test(e.id)) {
      const base = e.id.slice(0, -2);
      const a = byId.get(`${base}#a`);
      const b = byId.get(`${base}#b`);
      if (a && b) {
        if (seen.has(base)) continue;
        seen.add(base);
        out.push({
          kind: 'transfer',
          id: base,
          from: a.acct,
          to: b.acct,
          amount: Math.abs(b.amount),
          date: a.date,
          note: a.note,
          at: a.at,
        });
        continue;
      }
    }
    out.push({ kind: 'entry', entry: e });
  }
  return out;
}

/** Loại lương gợi ý, như app cũ. */
export const SALARY_LABELS = ['Lương 1', 'Lương 2', 'Thưởng', 'SXKD', 'Sinh nhật', 'Tết'] as const;

/**
 * Ghi lương vào tháng `YYYY-MM` (thu tính theo tháng dương lịch): ngày = hôm nay nếu là tháng hiện tại,
 * nếu không thì ngày 01. Tài khoản VTM, ghi chú = loại.
 */
export async function addSalary(
  ctx: FinCtx,
  month: string,
  amount: number,
  label: string,
): Promise<Entry> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) fail('bad_period', month);
  const l = label.trim();
  if (!l) fail('no_label');
  const t = today(ctx);
  return addEntry(ctx, {
    kind: 'income',
    amount,
    date: month === t.slice(0, 7) ? t : `${month}-01`,
    note: l,
    acct: 'VTM',
  });
}

export const RECONCILE_NOTE = 'Đối chiếu số dư';

/**
 * Đối chiếu: số dư thật `real` của tài khoản đã đặt số gốc → ghi khoản Chênh lệch = thật − app tính,
 * vào hôm nay. Chênh 0 thì không ghi, trả `null`.
 */
export async function reconcile(ctx: FinCtx, acct: string, real: number): Promise<Entry | null> {
  if (!isAcct(acct)) fail('bad_acct', acct);
  if (typeof real !== 'number' || !Number.isFinite(real)) fail('bad_balance', String(real));
  const cur = accountValues(ctx).find((a) => a.id === acct);
  if (!cur || cur.value == null) fail('acct_not_set', acct);
  const diff = r3(real - cur!.value!);
  if (diff === 0) return null;
  const date = today(ctx);
  const rec = await ctx.store.put<Entry>('entries', {
    id: newId('k'),
    date,
    cat: ADJUST,
    amount: diff,
    note: RECONCILE_NOTE,
    acct: acct as Acct,
    src: 'app',
    at: nowIso(ctx.now()),
  });
  await ensurePeriods(ctx, date);
  return rec;
}
