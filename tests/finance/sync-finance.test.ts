// Đầu-cuối Chi tiêu: bảng thật (FINANCE_TABLES) ↔ `dist-gas/Finance.gs` thật trên Google giả lập.
import { financeGas } from '../../scripts/build-gas';
import { FINANCE_SCHEMA_VERSION, FINANCE_STORES } from '../../src/finance/store';
import { financeGuideRows } from '../../src/finance/sheet/guide';
import { FINANCE_TABLES } from '../../src/finance/sheet/tables';
import { financeViews } from '../../src/finance/sheet/views';
import { makeWorld, type Rec } from '../helpers/gas-world';

const BACKUP = {
  format: 'manager-finance',
  app: 'finance',
  schemaVersion: FINANCE_SCHEMA_VERSION,
  migrations: [],
  stores: FINANCE_STORES,
};
const J = (a: (number | null)[]) => ({ '1': a[0], '2': a[1], '3': a[2], '4': a[3], '5': a[4] });
const T0 = { createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' };
const stamp = (d: Record<string, Record<string, unknown>[]>): Record<string, Rec[]> =>
  Object.fromEntries(
    Object.entries(d).map(([k, rs]) => [k, rs.map((r) => ({ ...T0, ...r }) as Rec)]),
  );
const seed = (): Record<string, Rec[]> =>
  stamp({
    periods: [
      {
        id: '2026-12',
        start: '2026-12-07',
        weeks: 4,
        open: J([100, null, 0, 5000, null]),
        alloc: J([6000, 2000, null, 3000, null]),
        note: '',
        auto: false,
      },
    ],
    accounts: [
      { id: 'VTM', base: 1000, since: '2026-12-01T00:00:00.000Z' },
      { id: 'VCB', base: null, since: null },
    ],
    funds: [{ id: 'fund_1', name: 'Du lịch', note: '' }],
    fundRows: [
      { id: 'fr_1', fundId: 'fund_1', date: '2026-12-08', note: 'vé', amount: -120, at: '' },
    ],
    entries: [
      {
        id: 'e_1',
        date: '2026-12-08',
        cat: 'Nhà',
        amount: -400,
        note: 'Điện',
        acct: 'VTM',
        src: 'app',
        at: '2026-12-08T03:00:00.000Z',
      },
    ],
  });
const world = (local = seed()) =>
  makeWorld(
    {
      code: financeGas(),
      tables: FINANCE_TABLES,
      stores: FINANCE_STORES,
      backup: BACKUP,
      views: (s) => financeViews(s),
      guide: financeGuideRows,
    },
    local,
  );

describe('FIN-SYNC đồng bộ Chi tiêu với Finance.gs (giả lập)', () => {
  it('FIN-SYNC đủ 5 trang lên Sheet, lọ đúng cột, quỹ theo tên', async () => {
    const w = await world();
    const r = await w.run();
    expect(r.rejected).toEqual([]);
    for (const t of FINANCE_TABLES) expect(w.G.sh(t.sheet), t.sheet).toBeTruthy();
    expect(w.G.value('Chia lọ', 2, 'Sd đầu Lọ 4')).toBe(5000);
    expect(w.G.value('Chia lọ', 2, 'Phân bổ Lọ 2')).toBe(2000);
    expect(w.G.value('Chia lọ', 2, 'Sd đầu Lọ 2')).toBe('');
    expect(w.G.value('Giao dịch quỹ', 2, 'Quỹ')).toBe('Du lịch');
    expect(w.G.value('Nhật ký', 2, 'Mục')).toBe('Nhà');
    expect(w.G.value('Nhật ký', 2, 'Số tiền (nghìn, âm = chi)')).toBe(-400);
  });

  it('FIN-SYNC sửa trên Sheet về máy: phân bổ một lọ, dòng nhật ký mới, giữ phần không có cột', async () => {
    const w = await world();
    await w.run();
    w.tick(60_000);
    w.G.edit('Chia lọ', 2, 'Phân bổ Lọ 3', 1500);
    w.G.addRow('Nhật ký', { Ngày: '2026-12-09', Mục: 'TD', 'Số tiền (nghìn, âm = chi)': -45 });
    w.G.edit('Nhật ký', 2, 'Ghi chú', 'Điện tháng 12');
    w.tick(60_000);
    const r = await w.run();
    expect(r.rejected).toEqual([]);
    const p = w.store.get<Rec>('periods', '2026-12')!;
    expect(p.alloc).toEqual(J([6000, 2000, 1500, 3000, null]));
    expect(p.open).toEqual(J([100, null, 0, 5000, null]));
    const es = w.store.all<Rec>('entries');
    expect(es).toHaveLength(2);
    const e1 = es.find((e) => e.id === 'e_1')!;
    expect(e1).toMatchObject({ note: 'Điện tháng 12', src: 'app', at: '2026-12-08T03:00:00.000Z' });
    expect(es.find((e) => e.id !== 'e_1')).toMatchObject({ cat: 'TD', acct: 'VCB', amount: -45 });
  });

  it('FIN-SYNC ô sai bị từ chối, dòng khác vẫn vào', async () => {
    const w = await world();
    await w.run();
    w.tick(60_000);
    w.G.addRow('Nhật ký', { Ngày: '2026-12-09', Mục: 'Xăng', 'Số tiền (nghìn, âm = chi)': -1 });
    w.G.addRow('Giao dịch quỹ', {
      Quỹ: 'Du lịch',
      Ngày: '2026-12-10',
      'Số tiền (+ vào, − ra)': 300,
    });
    w.tick(60_000);
    const r = await w.run();
    expect(r.rejected.map((x) => x.sheet)).toEqual(['Nhật ký']);
    expect(w.store.all<Rec>('fundRows')).toHaveLength(2);
  });

  it('FIN-SYNC trang Kỳ chỉ xem và Hướng dẫn do app ghi', async () => {
    const w = await world();
    await w.run();
    expect(w.G.value('Hướng dẫn', 1, 1)).toBe('Hướng dẫn sửa Sheet Chi tiêu');
    expect(w.G.value('Kỳ', 1, 1)).toBe('Kỳ');
    expect(w.G.value('Kỳ', 2, 1)).toBe('2026-12');
    expect(w.G.value('Kỳ', 2, 9)).toBe(400); // Chi
    expect(w.G.value('Kỳ', 2, 10)).toBe(3000); // Tiết kiệm (lọ DH)
  });
});
