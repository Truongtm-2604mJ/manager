import { AppError } from '../errors';
import { isYmd } from '../util/date';
import { isHm } from '../util/time';
import type { Cell, ColumnDef, RefLookup, TableDef } from './types';
import { TECH } from './types';

const WD = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const DELETE_MARKS = new Set(['x', 'xóa', 'xoá', 'có', 'yes', 'true', '1']);
const BOOL_TRUE = new Set(['có', 'x', 'true', '1', 'yes']);

function bad(col: ColumnDef, reason: string): never {
  throw new AppError('sheet.bad_cell', `${col.header}: ${reason}`);
}

/** Chuẩn hóa ô về chuỗi: rỗng, `Có`, số chuẩn, xuống dòng `\n`, bỏ khoảng trắng hai đầu. */
export function norm(c: unknown): string {
  if (c == null || c === false) return '';
  if (c === true) return 'Có';
  if (typeof c === 'number') return Number.isFinite(c) ? String(c) : '';
  return String(c).normalize('NFC').replace(/\r\n?/g, '\n').trim();
}

export function headersOf(t: TableDef): string[] {
  return [TECH.id, ...t.cols.map((c) => c.header), TECH.del, TECH.stamp, TECH.note];
}

export function isDeleteMark(c: Cell): boolean {
  if (c === true) return true;
  if (c == null || c === false) return false;
  const s = String(c).normalize('NFC').replace(/\s+/g, '').toLowerCase();
  return DELETE_MARKS.has(s);
}

function parseDate(s: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  const iso = /^(\d{4}-\d{2}-\d{2})(?:[T ]\S*)?$/.exec(s);
  const out = m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : iso ? iso[1] : null;
  return out !== null && isYmd(out) ? out : null;
}

function parseTime(s: string): string | null {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(s);
  if (!m) return null;
  const t = `${m[1].padStart(2, '0')}:${m[2]}`;
  return isHm(t) ? t : null;
}

function dateOf(col: ColumnDef, s: string): string {
  return parseDate(s) ?? bad(col, 'phải có dạng YYYY-MM-DD');
}

function timeOf(col: ColumnDef, s: string): string {
  return parseTime(s) ?? bad(col, 'phải có dạng HH:MM');
}

function numberOf(col: ColumnDef, c: Cell, s: string): number {
  const x = typeof c === 'number' ? c : Number(s.replace(',', '.'));
  if (s === '' || !Number.isFinite(x)) bad(col, 'phải là số');
  return x;
}

function range(col: ColumnDef, x: number, integer: boolean): void {
  const { min, max } = col;
  if (integer && !Number.isInteger(x)) bad(col, 'phải là số nguyên');
  if (min !== undefined && x < min)
    bad(col, `phải từ ${min}${max !== undefined ? ` đến ${max}` : ' trở lên'}`);
  if (max !== undefined && x > max) bad(col, `phải từ ${min ?? '…'} đến ${max}`);
}

function weekdaysOf(col: ColumnDef, s: string): number[] {
  const out = new Set<number>();
  for (const tok of s
    .toUpperCase()
    .split(/[\s,]+/)
    .filter(Boolean)) {
    const i = WD.indexOf(tok);
    if (i < 0) bad(col, `"${tok}" không hợp lệ (dùng T2 T3 T4 T5 T6 T7 CN)`);
    out.add(i + 1);
  }
  return [...out].sort((a, b) => a - b);
}

export function toCell(col: ColumnDef, value: unknown, ctx: RefLookup): Cell {
  if (value == null) return '';
  if (col.ref) {
    const id = String(value);
    if (id === '') return '';
    return col.ref.by === 'name' ? ctx.nameOf(col.ref.table, id) : id;
  }
  switch (col.type) {
    case 'int':
    case 'number':
      return typeof value === 'number' ? value : '';
    case 'bool':
      return value ? 'Có' : '';
    case 'enum': {
      const v = col.values?.find((x) => x.value === value);
      return v ? v.label : String(value);
    }
    case 'weekdays':
      return Array.isArray(value)
        ? [...new Set(value as number[])]
            .filter((d) => d >= 1 && d <= 7)
            .sort((a, b) => a - b)
            .map((d) => WD[d - 1])
            .join(' ')
        : '';
    case 'lines':
      return Array.isArray(value) ? value.map(String).join('\n') : '';
    default:
      return String(value);
  }
}

