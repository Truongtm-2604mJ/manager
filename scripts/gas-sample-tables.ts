// Bảng mẫu nhỏ cho lõi đồng bộ: dùng trong test gộp/đồng bộ, và để dựng `.gs` trước khi có bảng thật của Kế hoạch.
// Nằm ngoài `tests/` để `npm run build:gas` không kéo thư mục test vào đường dựng.
import type { TableDef } from '../src/core/sheet/types';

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

/** Đủ các kiểu cột còn lại (danh sách chọn, số, thứ, nhiều dòng) để thử script. */
export const KINDS: TableDef = {
  key: 'kinds',
  sheet: 'Loại',
  prefix: 'k',
  cols: [
    { header: 'Tên', field: 'name', type: 'text', required: true },
    {
      header: 'Mức',
      field: 'level',
      type: 'enum',
      values: [
        { value: 'low', label: 'Thấp' },
        { value: 'high', label: 'Cao' },
      ],
    },
    { header: 'Xong', field: 'done', type: 'bool' },
    { header: 'Số lần', field: 'count', type: 'int', min: 0, max: 100 },
    { header: 'Điểm', field: 'score', type: 'number' },
    { header: 'Thứ', field: 'days', type: 'weekdays' },
    { header: 'Các bước', field: 'steps', type: 'lines' },
    { header: 'Mô tả', field: 'desc', type: 'longtext' },
  ],
  sort: by('name'),
};

/** Bộ bảng của test gộp (Task 3). */
export const TABLES = [PARENTS, CHILDREN, DAYS];

/** Bộ bảng dựng `.gs` mẫu, thứ tự cha → con. */
export const SAMPLE_TABLES = [PARENTS, CHILDREN, DAYS, KINDS];
