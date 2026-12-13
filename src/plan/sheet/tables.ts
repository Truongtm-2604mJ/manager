// Các trang sửa được của Sheet Kế hoạch v2: nguồn duy nhất cho app (đồng bộ) và Apps Script (`npm run build:gas`).
// Thứ tự cha → con. Cha tham chiếu theo tên khi tên duy nhất (Mốc, Chu kỳ; `validate` chặn trùng),
// còn lại theo mã (Lĩnh vực cùng tên được ở hai nhóm; mục tiêu, nhiệm vụ lặp tên giữa các chu kỳ, các tuần).
// Cạnh mỗi cột mã có cột tên cha chỉ để xem (`readOnly`): script ghi, app không đọc về, sửa tay cũng không có tác dụng.
import type { ColumnDef, RefLookup, TableDef } from '../../core/sheet/types';

type Rec = Record<string, unknown>;
type Check = (rec: Rec, ctx: RefLookup) => string | null;

export const GROUP_LABELS = { work: 'Công việc', self: 'Bản thân' } as const;

const GROUP: ColumnDef = {
  header: 'Nhóm',
  field: 'group',
  type: 'enum',
  required: true,
  values: [
    { value: 'work', label: GROUP_LABELS.work },
    { value: 'self', label: GROUP_LABELS.self },
  ],
};

const PRIORITY: ColumnDef = {
  header: 'Ưu tiên',
  field: 'priority',
  type: 'enum',
  required: true,
  values: [
    { value: 'high', label: 'Cao' },
    { value: 'medium', label: 'Vừa' },
    { value: 'low', label: 'Thấp' },
  ],
};

const NOTIFY: ColumnDef = {
  header: 'Nhắc việc',
  field: 'notify',
  type: 'enum',
  values: [
    { value: 'on', label: 'Bật' },
    { value: 'off', label: 'Tắt' },
  ],
};

const WEEK = (header: string, field: string): ColumnDef => ({
  header,
  field,
  type: 'int',
  required: true,
  min: 1,
  max: 12,
});

const CYCLE_REF: ColumnDef = {
  header: 'Chu kỳ',
  field: 'cycleId',
  type: 'text',
  required: true,
  ref: { table: 'cycles', by: 'name' },
};

/** Cột mã cha (nhập tay) kèm cột tên cha chỉ để xem ngay bên cạnh. */
const PARENT = (
  codeHeader: string,
  nameHeader: string,
  field: string,
  table: string,
  required = false,
): ColumnDef[] => [
  { header: codeHeader, field, type: 'text', required, ref: { table, by: 'id' } },
  {
    header: nameHeader,
    field,
    type: 'text',
    readOnly: true,
    optional: true,
    ref: { table, by: 'name' },
  },
];

const DONE_AT: ColumnDef = { header: 'Xong lúc', field: 'doneAt', type: 'text' };

// ---- Sắp xếp và kiểm tra dùng chung ----

function cmp(x: unknown, y: unknown): number {
  const ex = x == null || x === '';
  const ey = y == null || y === '';
  if (ex || ey) return ex === ey ? 0 : ex ? 1 : -1; // trống xuống cuối
  if (typeof x === 'number' && typeof y === 'number') return x - y;
  const a = String(x);
  const b = String(y);
  return a === b ? 0 : a < b ? -1 : 1;
}

const by =
  (...fields: string[]) =>
  (a: Rec, b: Rec): number => {
    for (const f of fields) {
      const d = cmp(a[f], b[f]);
      if (d !== 0) return d;
    }
    return 0;
  };

const all =
  (...checks: Check[]): Check =>
  (rec, ctx) => {
    for (const c of checks) {
      const m = c(rec, ctx);
      if (m) return m;
    }
    return null;
  };

/**
 * Trường `field` (cũng là `nameField` của bảng) không trùng bản ghi khác.
 * Bỏ qua kết quả chỉ khớp tên cũ (bản ghi đó nay đã mang tên khác).
 */
const unique =
  (table: string, field: string, what: string): Check =>
  (rec, ctx) => {
    const v = String(rec[field] ?? '');
    if (v === '') return null;
    const hit = ctx.idByName(table, v);
    if (hit === 'ambiguous') return `${what} "${v}" bị trùng`;
    if (hit !== null && hit !== rec.id && ctx.nameOf(table, hit) === v)
      return `${what} "${v}" bị trùng`;
    return null;
  };

const timeOrder: Check = (rec) =>
  rec.start && rec.end && String(rec.end) <= String(rec.start) ? 'Kết thúc phải sau Bắt đầu' : null;

const instant =
  (field: string, header: string): Check =>
  (rec) => {
    const v = String(rec[field] ?? '');
    return v !== '' && Number.isNaN(Date.parse(v))
      ? `${header}: phải là thời điểm, ví dụ 2026-12-31T20:00:00Z`
      : null;
  };

