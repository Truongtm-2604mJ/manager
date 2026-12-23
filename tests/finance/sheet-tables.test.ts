import { describe, expect, it } from 'vitest';
import { headersOf, recordToRow } from '../../src/core/sheet/cells';
import { readSheetTable, rowToRecord } from '../../src/core/sheet/table';
import type { RefLookup } from '../../src/core/sheet/types';
import { FINANCE_TABLES } from '../../src/finance/sheet/tables';

const ctx: RefLookup = {
  exists: () => true,
  get: () => undefined,
  idByName: (_t, name) => (name === 'Du lịch' ? 'fund_1' : null),
  idsByName: () => [],
  nameOf: (_t, id) => (id === 'fund_1' ? 'Du lịch' : ''),
  sheetOf: (t) => t,
};
const T = (key: string) => FINANCE_TABLES.find((t) => t.key === key)!;
const parse = (key: string, cells: unknown[], old?: Record<string, unknown>) => {
  const t = T(key);
  const r = readSheetTable(t, { headers: headersOf(t), rows: [cells as never] });
  return rowToRecord(t, r.rows[0]!, ctx, old);
};

describe('FIN-SHEET bảng Chi tiêu trên Sheet', () => {
  it('FIN-SHEET tên trang, tiêu đề cột giữ như v1', () => {
    expect(FINANCE_TABLES.map((t) => t.sheet)).toEqual([
      'Chia lọ',
      'Tài khoản',
      'Quỹ',
      'Giao dịch quỹ',
      'Nhật ký',
    ]);
    expect(headersOf(T('entries')).slice(1, 8)).toEqual([
      'Ngày',
      'Mục',
      'Số tiền (nghìn, âm = chi)',
      'Ghi chú',
      'Tài khoản',
      'Nguồn',
      'Ghi lúc',
    ]);
  });

  it('FIN-SHEET kỳ: số dư đầu và phân bổ từng lọ đi và về đúng chỗ', () => {
    const p = {
      id: '2026-12',
      start: '2026-12-07',
      weeks: 4,
      open: { '1': 100, '2': null, '3': 0, '4': 5000, '5': null },
      alloc: { '1': 6000, '2': 2000, '3': null, '4': 3000, '5': null },
      note: '',
      auto: true,
    };
    const row = recordToRow(T('periods'), p, ctx);
    expect(row).toEqual(['2026-12-07', 4, 100, '', 0, 5000, '', 6000, 2000, '', 3000, '', '']);
    const back = parse('periods', ['2026-12', ...row]);
    expect(back).toMatchObject({ id: '2026-12', open: p.open, alloc: p.alloc, auto: false });
    expect(parse('periods', ['', '2027-01-04', 5]).id).toBe('2027-01');
    expect(() => parse('periods', ['', '2027-01-05'])).toThrow(/Thứ Hai/);
  });

  it('FIN-SHEET nhật ký: tài khoản trống theo mục, giữ nguồn và giờ ghi cũ', () => {
    const fresh = parse('entries', ['', '2026-12-08', 'td', -400, 'Điện', '', '', '']);
    expect(fresh).toMatchObject({ cat: 'TD', acct: 'VCB', amount: -400 });
    expect(fresh.src).toBeUndefined();
    const old = { id: 'e_1', src: 'app', at: '2026-12-08T03:00:00.000Z', acct: 'VTM' };
    const edited = parse(
      'entries',
      ['e_1', '2026-12-08', 'Ăn trưa', -50, '', 'VTM', 'App', old.at],
      old,
    );
    expect(edited).toMatchObject({ amount: -50, acct: 'VTM', at: old.at });
    expect(edited.src).toBeUndefined(); // không đọc về: bản trong máy giữ nguồn cũ
    expect(() => parse('entries', ['', '2026-12-08', 'Xăng', -1])).toThrow(/không hợp lệ/);
  });

  it('FIN-SHEET giao dịch quỹ gọi quỹ theo tên, số tiền khác 0', () => {
    expect(parse('fundRows', ['', 'Du lịch', '2026-12-08', 'vé', -120, ''])).toMatchObject({
      fundId: 'fund_1',
      amount: -120,
    });
    expect(() => parse('fundRows', ['', 'Du lịch', '2026-12-08', '', 0])).toThrow(/khác 0/);
    expect(() => parse('fundRows', ['', 'Ăn chơi', '2026-12-08', '', 5])).toThrow(/không tìm thấy/);
  });

  it('FIN-SHEET chỉ có hai tài khoản', () => {
    expect(parse('accounts', ['VCB', 1200, '2026-12-01T00:00:00Z'])).toMatchObject({ base: 1200 });
    expect(() => parse('accounts', ['MB', 1])).toThrow(/hai tài khoản/);
  });
});
