import { AppError } from '../errors';
import { fromCell, getField, hasField, isDeleteMark, norm, setField } from './cells';
import type { Cell, ColumnDef, RefLookup, SheetRow, TableDef } from './types';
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

/** Trường tên của bảng (dùng cho tham chiếu theo tên): `nameField`, không có thì cột chữ đầu tiên không phải tham chiếu. */
export function nameFieldOf(t: TableDef | undefined): string {
  return (
    t?.nameField ??
    t?.cols.find((c) => c.type === 'text' && !c.ref && !c.readOnly && !c.virtual)?.field ??
    'name'
  );
}

/** Phạm vi tìm cha theo tên của một ô: các ô phạm vi của dòng (bỏ ô trống). */
export function refScope(col: ColumnDef, row: SheetRow): { header: string; text: string }[] {
  return (col.ref?.scope ?? [])
    .map((header) => ({ header, text: norm(row.obj[header]) }))
    .filter((x) => x.text !== '');
}

export function rowToRecord(
  t: TableDef,
  row: SheetRow,
  ctx: RefLookup,
  old?: Record<string, unknown>,
  /** Ô cha theo tên còn ghi đúng chữ đã ghi lần trước: giữ cha cũ, không tìm lại. */
  keepRef?: (col: ColumnDef, text: string) => boolean,
): Record<string, unknown> {
  const rec: Record<string, unknown> = {};
  for (const c of t.cols) {
    if (c.readOnly || c.virtual) continue;
    const set = (v: unknown): void => setField(rec, c.field, v);
    if (!Object.hasOwn(row.obj, c.header)) {
      if (old && hasField(old, c.field)) set(getField(old, c.field));
    } else if (!old && !row.id && c.defaultNew !== undefined && text(row.obj[c.header]) === '')
      set(c.defaultNew);
    else if (c.ref?.by === 'name') {
      const s = norm(row.obj[c.header]);
      if (old && s !== '' && keepRef?.(c, s)) set(getField(old, c.field));
      else set(fromCell(c, row.obj[c.header], ctx, refScope(c, row)));
    } else set(fromCell(c, row.obj[c.header], ctx));
  }
  const id = row.id || (old?.id as string | undefined) || t.idFrom?.(rec) || '';
  if (id) rec.id = id;
  const msg = t.validate?.(rec, ctx);
  if (msg) throw new AppError('sheet.bad_cell', msg);
  return rec;
}
