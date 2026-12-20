// Các trang sửa được của Sheet Kế hoạch v2: nguồn duy nhất cho app (đồng bộ) và Apps Script (`npm run build:gas`).
// Thứ tự cha → con (mốc và mặt trước kế hoạch dài hạn, kế hoạch dài hạn trước mục tiêu 12 tuần). Người dùng không thấy Mã (cột đầu bị script ẩn): mọi cha đều được chọn theo tên, trong phạm vi.
// `ref.scope` là tiêu đề các cột có ở cả bảng con lẫn bảng cha (Nhóm, Chu kỳ, Mục tiêu…); chữ trong ô phạm vi của dòng con
// phải khớp ô cùng tiêu đề của cha. Phạm vi nằm ở cột thật của con (Nhóm, Chu kỳ) hoặc ở cột ảo (`virtual`): script ghi từ
// chuỗi cha, app chỉ đọc để thu hẹp việc tìm, không lưu. Chỗ nào cần tên duy nhất trong phạm vi thì `validate` kiểm.
import type { ColumnDef, RefLookup, TableDef } from '../../core/sheet/types';
import { DEFAULT_AREAS, DEFAULT_MILESTONES } from '../model/life-defaults';
import { GROUP_LABELS } from '../model/settings';
import { PLAN_WEEKS, REVIEW_WEEK } from '../model/weeks';

type Rec = Record<string, unknown>;
type Check = (rec: Rec, ctx: RefLookup) => string | null;

