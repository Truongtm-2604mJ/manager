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
  get: () => undefined,
  idsByName: () => [],
  sheetOf: (t) => t,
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
  it('enum đọc cả nhãn cũ (aka) không phân biệt hoa thường, ghi ra nhãn mới', () => {
    const c = col({
      type: 'enum',
      values: [{ value: 'work', label: 'Work', aka: ['Công việc', 'Công ty'] }],
    });
    expect(fromCell(c, 'Công việc', ctx)).toBe('work');
    expect(fromCell(c, 'CÔNG TY', ctx)).toBe('work');
    expect(fromCell(c, 'work', ctx)).toBe('work');
    expect(fromCell(c, 'Work', ctx)).toBe('work');
    expect(toCell(c, 'work', ctx)).toBe('Work');
    expect(rowVector({ key: 'k', sheet: 'S', prefix: 'k', cols: [c] }, ['công việc'])).toEqual([
      'Work',
    ]);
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
    expect(() => fromCell(n, 'Zed', ctx)).toThrow('Cột: không tìm thấy goal "Zed"');
    expect(() => fromCell(n, 'Dup', ctx)).toThrow('Cột: tên "Dup" trùng');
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

describe('DAT-04 rowVector đối xứng máy - Sheet (mọi ColType)', () => {
  const enumVals = [{ value: 'high', label: 'Cao' }];
  const cases: { col: ColumnDef; rec: unknown; forms: unknown[] }[] = [
    { col: col({ type: 'text' }), rec: 'abc', forms: ['abc', ' abc ', 'abc\r'] },
    { col: col({ type: 'longtext' }), rec: 'a\nb', forms: ['a\r\nb', ' a\nb '] },
    {
      col: col({ type: 'date' }),
      rec: '2026-12-12',
      forms: ['2026-12-12', '12/12/2026', '2026-12-12T00:00:00.000Z', ' 2026-12-12 '],
    },
    { col: col({ type: 'time' }), rec: '08:05', forms: ['08:05', '8:05', '08:05:00'] },
    { col: col({ type: 'int' }), rec: 5, forms: [5, '5', '5.0', ' 5 '] },
    { col: col({ type: 'number' }), rec: 1.5, forms: [1.5, '1,5', '1.5', '1.50'] },
    {
      col: col({ type: 'bool' }),
      rec: true,
      forms: ['Có', 'có', 'x', 'X', 'TRUE', '1', 'yes', true],
    },
    { col: col({ type: 'bool' }), rec: false, forms: ['', null, false, '  '] },
    {
      col: col({ type: 'enum', values: enumVals }),
      rec: 'high',
      forms: ['Cao', 'cao', 'high', 'HIGH', ' Cao '],
    },
    {
      col: col({ type: 'weekdays' }),
      rec: [1, 3, 7],
      forms: ['T2 T4 CN', 't2,t4,cn', 'cn t2 T4', 'T4, T2 CN T2'],
    },
    { col: col({ type: 'lines' }), rec: ['a', 'b'], forms: ['a\nb', 'a\r\nb', ' a \n\n b '] },
  ];
  for (const c of cases) {
    it(`DAT-04 ${c.col.type} ${JSON.stringify(c.rec)}: mọi dạng Sheet cùng vector`, () => {
      const t: TableDef = { key: 'k', sheet: 'S', prefix: 'k', cols: [c.col] };
      const local = rowVector(t, recordToRow(t, { f: c.rec }, ctx));
      for (const f of c.forms) expect(rowVector(t, [f as never]), String(f)).toEqual(local);
    });
  }
  it('DAT-04 ô rỗng ở mọi kiểu cùng vector rỗng', () => {
    const types = [
      'text',
      'longtext',
      'date',
      'time',
      'int',
      'number',
      'bool',
      'enum',
      'weekdays',
      'lines',
    ] as const;
    for (const type of types) {
      const t: TableDef = { key: 'k', sheet: 'S', prefix: 'k', cols: [col({ type })] };
      const local = rowVector(t, recordToRow(t, { f: undefined }, ctx));
      for (const f of [null, '', ' ', false]) expect(rowVector(t, [f]), `${type}`).toEqual(local);
    }
  });
  it('DAT-04 ngày/giờ có đuôi rác không được nhận', () => {
    expect(() => fromCell(col({ type: 'date' }), '2026-12-12abc', ctx)).toThrow();
    expect(() => fromCell(col({ type: 'time' }), '8:05abc', ctx)).toThrow();
  });
  it('DAT-04 NFC: nhãn gõ dạng NFD vẫn nhận', () => {
    expect(fromCell(col({ type: 'bool' }), 'Có'.normalize('NFD'), ctx)).toBe(true);
  });
});
