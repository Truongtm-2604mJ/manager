import { describe, expect, it } from 'vitest';
import { readSheetTable, rowToRecord } from '../../../src/core/sheet/table';
import type { RefLookup, TableDef } from '../../../src/core/sheet/types';

const ctx: RefLookup = {
  exists: () => true,
  get: () => undefined,
  idByName: () => null,
  idsByName: () => [],
  nameOf: () => '',
  sheetOf: (t) => t,
};
const t: TableDef = {
  key: 'task',
  sheet: 'Việc',
  prefix: 't',
  cols: [
    { header: 'Tên', field: 'name', type: 'text', required: true },
    { header: 'Ngày', field: 'date', type: 'date' },
    { header: 'Ghi', field: 'note', type: 'text', optional: true },
  ],
  validate: (r) => (r.name === 'cấm' ? 'Tên bị cấm' : null),
};

describe('DAT-04 đọc bảng Sheet', () => {
  it('DAT-04 bỏ dòng trống, tính số dòng, đọc cờ Xóa', () => {
    const r = readSheetTable(t, {
      headers: ['Mã', 'Tên', 'Ngày', 'Ghi', 'Xóa', 'Sửa lúc', 'Ghi chú đồng bộ'],
      rows: [
        ['t1', 'a', '2026-12-12', '', 'x', '2026-12-12T01:00:00Z', ''],
        ['', '', '', '', '', '', ''],
        ['', 'b', '', 'n'],
      ],
    });
    expect(r.skip).toBe(false);
    expect(r.missing).toEqual([]);
    expect(r.rows.map((x) => [x.line, x.id, x.del])).toEqual([
      [2, 't1', true],
      [4, '', false],
    ]);
    expect(r.rows[0].stamp).toBe('2026-12-12T01:00:00Z');
    expect(r.rows[0].cells).toEqual(['a', '2026-12-12', '']);
  });
  it('DAT-04 thiếu cột bắt buộc -> skip khi trang có dữ liệu', () => {
    expect(readSheetTable(t, { headers: ['Mã', 'Ngày'], rows: [['t1', 'x']] }).skip).toBe(true);
    const empty = readSheetTable(t, { headers: ['Mã', 'Ngày'], rows: [['', '']] });
    expect(empty.skip).toBe(false);
    expect(empty.rows).toEqual([]);
    expect(readSheetTable(t, undefined)).toEqual({ skip: false, missing: [], rows: [] });
  });
  it('DAT-04 thiếu cột optional -> liệt kê missing, lấy giá trị từ old', () => {
    const r = readSheetTable(t, {
      headers: ['Mã', 'Tên', 'Ngày'],
      rows: [['t1', 'a', '12/12/2026']],
    });
    expect(r.skip).toBe(false);
    expect(r.missing).toEqual(['Ghi']);
    const rec = rowToRecord(t, r.rows[0], ctx, { id: 't1', note: 'cũ' });
    expect(rec).toEqual({ id: 't1', name: 'a', date: '2026-12-12', note: 'cũ' });
  });
  it('DAT-04 rowToRecord báo lỗi tiếng Việt có tên cột, gọi validate, idFrom', () => {
    const mk = (cells: string[]) =>
      readSheetTable(t, { headers: ['Mã', 'Tên', 'Ngày', 'Ghi'], rows: [cells] }).rows[0];
    expect(() => rowToRecord(t, mk(['t1', 'a', 'sai', '']), ctx)).toThrow(
      'Ngày: phải có dạng YYYY-MM-DD',
    );
    expect(() => rowToRecord(t, mk(['t1', '', '', '']), ctx)).toThrow('Tên: không được để trống');
    expect(() => rowToRecord(t, mk(['t1', 'cấm', '', '']), ctx)).toThrow('Tên bị cấm');
    const t2: TableDef = { ...t, idFrom: (r) => `d-${r.date as string}` };
    const rec = rowToRecord(t2, mk(['', 'a', '2026-12-12', '']), ctx);
    expect(rec.id).toBe('d-2026-12-12');
  });
});

describe('DAT-04 cột thiếu / tiêu đề lạ', () => {
  it('DAT-04 cột optional thiếu mà không có old thì không có khóa', () => {
    const r = readSheetTable(t, { headers: ['Mã', 'Tên', 'Ngày'], rows: [['t1', 'a', '']] });
    const rec = rowToRecord(t, r.rows[0], ctx);
    expect(Object.hasOwn(rec, 'note')).toBe(false);
  });
  it('DAT-04 tiêu đề trùng tên thuộc tính Object không gây nhầm', () => {
    const r = readSheetTable(t, { headers: ['Mã', 'Tên', 'Ngày'], rows: [['t1', 'a', '']] });
    expect(Object.hasOwn(r.rows[0].obj, 'Ghi')).toBe(false);
    const t3: TableDef = {
      ...t,
      cols: [{ header: 'constructor', field: 'c', type: 'text', optional: true }],
    };
    const r3 = readSheetTable(t3, { headers: ['Mã'], rows: [['t1']] });
    expect(rowToRecord(t3, r3.rows[0], ctx)).toEqual({ id: 't1' });
  });
});