const GROUP: ColumnDef = {
  header: 'Nhóm',
  field: 'group',
  type: 'enum',
  required: true,
  values: [
    { value: 'work', label: GROUP_LABELS.work, aka: ['Công việc', 'Công ty'] },
    { value: 'self', label: GROUP_LABELS.self, aka: ['Bản thân', 'Cá nhân'] },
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

const WEEK = (header: string, field: string, max: number): ColumnDef => ({
  header,
  field,
  type: 'int',
  required: true,
  min: 1,
  max,
});

const CYCLE_REF: ColumnDef = {
  header: 'Chu kỳ',
  field: 'cycleId',
  type: 'text',
  required: true,
  ref: { table: 'cycles', by: 'name' },
};

/** Cột chọn cha theo tên, trong phạm vi `scope`. */
const PARENT = (
  header: string,
  field: string,
  table: string,
  scope: string[] = [],
  required = false,
  aka: string[] = [],
): ColumnDef => ({
  header,
  field,
  type: 'text',
  required,
  ref: { table, by: 'name', ...(scope.length ? { scope } : {}) },
  ...(aka.length ? { aka } : {}),
});

/** Cột ảo: script ghi từ chuỗi cha để người dùng thấy và chọn phạm vi; không lưu. */
const SCOPE = (
  header: string,
  from: string,
  hops: { table: string; field: string }[],
  table?: string,
): ColumnDef => ({
  header,
  field: `~${header}`,
  type: table ? 'text' : 'int',
  optional: true,
  virtual: { from, hops },
  ...(table ? { ref: { table, by: 'name' as const } } : {}),
});

const DONE_AT: ColumnDef = { header: 'Xong lúc', field: 'doneAt', type: 'text' };

/** Suy xét trước khi theo đuổi; chung cho mục tiêu trung hạn và mục tiêu 12 tuần. */
const REFLECT: ColumnDef[] = [
  { header: 'Đánh đổi', field: 'tradeoff', type: 'longtext', optional: true },
  { header: 'Trở ngại', field: 'obstacle', type: 'longtext', optional: true },
  { header: 'Giải pháp', field: 'solution', type: 'longtext', optional: true },
];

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
 * Trường `field` (cũng là `nameField` của bảng) không trùng bản ghi khác có cùng các trường `within`
 * (phạm vi mà bảng con gọi theo tên).
 */
const unique =
  (table: string, field: string, what: string, within: string[] = []): Check =>
  (rec, ctx) => {
    const v = String(rec[field] ?? '');
    if (v === '') return null;
    const dup = ctx
      .idsByName(table, v)
      .some((id) => id !== rec.id && within.every((f) => ctx.get(table, id)?.[f] === rec[f]));
    return dup ? `${what} "${v}" bị trùng` : null;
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

export const MILESTONES: TableDef = {
  key: 'milestones',
  sheet: 'Mốc',
  prefix: 'ms',
  nameField: 'name',
  cols: [
    { header: 'Tên mốc', field: 'name', type: 'text', required: true, maxLength: 60 },
    { header: 'Số năm', field: 'years', type: 'int', min: 1, max: 100 },
    { header: 'STT', field: 'order', type: 'int' },
  ],
  sort: by('order', 'years', 'name'),
  validate: unique('milestones', 'name', 'Tên mốc'),
  // Mốc có sẵn của bản cài mới: còn nguyên và chưa kế hoạch nào dùng thì Sheet đã có dòng khác sẽ thay nó.
  untouchedSeed: (rec, local) => {
    const d = DEFAULT_MILESTONES.find((m) => m.id === rec.id);
    return (
      !!d &&
      rec.name === d.name &&
      rec.years === d.years &&
      !(local.longGoals ?? []).some((g) => (g as unknown as Rec).milestoneId === d.id)
    );
  },
};

export const AREAS: TableDef = {
  key: 'areas',
  sheet: 'Lĩnh vực cuộc sống',
  aka: ['Mặt cuộc sống'],
  prefix: 'ar',
  nameField: 'name',
  // Trang thay cho `Lĩnh vực` và `Tầm nhìn` (không đọc, không ghi nữa): script cũ không có trang này thì dừng đồng bộ.
  must: true,
  cols: [
    {
      header: 'Tên lĩnh vực',
      field: 'name',
      type: 'text',
      required: true,
      maxLength: 80,
      aka: ['Tên mặt'],
    },
    { header: 'Khát vọng dài hạn', field: 'vision', type: 'longtext', aka: ['Mong muốn'] },
    { header: 'STT', field: 'order', type: 'int' },
  ],
  sort: by('order', 'name'),
  validate: unique('areas', 'name', 'Tên lĩnh vực'),
  // Mặt có sẵn của bản cài mới: chưa đổi tên, chưa viết mong muốn, chưa kế hoạch hay mục tiêu 12 tuần nào gắn vào.
  untouchedSeed: (rec, local) => {
    const d = DEFAULT_AREAS.find((a) => a.id === rec.id);
    return (
      !!d &&
      rec.name === d.name &&
      String(rec.vision ?? '').trim() === '' &&
      ![...(local.longGoals ?? []), ...(local.goals ?? [])].some(
        (g) => (g as unknown as Rec).areaId === d.id,
      )
    );
  },
};

export const LONG_GOALS: TableDef = {
  key: 'longGoals',
  sheet: 'Mục tiêu trung hạn',
  aka: ['Kế hoạch dài hạn'],
  prefix: 'lg',
  nameField: 'name',
  must: true,
  cols: [
    PARENT('Lĩnh vực', 'areaId', 'areas', [], true, ['Mặt']),
    {
      header: 'Thời hạn',
      field: 'milestoneId',
      type: 'text',
      required: true,
      ref: { table: 'milestones', by: 'name' },
      aka: ['Mốc'],
    },
    PARENT('Mục tiêu cha', 'parentId', 'longGoals', [], false, ['Kế hoạch cha']),
    {
      header: 'Tên mục tiêu',
      field: 'name',
      type: 'text',
      required: true,
      aka: ['Tên kế hoạch'],
    },
    { header: 'Lý do', field: 'why', type: 'longtext', aka: ['Vì sao'] },
    { header: 'Ngày kết thúc', field: 'due', type: 'date', aka: ['Hạn'] },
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
    // Cột thêm sau: luôn đặt cuối (mốc đồng bộ cũ so theo vị trí) và `optional` (Sheet cũ chưa có cột vẫn đọc được).
    { header: 'Ngày bắt đầu', field: 'startOn', type: 'date', optional: true },
    { header: 'Tiêu chí hoàn thành', field: 'criteria', type: 'longtext', optional: true },
    { header: 'Chỉ số ban đầu', field: 'metricFrom', type: 'number', optional: true },
    { header: 'Chỉ số hiện tại', field: 'metricNow', type: 'number', optional: true },
    { header: 'Chỉ số đích', field: 'metricTo', type: 'number', optional: true },
    { header: 'Đơn vị', field: 'unit', type: 'text', optional: true },
    ...REFLECT,
  ],
  sort: by('areaId', 'name'),
  validate: all(
    (rec) =>
      rec.parentId && rec.parentId === rec.id ? 'Mục tiêu không làm cha của chính nó' : null,
    unique('longGoals', 'name', 'Tên mục tiêu'),
  ),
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
      aka: ['Ngưỡng Công việc %'],
      type: 'int',
      min: 0,
      max: 100,
    },
    {
      header: `Ngưỡng ${GROUP_LABELS.self} %`,
      field: 'thresholdSelf',
      aka: ['Ngưỡng Bản thân %'],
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
    PARENT('Mục tiêu trung hạn', 'longGoalId', 'longGoals', [], false, [
      'Kế hoạch dài hạn',
      'Mục tiêu dài hạn',
    ]),
    PARENT('Lĩnh vực', 'areaId', 'areas', [], false, ['Mặt']),
    { header: 'Tên mục tiêu', field: 'name', type: 'text', required: true },
    { header: 'Lý do', field: 'why', type: 'longtext', aka: ['Vì sao'] },
    { header: 'Chỉ số', field: 'metric', type: 'text' },
    { header: 'Giá trị đầu', field: 'start', type: 'number' },
    { header: 'Hiện tại', field: 'current', type: 'number' },
    { header: 'Đích', field: 'target', type: 'number' },
    { header: 'Đơn vị', field: 'unit', type: 'text' },
    { header: 'Đã đạt', field: 'achieved', type: 'bool' },
    ...REFLECT,
  ],
  sort: by('cycleId', 'group', 'name'),
  // Tên mục tiêu được lặp giữa các chu kỳ (Nhiệm vụ 12 tuần chọn theo Chu kỳ + Mục tiêu), không lặp trong một chu kỳ.
  validate: unique('goals', 'name', 'Tên mục tiêu', ['cycleId']),
};

export const TACTICS: TableDef = {
  key: 'tactics',
  sheet: 'Nhiệm vụ 12 tuần',
  prefix: 'tc',
  nameField: 'name',
  cols: [
    SCOPE('Chu kỳ', 'goalId', [{ table: 'goals', field: 'cycleId' }], 'cycles'),
    PARENT('Mục tiêu', 'goalId', 'goals', ['Chu kỳ'], true),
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
    WEEK('Từ tuần', 'fromWeek', PLAN_WEEKS),
    WEEK('Đến tuần', 'toWeek', PLAN_WEEKS),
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
    unique('tactics', 'name', 'Tên nhiệm vụ', ['goalId']),
  ),
};

export const STEPS: TableDef = {
  key: 'steps',
  sheet: 'Bước',
  prefix: 'st',
  nameField: 'name',
  // Trang thêm sau: script cũ có thể chưa có (engine xử lý ở Task 4).
  late: true,
  cols: [
    SCOPE(
      'Chu kỳ',
      'tacticId',
      [
        { table: 'tactics', field: 'goalId' },
        { table: 'goals', field: 'cycleId' },
      ],
      'cycles',
    ),
    SCOPE('Mục tiêu', 'tacticId', [{ table: 'tactics', field: 'goalId' }], 'goals'),
    PARENT('Nhiệm vụ 12 tuần', 'tacticId', 'tactics', ['Chu kỳ', 'Mục tiêu'], true),
    { header: 'Tên bước', field: 'name', type: 'text', required: true, maxLength: 200 },
    { header: 'STT', field: 'order', type: 'int' },
    { header: 'Xong', field: 'done', type: 'bool' },
    { header: 'Xong ngày', field: 'doneOn', type: 'date' },
  ],
  sort: by('tacticId', 'order', 'name'),
  validate: unique('steps', 'name', 'Tên bước', ['tacticId']),
};

export const WEEK_TASKS: TableDef = {
  key: 'weekTasks',
  sheet: 'Nhiệm vụ tuần',
  prefix: 'wt',
  nameField: 'name',
  cols: [
    SCOPE(
      'Chu kỳ',
      'tacticId',
      [
        { table: 'tactics', field: 'goalId' },
        { table: 'goals', field: 'cycleId' },
      ],
      'cycles',
    ),
    SCOPE('Mục tiêu', 'tacticId', [{ table: 'tactics', field: 'goalId' }], 'goals'),
    PARENT('Nhiệm vụ 12 tuần', 'tacticId', 'tactics', ['Chu kỳ', 'Mục tiêu'], true),
    WEEK('Tuần', 'week', REVIEW_WEEK),
    { header: 'Tên nhiệm vụ', field: 'name', type: 'text', required: true },
    { header: 'Mô tả', field: 'desc', type: 'longtext' },
    PRIORITY,
    { header: 'Các bước', field: 'steps', type: 'lines' },
    { header: 'Các ngày', field: 'days', type: 'weekdays' },
    { header: 'Bắt đầu', field: 'start', type: 'time' },
    { header: 'Kết thúc', field: 'end', type: 'time' },
  ],
  sort: by('week', 'tacticId', 'name'),
  // Không chặn trùng tên: chỉ khi Việc ngày gọi đúng nhiệm vụ đó theo tên mà trùng thì mới bị từ chối ("trùng").
  validate: timeOrder,
};

const PERCENTS = [0, 25, 50, 75, 100];

export const DAY_TASKS: TableDef = {
  key: 'dayTasks',
  sheet: 'Việc ngày',
  prefix: 'dt',
  nameField: 'name',
  cols: [
    SCOPE(
      'Chu kỳ',
      'weekTaskId',
      [
        { table: 'weekTasks', field: 'tacticId' },
        { table: 'tactics', field: 'goalId' },
        { table: 'goals', field: 'cycleId' },
      ],
      'cycles',
    ),
    SCOPE(
      'Mục tiêu',
      'weekTaskId',
      [
        { table: 'weekTasks', field: 'tacticId' },
        { table: 'tactics', field: 'goalId' },
      ],
      'goals',
    ),
    SCOPE('Nhiệm vụ 12 tuần', 'weekTaskId', [{ table: 'weekTasks', field: 'tacticId' }], 'tactics'),
    SCOPE('Tuần', 'weekTaskId', [{ table: 'weekTasks', field: 'week' }]),
    PARENT(
      'Nhiệm vụ tuần',
      'weekTaskId',
      'weekTasks',
      ['Chu kỳ', 'Mục tiêu', 'Nhiệm vụ 12 tuần', 'Tuần'],
      true,
    ),
    { header: 'Ngày', field: 'date', type: 'date', required: true },
    { header: 'Bắt đầu', field: 'start', type: 'time', required: true },
    { header: 'Kết thúc', field: 'end', type: 'time', required: true },
    { header: 'Tên việc', field: 'name', type: 'text' },
    { header: 'Mô tả', field: 'desc', type: 'longtext' },
    { header: 'Các bước', field: 'steps', type: 'lines', optional: true },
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
    WEEK('Tuần', 'week', REVIEW_WEEK),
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
    WEEK('Tuần', 'week', PLAN_WEEKS),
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
  MILESTONES,
  AREAS,
  LONG_GOALS,
  CYCLES,
  GOALS,
  TACTICS,
  STEPS,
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
