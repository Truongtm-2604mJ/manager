// Số dư tài khoản = số gốc đặt tay + các khoản GHI SAU lúc đặt (theo `at`, không theo ngày chi), như app cũ;
// cộng thêm các dòng quỹ gắn tài khoản (vào quỹ trừ, rút ra cộng).
import { AppError } from '../../core/errors';
import { nowIso } from '../../core/util/date';
import { ACCOUNTS, isAcct, r3, type Acct } from '../model/schema';
import type { Account, Entry, FundRow } from '../model/types';
import type { FinCtx } from './context';

export interface AccountValue {
  id: Acct;
  set: boolean;
  base: number | null;
  move: number | null;
  value: number | null;
  since: string | null;
}

export function accountValues(ctx: FinCtx): AccountValue[] {
  const entries = ctx.store.all<Entry>('entries');
  const rows = ctx.store.all<FundRow>('fundRows');
  return ACCOUNTS.map((id) => {
    const a = ctx.store.get<Account>('accounts', id);
    const has = !!a && a.base != null && !!a.since;
    if (!has) return { id, set: false, base: null, move: null, value: null, since: null };
    const t0 = Date.parse(a.since!);
    let move = 0;
    for (const e of entries) if (e.acct === id && Date.parse(e.at) > t0) move += e.amount;
    // Vào quỹ thì tiền rời tài khoản, rút ra thì quay về.
    for (const r of rows) if (r.acct === id && Date.parse(r.at) > t0) move -= r.amount;
    return {
      id,
      set: true,
      base: a.base,
      move: r3(move),
      value: r3(a.base! + move),
      since: a.since,
    };
  });
}

/** Đặt số dư gốc; `since` mặc định là bây giờ. `base = null` để bỏ. */
export async function setAccount(
  ctx: FinCtx,
  id: string,
  base: number | null,
  since?: string,
): Promise<void> {
  if (!isAcct(id)) throw new AppError('finance.bad_acct', id);
  if (base != null && !Number.isFinite(base))
    throw new AppError('finance.bad_amount', String(base));
  await ctx.store.put<Account>('accounts', {
    id,
    base: base == null ? null : r3(base),
    since: base == null ? null : (since ?? nowIso(ctx.now())),
  });
}