/** Bảng `idFrom`: dòng đã có Mã không đổi được trường làm nên mã. */
const sameId =
  (idFrom: (rec: Rec) => string, what: string): Check =>
  (rec) =>
    rec.id !== undefined && rec.id !== idFrom(rec)
      ? `Không đổi được ${what} của dòng đã có; hãy thêm dòng mới`
      : null;

// ---- Các bảng ----

export const VISIONS: TableDef = {
  key: 'visions',
  sheet: 'Tầm nhìn',
  prefix: 'vs',
  nameField: 'group',
  cols: [GROUP, { header: 'Tầm nhìn', field: 'text', type: 'longtext' }],
  sort: by('group'),
  validate: (rec, ctx) =>
    unique('visions', 'group', 'Nhóm')(rec, ctx)
      ? 'Mỗi nhóm chỉ có một tầm nhìn; nhóm này đã có'
      : null,
};

export const MILESTONES: TableDef = {
  key: 'milestones',
  sheet: 'Mốc',
  prefix: 'ms',
  nameField: 'name',
  cols: [
    { header: 'Tên mốc', field: 'name', type: 'text', required: true, maxLength: 60 },
    { header: 'Số năm', field: 'years', type: 'int', min: 1, max: 100 },
    { header: 'Thứ tự', field: 'order', type: 'int' },
  ],
  sort: by('order', 'years', 'name'),
  validate: unique('milestones', 'name', 'Tên mốc'),
};

export const AREAS: TableDef = {
  key: 'areas',
  sheet: 'Lĩnh vực',
  prefix: 'ar',
  nameField: 'name',
  cols: [
    GROUP,
    { header: 'Tên lĩnh vực', field: 'name', type: 'text', required: true, maxLength: 80 },
  ],
  sort: by('group', 'name'),
};

export const LONG_GOALS: TableDef = {
  key: 'longGoals',
  sheet: 'Mục tiêu dài hạn',
  prefix: 'lg',
  nameField: 'name',
  cols: [
    GROUP,
    {
      header: 'Mốc',
      field: 'milestoneId',
      type: 'text',
      required: true,
      ref: { table: 'milestones', by: 'name' },
    },
    ...PARENT('Mã lĩnh vực', 'Tên lĩnh vực', 'areaId', 'areas'),
    ...PARENT('Mã mục tiêu cha', 'Tên mục tiêu cha', 'parentId', 'longGoals'),
    { header: 'Tên mục tiêu', field: 'name', type: 'text', required: true },
    { header: 'Vì sao', field: 'why', type: 'longtext' },
    { header: 'Hạn', field: 'due', type: 'date' },
    {
      header: 'Trạng thái',
      field: 'status',
      type: 'enum',
      required: true,
      values: [
        { value: 'active', label: 'Đang theo đuổi' },
        { value: 'achieved', label: 'Đã đạt' },
        { value: 'dropped', label: 'Đã bỏ' },
      ],
    },
  ],
  sort: by('group', 'name'),
  validate: (rec) =>
    rec.parentId && rec.parentId === rec.id ? 'Mục tiêu không làm cha của chính nó' : null,
};

export const CYCLES: TableDef = {
  key: 'cycles',
  sheet: 'Chu kỳ',
  prefix: 'cy',
  nameField: 'name',
  cols: [
    { header: 'Tên chu kỳ', field: 'name', type: 'text', required: true, maxLength: 80 },
    { header: 'Bắt đầu', field: 'start', type: 'date', required: true },
    { header: 'Tầm nhìn', field: 'vision', type: 'longtext' },
    {
      header: `Ngưỡng ${GROUP_LABELS.work} %`,
      field: 'thresholdWork',
      type: 'int',
      min: 0,
      max: 100,
    },
    {
      header: `Ngưỡng ${GROUP_LABELS.self} %`,
      field: 'thresholdSelf',
      type: 'int',
      min: 0,
      max: 100,
    },
    { header: 'Đóng lúc', field: 'closedAt', type: 'text' },
  ],
  sort: by('start', 'name'),
  validate: all(unique('cycles', 'name', 'Tên chu kỳ'), instant('closedAt', 'Đóng lúc')),
};

