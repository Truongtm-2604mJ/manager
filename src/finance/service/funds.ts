// Quỹ riêng: không tính vào lọ. Số dư = tổng các dòng (+ vào, − ra). Như app cũ.
import { AppError } from '../../core/errors';
import { isYmd, nowIso, todayYmd, type Ymd } from '../../core/util/date';
import { newId } from '../../core/util/id';
import { JAR_KEYS, NOTE_MAX, isAcct, r3, type Acct, type JarKey } from '../model/schema';
import type { Fund, FundRow } from '../model/types';
import type { FinCtx } from './context';

const fail = (code: string, msg?: string): never => {
  throw new AppError(`finance.${code}`, msg);
};
export const FUND_NAME_MAX = 40;
export const INITIAL_NOTE = 'Số dư ban đầu';

const byDateAt = (a: FundRow, b: FundRow): number =>
  a.date !== b.date
    ? a.date < b.date
      ? -1
      : 1
    : a.at !== b.at
      ? a.at < b.at
        ? -1
        : 1
      : a.id < b.id
        ? -1
        : 1;

export function fundBalance(ctx: FinCtx, fundId: string): number {
  return r3(
    ctx.store
      .all<FundRow>('fundRows')
      .filter((r) => r.fundId === fundId)
      .reduce((s, r) => s + r.amount, 0),
  );
}

export function funds(ctx: FinCtx): (Fund & { balance: number })[] {
  return ctx.store
    .all<Fund>('funds')
    .sort((a, b) => a.name.localeCompare(b.name, 'vi'))
    .map((f) => ({ ...f, balance: fundBalance(ctx, f.id) }));
}

export async function createFund(ctx: FinCtx, name: string, initial?: number): Promise<Fund> {
  const n = name.trim().replace(/\s+/g, ' ').slice(0, FUND_NAME_MAX);
  if (!n) fail('bad_name');
  const low = n.toLowerCase();
  if (ctx.store.all<Fund>('funds').some((f) => f.name.toLowerCase() === low)) fail('dup_fund', n);
  if (initial != null && !(Number.isFinite(initial) && initial >= 0)) fail('bad_amount');
  const id = newId('q');
  const at = nowIso(ctx.now());
  await ctx.store.batch((tx) => {
    tx.put<Fund>('funds', { id, name: n, note: '' });
    if (initial && initial > 0) {
      tx.put<FundRow>('fundRows', {
        id: newId('qg'),
        fundId: id,
        date: todayYmd(ctx.now()),
        note: INITIAL_NOTE,
        amount: r3(initial),
        at,
      });
    }
  });
  return ctx.store.get<Fund>('funds', id)!;
}

export async function addFundRow(
  ctx: FinCtx,
  fundId: string,
  r: {
    kind: 'in' | 'out';
    amount: number;
    date: Ymd;
    note?: string;
    acct?: Acct | null;
    jar?: JarKey | null;
  },
): Promise<FundRow> {
  if (!ctx.store.get<Fund>('funds', fundId)) fail('not_found', fundId);
  if (!(typeof r.amount === 'number' && Number.isFinite(r.amount) && r.amount > 0)) {
    fail('bad_amount');
  }
  if (!isYmd(r.date)) fail('bad_date', r.date);
  if (r.acct != null && !isAcct(r.acct)) fail('bad_acct', String(r.acct));
  if (r.jar != null && !JAR_KEYS.includes(r.jar)) fail('bad_jar', String(r.jar));
  const amount = r3(r.amount);
  return ctx.store.put<FundRow>('fundRows', {
    id: newId('qg'),
    fundId,
    date: r.date,
    note: String(r.note ?? '')
      .trim()
      .slice(0, NOTE_MAX),
    amount: r.kind === 'in' ? amount : -amount,
    at: nowIso(ctx.now()),
    acct: r.acct ?? null,
    jar: r.jar ?? null,
  });
}

/** Tài khoản và lọ của dòng cùng loại (vào/ra) ghi gần nhất trong quỹ: làm mặc định cho form. */
export function fundLinks(
  ctx: FinCtx,
  fundId: string,
  kind: 'in' | 'out',
): { acct: Acct | null; jar: JarKey | null } {
  const last = ctx.store
    .all<FundRow>('fundRows')
    .filter(
      (r) =>
        r.fundId === fundId &&
        r.note !== INITIAL_NOTE &&
        (kind === 'in' ? r.amount > 0 : r.amount < 0),
    )
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))[0];
  const jar = last?.jar;
  return {
    acct: last?.acct && isAcct(last.acct) ? last.acct : null,
    jar: jar != null && JAR_KEYS.includes(jar as JarKey) ? (jar as JarKey) : null,
  };
}

/** Tổng vào quỹ và rút từ quỹ (cả hai dương) có ngày trong [start, end]; bỏ dòng số dư ban đầu. */
export function fundFlow(ctx: FinCtx, start: Ymd, end: Ymd): { in: number; out: number } {
  let inn = 0;
  let out = 0;
  for (const r of ctx.store.all<FundRow>('fundRows')) {
    if (r.date < start || r.date > end || r.note === INITIAL_NOTE) continue;
    if (r.amount > 0) inn += r.amount;
    else out -= r.amount;
  }
  return { in: r3(inn), out: r3(out) };
}

/** Các dòng của quỹ, mới nhất trước, kèm số dư sau dòng đó. */
export function fundRows(ctx: FinCtx, fundId: string): { row: FundRow; balance: number }[] {
  let bal = 0;
  return ctx.store
    .all<FundRow>('fundRows')
    .filter((r) => r.fundId === fundId)
    .sort(byDateAt)
    .map((row) => ({ row, balance: (bal = r3(bal + row.amount)) }))
    .reverse();
}

export async function removeFundRow(ctx: FinCtx, id: string): Promise<void> {
  if (!ctx.store.get('fundRows', id)) fail('not_found', id);
  await ctx.store.trash('fundRows', id);
}

export async function restoreFundRow(ctx: FinCtx, id: string): Promise<void> {
  if (ctx.store.get('fundRows', id, { includeTrashed: true }))
    await ctx.store.restore('fundRows', id);
}
