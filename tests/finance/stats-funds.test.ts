import { describe, expect, it } from 'vitest';
import {
  addEntry,
  addFundRow,
  addSalary,
  allocate,
  balances,
  createFund,
  createPeriod,
  fundBalance,
  fundRows,
  funds,
  periodStats,
  removeFundRow,
  restoreFundRow,
  savePeriod,
  suggestPeriod,
  trend,
} from '../../src/finance/service';
import type { Entry, Period } from '../../src/finance/model/types';
import { finCtx } from '../helpers/finance';

const TODAY = '2026-12-15';

describe('FIN đợt 2 service', () => {
  it('FIN-STAT kỳ hiện tại, kỳ trước, trung bình/ngày theo ngày đã qua', async () => {
    const ctx = await finCtx();
    await savePeriod(ctx, { id: '2026-11', start: '2026-11-02' });
    await addEntry(ctx, { kind: 'spend', cat: 'Nhà', amount: 300, date: '2026-11-10' });
    await addEntry(ctx, { kind: 'spend', cat: 'Nhà', amount: 90, date: '2026-12-08' });
    await addEntry(ctx, { kind: 'spend', cat: 'TD', amount: 45, date: '2026-12-09' });
    await addEntry(ctx, { kind: 'income', amount: 15000, date: '2026-12-05' });
    const s = periodStats(ctx, TODAY)!;
    expect(s.row.p.id).toBe('2026-12');
    expect(s.prev?.p.id).toBe('2026-11');
    expect(s.daysUsed).toBe(9);
    expect(s.avgPerDay).toBe(15);
    expect(s.cats.find((c) => c.name === 'Nhà')).toMatchObject({ now: 90, prev: 300 });
    expect(s.choices.map((c) => c.id)).toEqual(['2026-12', '2026-11']);
    const old = periodStats(ctx, TODAY, '2026-11')!;
    expect(old.daysUsed).toBe(old.row.days);
    expect(old.prev).toBeNull();
    expect(trend(ctx, TODAY).map((p) => [p.id, p.thu, p.chi])).toEqual([
      ['2026-11', 0, 300],
      ['2026-12', 15000, 135],
    ]);
  });

  it('FIN-STAT chưa có kỳ thì null, không lỗi', async () => {
    const ctx = await finCtx();
    expect(periodStats(ctx, TODAY)).toBeNull();
    expect(trend(ctx, TODAY)).toEqual([]);
  });

  it('FIN-MONTH tạo kỳ trùng kỳ đặt tay bị từ chối; chia lọ để trống giữ số cũ', async () => {
    const ctx = await finCtx();
    await createPeriod(ctx, { start: '2027-01-04', weeks: 5, year: 2027, month: 1 });
    await expect(
      createPeriod(ctx, { start: '2027-01-04', weeks: 4, year: 2027, month: 1 }),
    ).rejects.toMatchObject({ code: 'finance.period_exists' });
    expect(ctx.store.get<Period>('periods', '2027-01')?.weeks).toBe(5);
    await addSalary(ctx, '2027-01', 20000, 'Lương 1');
    await allocate(ctx, '2027-01', { '1': 6000, '2': 2000, '3': 1000, '4': 3000 });
    await allocate(ctx, '2027-01', { '2': 2500 });
    const p = ctx.store.get<Period>('periods', '2027-01')!;
    expect(p.alloc).toMatchObject({ '1': 6000, '2': 2500, '3': 1000, '4': 3000 });
    const b = balances(ctx, '2027-01-10')!;
    expect(b.jars.find((j) => j.k === 5)?.alloc).toBe(7500);
  });

  it('FIN-MONTH lương: ngày 01 với tháng khác, hôm nay với tháng này; thiếu loại bị từ chối', async () => {
    const ctx = await finCtx();
    const a = await addSalary(ctx, '2026-11', 100, 'Thưởng');
    const b = await addSalary(ctx, '2026-12', 200, 'Lương 1');
    expect([a.date, a.note, a.acct, a.amount]).toEqual(['2026-11-01', 'Thưởng', 'VTM', 100]);
    expect(b.date).toBe(TODAY);
    await expect(addSalary(ctx, '2026-12', 5, ' ')).rejects.toMatchObject({
      code: 'finance.no_label',
    });
    expect(ctx.store.all<Entry>('entries')).toHaveLength(2);
  });

  it('FIN-MONTH gợi ý kỳ sau kỳ thật cuối; chiếm chỗ kỳ tự tạo đang chạy', async () => {
    const ctx = await finCtx();
    expect(suggestPeriod(ctx, TODAY)).toMatchObject({ start: '2026-12-07', id: '2026-12' });
    await addEntry(ctx, { kind: 'spend', cat: 'Nhà', amount: 1, date: TODAY });
    expect(suggestPeriod(ctx, TODAY)).toMatchObject({ start: '2026-12-07', id: '2026-12' });
    await createPeriod(ctx, { start: '2026-12-07', weeks: 4, year: 2026, month: 12 });
    expect(suggestPeriod(ctx, TODAY)).toMatchObject({
      start: '2027-01-04',
      weeks: 5,
      id: '2027-01',
      last: '2026-12',
    });
  });

  it('FIN-FUND tạo quỹ có số dư ban đầu, trùng tên bị từ chối, xóa dòng rồi hoàn tác', async () => {
    const ctx = await finCtx();
    const f = await createFund(ctx, '  Du   lịch ', 500);
    expect(f.name).toBe('Du lịch');
    await expect(createFund(ctx, 'du LỊCH')).rejects.toMatchObject({ code: 'finance.dup_fund' });
    await expect(createFund(ctx, '   ')).rejects.toMatchObject({ code: 'finance.bad_name' });
    const r = await addFundRow(ctx, f.id, { kind: 'out', amount: 120, date: TODAY, note: 'vé' });
    await addFundRow(ctx, f.id, { kind: 'in', amount: 50, date: TODAY });
    await expect(
      addFundRow(ctx, f.id, { kind: 'in', amount: 0, date: TODAY }),
    ).rejects.toMatchObject({ code: 'finance.bad_amount' });
    expect(fundBalance(ctx, f.id)).toBe(430);
    expect(fundRows(ctx, f.id).map((x) => [x.row.amount, x.balance])).toEqual([
      [50, 430],
      [-120, 380],
      [500, 500],
    ]);
    await removeFundRow(ctx, r.id);
    expect(funds(ctx)[0].balance).toBe(550);
    await restoreFundRow(ctx, r.id);
    expect(funds(ctx)[0].balance).toBe(430);
  });
});