export const GOALS: TableDef = {
  key: 'goals',
  sheet: 'Mục tiêu 12 tuần',
  prefix: 'gl',
  nameField: 'name',
  cols: [
    CYCLE_REF,
    GROUP,
    ...PARENT('Mã mục tiêu dài hạn', 'Tên mục tiêu dài hạn', 'longGoalId', 'longGoals'),
    ...PARENT('Mã lĩnh vực', 'Tên lĩnh vực', 'areaId', 'areas'),
    { header: 'Tên mục tiêu', field: 'name', type: 'text', required: true },
    { header: 'Vì sao', field: 'why', type: 'longtext' },
    { header: 'Chỉ số', field: 'metric', type: 'text' },
    { header: 'Giá trị đầu', field: 'start', type: 'number' },
    { header: 'Hiện tại', field: 'current', type: 'number' },
    { header: 'Đích', field: 'target', type: 'number' },
    { header: 'Đơn vị', field: 'unit', type: 'text' },
    { header: 'Đã đạt', field: 'achieved', type: 'bool' },
  ],
  sort: by('cycleId', 'group', 'name'),
  // Không chặn trùng tên: `validate` không thấy chu kỳ của bản ghi khác, còn Nhiệm vụ 12 tuần gọi mục tiêu theo Mã,
  // nên tên mục tiêu được lặp giữa các chu kỳ.
};

export const TACTICS: TableDef = {
  key: 'tactics',
  sheet: 'Nhiệm vụ 12 tuần',
  prefix: 'tc',
  nameField: 'name',
  cols: [
    ...PARENT('Mã mục tiêu', 'Tên mục tiêu', 'goalId', 'goals', true),
    {
      header: 'Loại',
      field: 'kind',
      type: 'enum',
      required: true,
      values: [
        { value: 'habit', label: 'Thói quen hằng ngày' },
        { value: 'weekly', label: 'Theo tuần' },
      ],
    },
    { header: 'Tên nhiệm vụ', field: 'name', type: 'text', required: true },
    { header: 'Mô tả', field: 'desc', type: 'longtext' },
    PRIORITY,
    WEEK('Từ tuần', 'fromWeek'),
    WEEK('Đến tuần', 'toWeek'),
    { header: 'Các ngày', field: 'days', type: 'weekdays' },
    { header: 'Buổi/tuần', field: 'sessions', type: 'int', min: 1, max: 7 },
    { header: 'Bắt đầu', field: 'start', type: 'time' },
    { header: 'Kết thúc', field: 'end', type: 'time' },
    { header: 'Đang dùng', field: 'active', type: 'bool', defaultNew: true },
    NOTIFY,
  ],
  sort: by('goalId', 'fromWeek', 'name'),
  validate: all(
    (rec) =>
      Number(rec.fromWeek) > Number(rec.toWeek) ? 'Từ tuần phải nhỏ hơn hoặc bằng Đến tuần' : null,
    timeOrder,
  ),
};

export const WEEK_TASKS: TableDef = {
  key: 'weekTasks',
  sheet: 'Nhiệm vụ tuần',
  prefix: 'wt',
  nameField: 'name',
  cols: [
    ...PARENT('Mã nhiệm vụ 12 tuần', 'Tên nhiệm vụ 12 tuần', 'tacticId', 'tactics', true),
    WEEK('Tuần', 'week'),
    { header: 'Tên nhiệm vụ', field: 'name', type: 'text', required: true },
    { header: 'Mô tả', field: 'desc', type: 'longtext' },
    PRIORITY,
    { header: 'Các bước', field: 'steps', type: 'lines' },
    { header: 'Các ngày', field: 'days', type: 'weekdays' },
    { header: 'Bắt đầu', field: 'start', type: 'time' },
    { header: 'Kết thúc', field: 'end', type: 'time' },
  ],
  sort: by('week', 'tacticId', 'name'),
  validate: timeOrder,
};

const PERCENTS = [0, 25, 50, 75, 100];

export const DAY_TASKS: TableDef = {
  key: 'dayTasks',
  sheet: 'Việc ngày',
  prefix: 'dt',
  nameField: 'name',
  cols: [
    ...PARENT('Mã nhiệm vụ tuần', 'Tên nhiệm vụ tuần', 'weekTaskId', 'weekTasks', true),
    { header: 'Ngày', field: 'date', type: 'date', required: true },
    { header: 'Bắt đầu', field: 'start', type: 'time', required: true },
    { header: 'Kết thúc', field: 'end', type: 'time', required: true },
    { header: 'Tên việc', field: 'name', type: 'text' },
    { header: 'Mô tả', field: 'desc', type: 'longtext' },
    PRIORITY,
    { header: 'Đánh giá %', field: 'percent', type: 'int', min: 0, max: 100 },
    { header: 'Nhận xét', field: 'feedback', type: 'longtext' },
    NOTIFY,
  ],
  sort: by('date', 'start', 'end', 'name'),
  validate: all(
    (rec) =>
      rec.percent != null && !PERCENTS.includes(Number(rec.percent))
        ? 'Đánh giá % phải là 0, 25, 50, 75 hoặc 100'
        : null,
    timeOrder,
  ),
};

