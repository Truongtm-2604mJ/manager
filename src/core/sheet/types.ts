import type { BaseRecord } from '../storage/types';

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
  /**
   * Cột ảo: script ghi từ chuỗi cha (không lưu trong bản ghi, không so sánh), app chỉ đọc về để làm phạm vi
   * khi gọi cha theo tên. `from` = trường mã cha của bản ghi; mỗi `hops` đi tiếp một bước: lấy bản ghi
   * `table` có mã đang cầm rồi lấy trường `field` của nó. Giá trị cuối là mã của `ref.table` (hoặc giá trị thường).
   */
  virtual?: { from: string; hops: { table: string; field: string }[] };
  /** Giá trị của dòng mới khi ô để trống (dòng đã có: ô trống vẫn là trống). */
  defaultNew?: unknown;
  /** `aka` của giá trị: nhãn cũ vẫn đọc được (không phân biệt hoa thường); luôn ghi ra `label`. */
  values?: { value: string; label: string; aka?: string[] }[];
  /** Tiêu đề cũ của cột: script đổi sang `header` khi ghi trang; cột có cả tiêu đề cũ lẫn mới thì cột cũ là cột người dùng. */
  aka?: string[];
  min?: number;
  max?: number;
  maxLength?: number;
  /**
   * Tham chiếu bản ghi cha. `scope`: tiêu đề các cột (có ở cả bảng con lẫn bảng cha) thu hẹp phạm vi tìm theo tên;
   * ô phạm vi trống = không giới hạn theo cột đó.
   */
  ref?: { table: string; by: 'id' | 'name'; scope?: string[] };
}

export interface RefLookup {
  exists(table: string, id: string): boolean;
  /** Bản ghi chưa vào thùng rác. */
  get(table: string, id: string): Record<string, unknown> | undefined;
  /** Gọi cha theo tên trong phạm vi: mỗi phần tử là tiêu đề cột và chữ trong ô (đã chuẩn hóa) của dòng con. */
  idByName(
    table: string,
    name: string,
    scope?: { header: string; text: string }[],
  ): string | null | 'ambiguous';
  /** Mọi mã có tên này (không phạm vi). */
  idsByName(table: string, name: string): string[];
  nameOf(table: string, id: string): string;
  /** Tên trang của bảng (cho thông báo lỗi). */
  sheetOf(table: string): string;
}

export interface TableDef {
  /** Tên store. */
  key: string;
  /** Tên trang. */
  sheet: string;
  /** Tên cũ của trang: script đổi sang `sheet` tại chỗ khi trang mới chưa có. */
  aka?: string[];
  /** Tiền tố newId. */
  prefix: string;
  cols: ColumnDef[];
  /** Trường tên dùng cho tham chiếu theo tên; mặc định là cột chữ đầu tiên không phải tham chiếu. */
  nameField?: string;
  /** Trang thêm sau; script cũ có thể chưa có — xem engine. */
  late?: boolean;
  /** Trang bắt buộc: script không báo trang này trong `names` thì lượt đồng bộ dừng bằng `sync.script_old`. */
  must?: boolean;
  /**
   * Bản ghi mẫu chưa ai đụng. Khi Sheet đã có dòng mà thiếu bản ghi này (và chưa có mốc cho bảng), máy bỏ
   * nó đi: không ghi lên Sheet, không thành dấu xóa. `local` là bản ghi còn sống của các bảng sắp gộp.
   */
  untouchedSeed?: (rec: Record<string, unknown>, local: Record<string, BaseRecord[]>) => boolean;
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
