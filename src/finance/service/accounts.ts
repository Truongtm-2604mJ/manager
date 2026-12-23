// Số dư tài khoản = số gốc đặt tay + các khoản GHI SAU lúc đặt (theo `at`, không theo ngày chi), như app cũ.
import { AppError } from '../../core/errors';
import { nowIso } from '../../core/util/date';
import { ACCOUNTS, isAcct, r3, type Acct } from '../model/schema';
import type { Account, Entry } from '../model/types';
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
  return ACCOUNTS.map((id) => {
    const a = ctx.store.get<Account>('accounts', id);
    const has = !!a && a.base != null && !!a.since;
    if (!has) return { id, set: false, base: null, move: null, value: null, since: null };
    const t0 = Date.parse(a.since!);
    let move = 0;
    for (const e of entries) if (e.acct === id && Date.parse(e.at) > t0) move += e.amount;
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