export function fromCell(
  col: ColumnDef,
  cell: Cell | undefined,
  ctx: RefLookup,
  scope: { header: string; text: string }[] = [],
): unknown {
  const s = norm(cell);
  const empty = s === '';
  if (empty && col.required) bad(col, 'không được để trống');
  if (col.ref) {
    if (empty) return '';
    if (col.ref.by === 'id') {
      if (!ctx.exists(col.ref.table, s)) bad(col, `không có mã "${s}"`);
      return s;
    }
    const id = ctx.idByName(col.ref.table, s, scope);
    if (id === null) bad(col, `không tìm thấy ${ctx.sheetOf(col.ref.table)} "${s}"`);
    if (id === 'ambiguous') {
      const more = (col.ref.scope ?? []).filter((h) => !scope.some((x) => x.header === h));
      const pick = (more.length ? more : (col.ref.scope ?? [])).join(', ');
      bad(col, `tên "${s}" trùng${pick ? `, hãy chọn thêm ${pick}` : ''}`);
    }
    return id;
  }
  switch (col.type) {
    case 'text':
    case 'longtext': {
      if (col.maxLength !== undefined && s.length > col.maxLength)
        bad(col, `dài quá ${col.maxLength} ký tự`);
      return s;
    }
    case 'date':
      return empty ? '' : dateOf(col, s);
    case 'time':
      return empty ? '' : timeOf(col, s);
    case 'int':
    case 'number': {
      if (empty) return null;
      const x = numberOf(col, cell as Cell, s);
      range(col, x, col.type === 'int');
      return x;
    }
    case 'bool': {
      if (empty) return false;
      if (BOOL_TRUE.has(s.toLowerCase())) return true;
      return bad(col, 'phải là "Có" hoặc để trống');
    }
    case 'enum': {
      if (empty) return '';
      const l = s.toLowerCase();
      const v = col.values?.find(
        (x) =>
          x.label.toLowerCase() === l ||
          x.value.toLowerCase() === l ||
          (x.aka ?? []).some((a) => a.normalize('NFC').trim().toLowerCase() === l),
      );
      if (!v)
        bad(col, `"${s}" không hợp lệ (dùng ${(col.values ?? []).map((x) => x.label).join(', ')})`);
      return v.value;
    }
    case 'weekdays':
      return weekdaysOf(col, s);
    case 'lines':
      return s
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
  }
}

/**
 * Trường của bản ghi theo đường dẫn: `field` có thể là `a.b` (một cấp lồng), ví dụ `open.1` cho số dư đầu Lọ 1
 * nằm trong `open: { '1': … }`. Đường không có dấu chấm là trường thường.
 */
export function getField(rec: Record<string, unknown>, path: string): unknown {
  const i = path.indexOf('.');
  if (i < 0) return rec[path];
  const inner = rec[path.slice(0, i)];
  return inner && typeof inner === 'object'
    ? (inner as Record<string, unknown>)[path.slice(i + 1)]
    : undefined;
}

export function setField(rec: Record<string, unknown>, path: string, value: unknown): void {
  const i = path.indexOf('.');
  if (i < 0) {
    rec[path] = value;
    return;
  }
  const k = path.slice(0, i);
  const cur = rec[k];
  const inner = cur && typeof cur === 'object' ? { ...(cur as Record<string, unknown>) } : {};
  inner[path.slice(i + 1)] = value;
  rec[k] = inner;
}

export function hasField(rec: Record<string, unknown>, path: string): boolean {
  const i = path.indexOf('.');
  if (i < 0) return Object.hasOwn(rec, path);
  const inner = rec[path.slice(0, i)];
  return !!inner && typeof inner === 'object' && Object.hasOwn(inner, path.slice(i + 1));
}

/** Giá trị của cột cho bản ghi: cột ảo đi theo chuỗi cha. */
function valueOf(c: ColumnDef, rec: Record<string, unknown>, ctx: RefLookup): unknown {
  const v = c.virtual;
  if (!v) return getField(rec, c.field);
  let cur: unknown = rec[v.from];
  for (const h of v.hops) {
    const r = cur == null || cur === '' ? undefined : ctx.get(h.table, String(cur));
    if (!r) return undefined;
    cur = r[h.field];
  }
  return cur;
}

export function recordToRow(t: TableDef, rec: Record<string, unknown>, ctx: RefLookup): Cell[] {
  return t.cols.map((c) => toCell(c, valueOf(c, rec, ctx), ctx));
}

const NO_REFS: RefLookup = {
  exists: () => false,
  get: () => undefined,
  idByName: () => null,
  idsByName: () => [],
  nameOf: () => '',
  sheetOf: () => '',
};

function canon(col: ColumnDef, c: Cell | undefined): string {
  const s = norm(c);
  if (s === '') return '';
  if (col.ref) return s;
  switch (col.type) {
    case 'int':
    case 'number': {
      const x = Number(s.replace(',', '.'));
      return Number.isFinite(x) ? String(x) : s;
    }
    case 'date':
      return parseDate(s) ?? s;
    case 'time':
      return parseTime(s) ?? s;
    case 'bool':
    case 'enum':
    case 'weekdays':
    case 'lines':
      try {
        return norm(toCell(col, fromCell(col, c, NO_REFS), NO_REFS));
      } catch {
        return s;
      }
    default:
      return s;
  }
}

/**
 * Vector của mốc lần trước viết lại theo nhãn hiện hành: ô enum còn ghi nhãn cũ (`aka`) thành nhãn mới,
 * để đổi tên nhãn không bị tính là có người sửa. Cột khác giữ nguyên.
 * Cột thêm sau này (luôn nằm cuối bảng) chưa có trong mốc cũ: coi là ô trống.
 */
export function baseVector(t: TableDef, vec: readonly string[]): string[] {
  const cols = t.cols.filter((c) => !c.readOnly && !c.virtual);
  const out = vec.map((s, i) => (cols[i]?.type === 'enum' ? canon(cols[i], s) : s));
  while (out.length < cols.length) out.push('');
  return out;
}

/** Vector so sánh: bỏ cột chỉ đọc và cột ảo, trim, số về chuỗi chuẩn. */
export function rowVector(t: TableDef, cells: Cell[]): string[] {
  const out: string[] = [];
  t.cols.forEach((c, i) => {
    if (!c.readOnly && !c.virtual) out.push(canon(c, cells[i]));
  });
  return out;
}
