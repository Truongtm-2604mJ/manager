// So khớp cách tính với app cũ: phát lại các thao tác của bộ mẫu (dữ liệu giả, sinh bằng
// `scripts/finance-fixture.mjs`) qua service v2 và so từng kỳ, từng tài khoản.
import { expect, it } from 'vitest';
import { memoryAdapter } from '../../src/core/storage/memory';
import {
  accountValues,
  addEntry,
  addTransfer,
  allocate,
  createPeriod,
  ledger,
  removeEntry,
  setAccount,
} from '../../src/finance/service';
import type { FinCtx } from '../../src/finance/service/context';
import { FINANCE_STORES, openFinanceStore } from '../../src/finance/store';
import fixture from './fixtures/v1-ledger.json';

const NEW_CATS = ['Mua sắm', 'Giải trí', 'Hiếu hỉ', 'Chênh lệch'];

type Op = { at: string; op: string; args: Record<string, unknown> };
const num = (v: unknown): number => Number(v);

it('FIN-PARITY kỳ, lọ và số dư tài khoản khớp app cũ', async () => {
  let cur = '';
  const now = (): Date => new Date(cur);
  const ctx: FinCtx = {
    store: await openFinanceStore(memoryAdapter(FINANCE_STORES), { now }),
    now,
  };
  for (const { at, op, args: a } of fixture.ops as Op[]) {
    cur = at;
    if (op === 'add') {
      const income = a.cat === 'Lương';
      await addEntry(ctx, {
        kind: income ? 'income' : 'spend',
        cat: income ? undefined : String(a.cat),
        amount: num(a.amount),
        date: String(a.date),
        note: a.note as string | undefined,
        acct: a.acct as string | undefined,
        id: String(a.id),
      });
    } else if (op === 'transfer') {
      await addTransfer(ctx, {
        id: String(a.id),
        from: String(a.from),
        to: String(a.to),
        amount: num(a.amount),
        date: String(a.date),
      });
    } else if (op === 'void') {
      await removeEntry(ctx, String(a.id));
    } else if (op === 'accountSet') {
      if (a.vtm != null) await setAccount(ctx, 'VTM', num(a.vtm));
      if (a.vcb != null) await setAccount(ctx, 'VCB', num(a.vcb));
    } else if (op === 'allocate') {
      const al: Partial<Record<'1' | '2' | '3' | '4', number>> = {};
      for (const [key, k] of [
        ['c', '1'],
        ['e', '2'],
        ['g', '3'],
        ['i', '4'],
      ] as const) {
        if (a[key] != null) al[k] = num(a[key]);
      }
      await allocate(ctx, String(a.month), al);
    } else if (op === 'create') {
      const c = (a.carry ?? {}) as Record<string, boolean>;
      await createPeriod(ctx, {
        start: String(a.start),
        weeks: num(a.weeks),
        year: num(a.year),
        month: num(a.month),
        carry: { '1': c.c, '2': c.e, '3': c.g, '5': c.k },
      });
    } else throw new Error(op);
  }
  const got = ledger(ctx).map((r) => ({
    id: r.p.id,
    start: r.p.start,
    end: r.p.end,
    weeks: r.p.weeks,
    auto: r.p.auto,
    thu: r.thu,
    chi: r.chi,
    // Mục mới của bản 2 (Mua sắm, Giải trí, Hiếu hỉ, Chênh lệch) không có ở app cũ: chỉ so khi khác 0.
    spentCat: Object.fromEntries(
      Object.entries(r.spentCat).filter(([c, v]) => v !== 0 || !NEW_CATS.includes(c)),
    ),
    open: r.open,
    alloc: r.alloc,
    close: r.close,
  }));
  expect(JSON.parse(JSON.stringify(got))).toEqual(fixture.expect.ledger);
  const acc = accountValues(ctx).map(({ id, set, base, move, value }) => ({
    id,
    set,
    base,
    move,
    value,
  }));
  expect(acc).toEqual(fixture.expect.accounts);
});
