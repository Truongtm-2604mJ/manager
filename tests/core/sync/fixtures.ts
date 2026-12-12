import type { BaseRecord } from '../../../src/core/storage/types';
import type { Cell, TableDef } from '../../../src/core/sheet/types';
import { headersOf } from '../../../src/core/sheet/cells';
import { TECH } from '../../../src/core/sheet/types';
import type { PulledTables } from '../../../src/core/sync/types';

const by =
  (...fields: string[]) =>
  (a: Record<string, unknown>, b: Record<string, unknown>): number => {
    for (const f of fields) {
      const x = String(a[f] ?? '');
      const y = String(b[f] ?? '');
      if (x !== y) return x < y ? -1 : 1;
    }
    return 0;
  };

export const PARENTS: TableDef = {
  key: 'parents',
  sheet: 'Cha',
  prefix: 'p',
  cols: [
    { header: 'Tên', field: 'name', type: 'text', required: true, maxLength: 40 },
    { header: 'Ghi chú', field: 'note', type: 'text', optional: true },
  ],
  sort: by('name'),
  validate: (rec, ctx) =>
    ctx.idByName('parents', String(rec.name)) === 'ambiguous' ? 'Tên cha bị trùng' : null,
};

export const CHILDREN: TableDef = {
  key: 'children',
  sheet: 'Con',
  prefix: 'c',
  cols: [
    {
      header: 'Cha',
      field: 'parentId',
      type: 'text',
      required: true,
      ref: { table: 'parents', by: 'name' },
    },
    { header: 'Tiêu đề', field: 'title', type: 'text', required: true },
    { header: 'Ngày', field: 'day', type: 'date' },
    { header: 'Giờ', field: 'at', type: 'time' },
  ],
  sort: by('day', 'at', 'title'),
};

export const DAYS: TableDef = {
  key: 'days',
  sheet: 'Ngày',
  prefix: 'd',
  cols: [
    { header: 'Ngày viết', field: 'day', type: 'date', required: true },
    { header: 'Nội dung', field: 'body', type: 'text' },
  ],
  idFrom: (rec) => String(rec.day ?? ''),
  sort: by('day'),
};

export const TABLES = [PARENTS, CHILDREN, DAYS];

export const T0 = '2026-12-01T00:00:00.000Z';

export function rec<T extends Record<string, unknown>>(
  id: string,
  fields: T,
  updatedAt = T0,
): BaseRecord & T {
  return { id, createdAt: T0, updatedAt, ...fields };
}

/** Bảng Sheet đã gửi; sao chép sâu để sửa như người dùng. */
export function clone(t: PulledTables): PulledTables {
  return JSON.parse(JSON.stringify(t)) as PulledTables;
}

export function col(t: PulledTables, sheet: string, header: string): number {
  const i = t[sheet].headers.indexOf(header);
  if (i < 0) throw new Error(`no column ${header}`);
  return i;
}

export function rowOf(t: PulledTables, sheet: string, id: string): Cell[] {
  const r = t[sheet].rows.find((x) => x[0] === id);
  if (!r) throw new Error(`no row ${id}`);
  return r;
}

export function setCell(
  t: PulledTables,
  sheet: string,
  id: string,
  header: string,
  value: Cell,
): void {
  rowOf(t, sheet, id)[col(t, sheet, header)] = value;
}

/** Thêm dòng mới kiểu người dùng gõ tay theo tiêu đề. */
export function addRow(t: PulledTables, sheet: string, values: Record<string, Cell>): void {
  t[sheet].rows.push(t[sheet].headers.map((h) => values[String(h)] ?? ''));
}

export function emptySheet(def: TableDef): { headers: Cell[]; rows: Cell[][] } {
  return { headers: headersOf(def), rows: [] };
}

export { TECH };
