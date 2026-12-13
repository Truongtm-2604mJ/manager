import type { BaseRecord } from '../../../src/core/storage/types';
import type { Cell, TableDef } from '../../../src/core/sheet/types';
import { headersOf } from '../../../src/core/sheet/cells';
import { TECH } from '../../../src/core/sheet/types';
import type { PulledTables } from '../../../src/core/sync/types';

export { CHILDREN, DAYS, PARENTS, TABLES } from '../../../scripts/gas-sample-tables';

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
