export type Cell = string | number | boolean | null;

export type ColType =
  'text' | 'longtext' | 'date' | 'time' | 'int' | 'number' | 'bool' | 'enum' | 'weekdays' | 'lines';

export interface ColumnDef {
  header: string;
  field: string;
  type: ColType;
  /** Ô phải có giá trị. */
  required?: boolean;
  /** Cột được phép thiếu trên Sheet: lấy giá trị máy. */
  optional?: boolean;
  /** Chỉ hiển thị, không so, không đọc về. */
  readOnly?: boolean;
  /** Giá trị của dòng mới khi ô để trống (dòng đã có: ô trống vẫn là trống). */
  defaultNew?: unknown;
  values?: { value: string; label: string }[];
  min?: number;
  max?: number;
  maxLength?: number;
  /** Tham chiếu bản ghi cha. */
  ref?: { table: string; by: 'id' | 'name' };
}

export interface RefLookup {
  exists(table: string, id: string): boolean;
  idByName(table: string, name: string): string | null | 'ambiguous';
  nameOf(table: string, id: string): string;
}

export interface TableDef {
  /** Tên store. */
  key: string;
  /** Tên trang. */
  sheet: string;
  /** Tiền tố newId. */
  prefix: string;
  cols: ColumnDef[];
  /** Trường tên dùng cho tham chiếu theo tên; mặc định là cột chữ đầu tiên không phải tham chiếu. */
  nameField?: string;
  /** Mã suy từ trường, ví dụ ngày. */
  idFrom?: (rec: Record<string, unknown>) => string;
  sort?: (a: Record<string, unknown>, b: Record<string, unknown>) => number;
  validate?: (rec: Record<string, unknown>, ctx: RefLookup) => string | null;
}

export const TECH = {
  id: 'Mã',
  del: 'Xóa',
  stamp: 'Sửa lúc',
  note: 'Ghi chú đồng bộ',
} as const;

export interface SheetRow {
  line: number;
  id: string;
  del: boolean;
  stamp: string;
  obj: Record<string, Cell>;
  cells: Cell[];
}
