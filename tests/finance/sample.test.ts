import type { BaseRecord } from '../../src/core/storage/types';
import type { Entry, Period } from '../../src/finance/model/types';
import { addEntry, balances, periodStats } from '../../src/finance/service';
import {
  clearFinanceSample,
  hasFinanceSample,
  loadFinanceSample,
} from '../../src/finance/service/sample';
import { funds } from '../../src/finance/service/funds';
import { FINANCE_STORES } from '../../src/finance/store';
import { finCtx } from '../helpers/finance';

const all = (ctx: Awaited<ReturnType<typeof finCtx>>) =>
  FINANCE_STORES.flatMap((s) => ctx.store.all<BaseRecord & { demo?: boolean }>(s));

describe('FIN-SAMPLE dữ liệu mẫu Chi tiêu', () => {
  it('FIN-SAMPLE nạp 4 kỳ tới hôm nay, mọi bản ghi đánh dấu mẫu, không có khoản tương lai', async () => {
    const ctx = await finCtx('2026-12-23T03:00:00Z');
    expect(Number(await loadFinanceSample(ctx))).toBeGreaterThan(200);
    expect(hasFinanceSample(ctx)).toBe(true);
    expect(all(ctx).every((r) => r.demo === true)).toBe(true);
    expect(ctx.store.all<Period>('periods').map((p) => p.id)).toEqual([
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
    ]);
    expect(ctx.store.all<Entry>('entries').every((e) => e.date <= '2026-12-23')).toBe(true);
    const b = balances(ctx, '2026-12-23')!;
    expect(b.period?.id).toBe('2026-12');
    expect(b.accounts.map((a) => a.id)).toEqual(['VTM', 'VCB']);
    const st = periodStats(ctx, '2026-12-23', '2026-11')!;
    expect(st.row.thu).toBe(18000);
    expect(st.row.chi).toBeGreaterThan(1000);
    expect(funds(ctx).map((f) => f.name)).toEqual(['Bố mẹ giữ', 'Cho vay', 'Du lịch']);
  });

  it('FIN-SAMPLE xóa sạch mẫu, giữ khoản thật ghi thêm; đã có dữ liệu thật thì không nạp', async () => {
    const ctx = await finCtx('2026-12-23T03:00:00Z');
    await loadFinanceSample(ctx);
    await expect(loadFinanceSample(ctx)).rejects.toMatchObject({ code: 'finance.sample_present' });
    await addEntry(ctx, { kind: 'spend', cat: 'TD', amount: 45, date: '2026-12-23' });
    await clearFinanceSample(ctx);
    expect(hasFinanceSample(ctx)).toBe(false);
    expect(ctx.store.all<Entry>('entries').map((e) => e.cat)).toEqual(['TD']);
    await expect(loadFinanceSample(ctx)).rejects.toMatchObject({
      code: 'finance.sample_has_data',
    });
  });

  it('FIN-SAMPLE ngày trước Thứ Hai gần mùng 5: kỳ hiện tại là tháng trước', async () => {
    const ctx = await finCtx('2027-01-02T03:00:00Z');
    await loadFinanceSample(ctx);
    expect(
      ctx.store
        .all<Period>('periods')
        .map((p) => p.id)
        .at(-1),
    ).toBe('2026-12');
  });
});