export const BLOCKS: TableDef = {
  key: 'blocks',
  sheet: 'Khối thời gian',
  prefix: 'bl',
  nameField: 'name',
  cols: [
    CYCLE_REF,
    WEEK('Tuần', 'week'),
    { header: 'Tên khối', field: 'name', type: 'text', required: true, maxLength: 60 },
    {
      header: 'Màu',
      field: 'color',
      type: 'enum',
      required: true,
      values: [
        { value: 'green', label: 'Xanh lá' },
        { value: 'blue', label: 'Xanh dương' },
        { value: 'orange', label: 'Cam' },
        { value: 'purple', label: 'Tím' },
        { value: 'pink', label: 'Hồng' },
        { value: 'teal', label: 'Xanh ngọc' },
        { value: 'gray', label: 'Xám' },
        { value: 'red', label: 'Đỏ' },
      ],
    },
    { header: 'Các ngày', field: 'days', type: 'weekdays' },
    { header: 'Bắt đầu', field: 'start', type: 'time', required: true },
    { header: 'Kết thúc', field: 'end', type: 'time', required: true },
    { header: 'Ghi chú', field: 'note', type: 'longtext' },
  ],
  sort: by('cycleId', 'week', 'start', 'name'),
  validate: timeOrder,
};

const dayId = (rec: Rec): string => String(rec.date ?? '');

export const DAY_REVIEWS: TableDef = {
  key: 'dayReviews',
  sheet: 'Tổng kết ngày',
  prefix: 'dr',
  cols: [
    { header: 'Ngày', field: 'date', type: 'date', required: true },
    { header: 'Biết ơn', field: 'gratitude', type: 'longtext' },
    { header: 'Một câu về hôm nay', field: 'oneSentence', type: 'text' },
    { header: 'Ghi chú', field: 'notes', type: 'longtext' },
    { header: 'Rảnh từ', field: 'freeFrom', type: 'time' },
    DONE_AT,
  ],
  idFrom: dayId,
  sort: by('date'),
  validate: all(sameId(dayId, 'ngày'), instant('doneAt', DONE_AT.header)),
};

const weekReviewId = (rec: Rec): string => `${String(rec.cycleId ?? '')}:${String(rec.week ?? '')}`;

export const WEEK_REVIEWS: TableDef = {
  key: 'weekReviews',
  sheet: 'Tổng kết tuần',
  prefix: 'wr',
  cols: [
    CYCLE_REF,
    WEEK('Tuần', 'week'),
    { header: 'Làm tốt', field: 'good', type: 'longtext' },
    { header: 'Cản trở', field: 'obstacles', type: 'longtext' },
    { header: 'Điều chỉnh', field: 'adjust', type: 'longtext' },
    { header: 'Cam kết tuần sau', field: 'commit', type: 'longtext' },
    DONE_AT,
  ],
  idFrom: weekReviewId,
  sort: by('cycleId', 'week'),
  validate: all(sameId(weekReviewId, 'chu kỳ hay tuần'), instant('doneAt', DONE_AT.header)),
};

const cycleReviewId = (rec: Rec): string => String(rec.cycleId ?? '');

export const CYCLE_REVIEWS: TableDef = {
  key: 'cycleReviews',
  sheet: 'Tổng kết chu kỳ',
  prefix: 'cr',
  cols: [
    CYCLE_REF,
    { header: 'Bài học', field: 'lessons', type: 'longtext' },
    { header: 'Mang sang chu kỳ sau', field: 'carryOver', type: 'longtext' },
    DONE_AT,
  ],
  idFrom: cycleReviewId,
  sort: by('cycleId'),
  validate: all(sameId(cycleReviewId, 'chu kỳ'), instant('doneAt', DONE_AT.header)),
};

export const DIARY: TableDef = {
  key: 'diary',
  sheet: 'Nhật ký',
  prefix: 'di',
  cols: [
    { header: 'Ngày', field: 'date', type: 'date', required: true },
    { header: 'Tiêu đề', field: 'title', type: 'text', maxLength: 120 },
    { header: 'Nội dung', field: 'body', type: 'longtext', maxLength: 10000 },
  ],
  idFrom: dayId,
  sort: by('date'),
  validate: all(sameId(dayId, 'ngày'), (rec) =>
    !rec.title && !rec.body ? 'Bài nhật ký trống' : null,
  ),
};

/** Thứ tự cha → con (cũng là thứ tự trang trên Sheet). Cài đặt chưa lên Sheet: chỉ có trong bản sao lưu. */
export const PLAN_TABLES: TableDef[] = [
  VISIONS,
  MILESTONES,
  AREAS,
  LONG_GOALS,
  CYCLES,
  GOALS,
  TACTICS,
  WEEK_TASKS,
  DAY_TASKS,
  BLOCKS,
  DAY_REVIEWS,
  WEEK_REVIEWS,
  CYCLE_REVIEWS,
  DIARY,
];

/** Tên store trong máy, cùng thứ tự với `PLAN_TABLES`. */
export const PLAN_STORES: string[] = PLAN_TABLES.map((t) => t.key);
