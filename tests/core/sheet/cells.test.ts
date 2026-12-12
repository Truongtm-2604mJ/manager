import { describe, expect, it } from 'vitest';
import {
  fromCell,
  headersOf,
  isDeleteMark,
  recordToRow,
  rowVector,
  toCell,
} from '../../../src/core/sheet/cells';
import type { ColumnDef, RefLookup, TableDef } from '../../../src/core/sheet/types';

const ctx: RefLookup = {
  exists: (t, id) => t === 'goal' && id === 'g1',
  idByName: (_t, n) => (n === 'A' ? 'g1' : n === 'Dup' ? 'ambiguous' : null),
  nameOf: (_t, id) => (id === 'g1' ? 'A' : ''),
};
const col = (c: Partial<ColumnDef> & { type: ColumnDef['type'] }): ColumnDef => ({
  header: 'Cột',
  field: 'f',
  ...c,
});

describe('DAT-04 kiểu ô', () => {
  it('DAT-04 ngày <-> YYYY-MM-DD, nhận DD/MM/YYYY', () => {
    const c = col({ type: 'date', header: 'Ngày' });
    expect(toCell(c, '2026-12-12', ctx)).toBe('2026-12-12');
    expect(fromCell(c, '12/12/2026', ctx)).toBe('2026-12-12');
    expect(fromCell(c, '2026-12-12', ctx)).toBe('2026-12-12');
    expect(() => fromCell(c, '2026-13-40', ctx)).toThrow('Ngày: phải có dạng YYYY-MM-DD');
  });
  it('DAT-04 giờ 8:05 -> 08:05, 25:00 lỗi', () => {
    const c = col({ type: 'time', header: 'Giờ' });
    expect(fromCell(c, '8:05', ctx)).toBe('08:05');
    expect(() => fromCell(c, '25:00', ctx)).toThrow(/^Giờ: /);
  });
  it('DAT-04 int ngoài min/max lỗi; số dạng chuỗi', () => {
    const c = col({ type: 'int', header: 'Ưu tiên', min: 1, max: 3 });
    expect(fromCell(c, '2', ctx)).toBe(2);
    expect(fromCell(c, 3, ctx)).toBe(3);
    expect(() => fromCell(c, 4, ctx)).toThrow(/^Ưu tiên: /);
    expect(() => fromCell(c, 1.5, ctx)).toThrow(/số nguyên/);
    expect(() => fromCell(c, 'abc', ctx)).toThrow(/phải là số/);
    expect(fromCell(c, '', ctx)).toBeNull();
    expect(fromCell(col({ type: 'number' }), '1,5', ctx)).toBe(1.5);
  });
  it('DAT-04 enum nhận nhãn và giá trị', () => {
    const c = col({
      type: 'enum',
      values: [{ value: 'high', label: 'Cao' }],
    });
    expect(toCell(c, 'high', ctx)).toBe('Cao');
    expect(fromCell(c, 'Cao', ctx)).toBe('high');
    expect(fromCell(c, 'high', ctx)).toBe('high');
    expect(() => fromCell(c, 'zzz', ctx)).toThrow(/^Cột: /);
  });
  it('DAT-04 weekdays T2 T4 CN <-> [1,3,7]', () => {
    const c = col({ type: 'weekdays' });
    expect(toCell(c, [7, 1, 3, 1], ctx)).toBe('T2 T4 CN');
    expect(fromCell(c, 't2, cn T4', ctx)).toEqual([1, 3, 7]);
    expect(() => fromCell(c, 'T9', ctx)).toThrow(/^Cột: /);
  });
  it('DAT-04 lines và bool', () => {
    const l = col({ type: 'lines' });
    expect(toCell(l, ['a', 'b'], ctx)).toBe('a\nb');
    expect(fromCell(l, 'a\r\n\n b ', ctx)).toEqual(['a', 'b']);
    const b = col({ type: 'bool' });
    expect(toCell(b, true, ctx)).toBe('Có');
    expect(toCell(b, false, ctx)).toBe('');
    for (const v of ['Có', 'x', 'TRUE', '1', 'yes', true]) expect(fromCell(b, v, ctx)).toBe(true);
    expect(fromCell(b, '', ctx)).toBe(false);
    expect(() => fromCell(b, 'maybe', ctx)).toThrow(/^Cột: /);
  });
  it('DAT-04 text: chuỗi công thức giữ nguyên, mã số -> chuỗi, maxLength, required', () => {
    const c = col({ type: 'text', maxLength: 3, required: true, header: 'Tên' });
    expect(toCell(c, '=1+1', ctx)).toBe('=1+1');
    expect(fromCell(col({ type: 'text' }), 12, ctx)).toBe('12');
    expect(() => fromCell(c, 'abcd', ctx)).toThrow(/^Tên: /);
    expect(() => fromCell(c, '  ', ctx)).toThrow('Tên: không được để trống');
  });
  it('DAT-04 ref theo name và theo id', () => {
    const n = col({ type: 'text', ref: { table: 'goal', by: 'name' } });
    expect(toCell(n, 'g1', ctx)).toBe('A');
    expect(fromCell(n, 'A', ctx)).toBe('g1');
    expect(() => fromCell(n, 'Zed', ctx)).toThrow(/không có .*tên "Zed"/);
    expect(() => fromCell(n, 'Dup', ctx)).toThrow(/trùng tên/);
    const i = col({ type: 'text', ref: { table: 'goal', by: 'id' } });
    expect(toCell(i, 'g1', ctx)).toBe('g1');
    expect(fromCell(i, 'g1', ctx)).toBe('g1');
    expect(() => fromCell(i, 'g2', ctx)).toThrow(/^Cột: /);
  });
  it('DAT-04 isDeleteMark', () => {
    for (const v of ['x', ' X ', 'xóa', 'Xoá', 'CÓ', 'yes', 'True', '1', 1, true])
      expect(isDeleteMark(v)).toBe(true);
    for (const v of ['', 'không', 'no', '0', null, false, 'xa'])
      expect(isDeleteMark(v)).toBe(false);
  });
  it('DAT-04 headersOf, recordToRow, rowVector', () => {
    const t: TableDef = {
      key: 'k',
      sheet: 'S',
      prefix: 'k',
      cols: [
        { header: 'Tên', field: 'name', type: 'text' },
        { header: 'Số', field: 'n', type: 'int' },
        { header: 'Hiển thị', field: 'v', type: 'text', readOnly: true },
      ],
    };
    expect(headersOf(t)).toEqual([
      'Mã',
      'Tên',
      'Số',
      'Hiển thị',
      'Xóa',
      'Sửa lúc',
      'Ghi chú đồng bộ',
    ]);
    expect(recordToRow(t, { name: 'a', n: 5, v: 'z' }, ctx)).toEqual(['a', 5, 'z']);
    expect(rowVector(t, [' a ', 5, 'q'])).toEqual(['a', '5']);
    expect(rowVector(t, ['a', '5', 'r'])).toEqual(rowVector(t, ['a', 5, 's']));
    expect(rowVector(t, [null, 5.0, ''])).toEqual(['', '5']);
  });
});
