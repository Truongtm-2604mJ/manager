import { AppError } from '../errors';
import { fromCell, isDeleteMark } from './cells';
import type { Cell, RefLookup, SheetRow, TableDef } from './types';
import { TECH } from './types';

function text(c: Cell | undefined): string {
  if (c == null || c === false) return '';
  if (c === true) return 'Có';
  return String(c).trim();
}

export function readSheetTable(
  t: TableDef,
  raw: { headers: Cell[]; rows: Cell[][] } | undefined,
): { skip: boolean; missing: string[]; rows: SheetRow[] } {
  const out = { skip: false, missing: [] as string[], rows: [] as SheetRow[] };
  if (!raw || !raw.headers || raw.headers.length === 0) return out;
  const have = raw.headers.map(text);
  const need = [TECH.id, ...t.cols.filter((c) => !c.optional).map((c) => c.header)];
  const rows = raw.rows ?? [];
  if (need.some((h) => !have.includes(h))) {
    out.skip = rows.some((r) => r.some((c) => text(c) !== ''));
    return out;
  }
  out.missing = t.cols.filter((c) => c.optional && !have.includes(c.header)).map((c) => c.header);
  const dataHeaders = [TECH.id, ...t.cols.map((c) => c.header)];
  rows.forEach((cells, i) => {
    const obj: Record<string, Cell> = {};
    have.forEach((h, j) => {
      if (h !== '' && !Object.hasOwn(obj, h)) obj[h] = cells[j] ?? null;
    });
    if (dataHeaders.every((h) => text(obj[h]) === '')) return;
    out.rows.push({
      line: i + 2,
      id: text(obj[TECH.id]),
      del: isDeleteMark(obj[TECH.del] ?? null),
      stamp: text(obj[TECH.stamp]),
      obj,
      cells: t.cols.map((c) => obj[c.header] ?? null),
    });
  });
  return out;
}

export function rowToRecord(
  t: TableDef,
  row: SheetRow,
  ctx: RefLookup,
  old?: Record<string, unknown>,
): Record<string, unknown> {
  const rec: Record<string, unknown> = {};
  for (const c of t.cols) {
    if (c.readOnly) continue;
    if (!Object.hasOwn(row.obj, c.header)) {
      if (old && Object.hasOwn(old, c.field)) rec[c.field] = old[c.field];
    } else if (!old && !row.id && c.defaultNew !== undefined && text(row.obj[c.header]) === '')
      rec[c.field] = c.defaultNew;
    else rec[c.field] = fromCell(c, row.obj[c.header], ctx);
  }
  const id = row.id || (old?.id as string | undefined) || t.idFrom?.(rec) || '';
  if (id) rec.id = id;
  const msg = t.validate?.(rec, ctx);
  if (msg) throw new AppError('sheet.bad_cell', msg);
  return rec;
}
