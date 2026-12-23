import { describe, expect, it } from 'vitest';
import type { Period } from '../../src/finance/model/types';
import {
  accountValues,
  addEntry,
  addTransfer,
  balances,
  periodList,
  recentEntries,
  removeEntry,
  restoreEntries,
  savePeriod,
  setAccount,
  updateEntry,
  updateTransfer,
} from '../../src/finance/service';
import { finCtx } from '../helpers/finance';

const TODAY = '2026-12-15';

describe('FIN service', () => {
  it('FIN-PERIOD thêm khoản tự tạo kỳ thiếu', async () => {
    const ctx = await finCtx();
    await addEntry(ctx, { kind: 'spend', cat: 'Ăn trưa', amount: 50, date: '2026-12-08' });
    const p = periodList(ctx)[0];
    expect(p).toMatchObject({
      id: '2026-12',
      start: '2026-12-07',
      end: '2027-01-03',
      weeks: 4,
      auto: true,
    });
  });

  it('FIN-LEDGER lọ 5 = thu − lọ 1..4; còn lại = đầu + phân bổ − chi; chuyển khoản không tính chi', async () => {
    const ctx = await finCtx();
    await addEntry(ctx, { kind: 'income', amount: 10000, date: '2026-12-01' });
    await addEntry(ctx, { kind: 'spend', cat: 'Ăn trưa', amount: 50, date: '2026-12-08' });
    await addEntry(ctx, { kind: 'spend', cat: 'TD', amount: 200, date: '2026-12-09' });
    await addTransfer(ctx, { from: 'VTM', to: 'VCB', amount: 1000, date: '2026-12-09' });
    await savePeriod(ctx, { id: '2026-12', alloc: { '1': 3000, '2': 1000, '3': 1000, '4': 2000 } });
    const b = balances(ctx, TODAY)!;
    expect(b.jars.map((j) => j.value)).toEqual([2950, 800, 1000, 3000]);
    expect(b.jars[3].alloc).toBe(3000);
    expect(b.lo4).toBe(2000);
    expect(b.week).toBe(2);
  });

  it('FIN-ACCT số dư tính khoản ghi sau lúc đặt, kể cả khoản đề ngày cũ', async () => {
    const ctx = await finCtx();
    await addEntry(ctx, { kind: 'spend', cat: 'Nhà', amount: 70, date: '2026-12-14' });
    await setAccount(ctx, 'VTM', 500);
    await addEntry(ctx, { kind: 'spend', cat: 'Nước', amount: 20, date: '2026-12-14' });
    const v = accountValues(ctx);
    expect(v[0]).toMatchObject({ id: 'VTM', set: true, value: 480, move: -20 });
    expect(v[1]).toMatchObject({ id: 'VCB', set: false, value: null });
  });

  it('FIN-EDIT sửa khoản giữ at nên số dư tài khoản không đổi', async () => {
    const ctx = await finCtx();
    const e = await addEntry(ctx, { kind: 'spend', cat: 'Nhà', amount: 70, date: '2026-12-14' });
    await setAccount(ctx, 'VTM', 500);
    const u = await updateEntry(ctx, e.id, { amount: 90, date: '2026-12-15', note: 'sửa' });
    expect(u.at).toBe(e.at);
    expect(u.amount).toBe(-90);
    expect(accountValues(ctx)[0].value).toBe(500);
    await expect(updateEntry(ctx, e.id, { cat: 'Lương' })).rejects.toMatchObject({
      code: 'finance.kind_change',
    });
  });

  it('FIN-UNDO xóa nửa chuyển khoản bỏ cả cặp; hoàn tác trả về cả hai', async () => {
    const ctx = await finCtx();
    await setAccount(ctx, 'VCB', 0);
    const base = await addTransfer(ctx, { from: 'VTM', to: 'VCB', amount: 300, date: TODAY });
    expect(accountValues(ctx)[1].value).toBe(300);
    const ids = await removeEntry(ctx, `${base}#a`);
    expect(ids.sort()).toEqual([`${base}#a`, `${base}#b`]);
    expect(ctx.store.all('entries')).toHaveLength(0);
    expect(accountValues(ctx)[1].value).toBe(0);
    await restoreEntries(ctx, ids);
    expect(ctx.store.all('entries')).toHaveLength(2);
    expect(accountValues(ctx)[1].value).toBe(300);
    const rows = recentEntries(ctx);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: 'transfer', from: 'VTM', to: 'VCB', amount: 300 });
    await updateTransfer(ctx, base, { amount: 250, from: 'VCB', to: 'VTM' });
    expect(recentEntries(ctx)[0]).toMatchObject({
      from: 'VCB',
      to: 'VTM',
      amount: 250,
      note: 'VCB → VTM',
    });
    await updateTransfer(ctx, base, { note: 'trả nợ', from: 'VTM', to: 'VCB' });
    expect(recentEntries(ctx)[0]).toMatchObject({ note: 'trả nợ' });
  });

  it('FIN-PERIOD khoản đề ngày tháng sau vẫn có kỳ chứa nó', async () => {
    const ctx = await finCtx();
    await addEntry(ctx, { kind: 'spend', cat: 'GD', amount: 10, date: '2027-02-10' });
    const list = periodList(ctx);
    const p = list.find((x) => x.start <= '2027-02-10' && x.end >= '2027-02-10');
    expect(p?.id).toBe('2027-02');
  });

  it('FIN-ENTRY từ chối số tiền, mục, tài khoản sai; ghi chú cắt ở 200', async () => {
    const ctx = await finCtx();
    for (const amount of [0, -5, NaN]) {
      await expect(
        addEntry(ctx, { kind: 'spend', cat: 'Nhà', amount, date: TODAY }),
      ).rejects.toMatchObject({ code: 'finance.bad_amount' });
    }
    await expect(
      addEntry(ctx, { kind: 'spend', cat: 'Lạ', amount: 5, date: TODAY }),
    ).rejects.toMatchObject({ code: 'finance.bad_cat' });
    await expect(
      addTransfer(ctx, { from: 'VTM', to: 'VTM', amount: 5, date: TODAY }),
    ).rejects.toMatchObject({ code: 'finance.bad_acct' });
    const e = await addEntry(ctx, {
      kind: 'spend',
      cat: 'TD',
      amount: 5,
      date: TODAY,
      note: 'x'.repeat(250),
    });
    expect(e.note).toHaveLength(200);
    expect(e.acct).toBe('VCB');
  });

  it('FIN-PERIOD kỳ trùng ngày bắt đầu bị từ chối', async () => {
    const ctx = await finCtx();
    await savePeriod(ctx, { id: '2026-12', start: '2026-12-07' });
    await expect(savePeriod(ctx, { id: '2027-01', start: '2026-12-07' })).rejects.toMatchObject({
      code: 'finance.dup_start',
    });
    expect(ctx.store.get<Period>('periods', '2026-12')?.auto).toBe(false);
  });
});
