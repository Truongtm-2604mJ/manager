import { gasSpec } from '../../../scripts/build-gas';
import { fromCell, headersOf, recordToRow, rowVector } from '../../../src/core/sheet/cells';
import type { RefLookup, TableDef } from '../../../src/core/sheet/types';
import { TECH } from '../../../src/core/sheet/types';
import { planGuideRows } from '../../../src/plan/sheet/guide';
import {
  AREAS,
  BLOCKS,
  CYCLE_REVIEWS,
  CYCLES,
  DAY_REVIEWS,
  DAY_TASKS,
  DIARY,
  GOALS,
  LONG_GOALS,
  MILESTONES,
  PLAN_STORES,
  PLAN_TABLES,
  TACTICS,
  WEEK_REVIEWS,
  WEEK_TASKS,
} from '../../../src/plan/sheet/tables';

const SHEETS = [
  'Mốc',
  'Lĩnh vực cuộc sống',
  'Mục tiêu trung hạn',
  'Chu kỳ',
  'Mục tiêu 12 tuần',
  'Nhiệm vụ 12 tuần',
  'Bước',
  'Nhiệm vụ tuần',
  'Việc ngày',
  'Khối thời gian',
  'Tổng kết ngày',
  'Tổng kết tuần',
  'Tổng kết chu kỳ',
  'Nhật ký',
];

const col = (t: TableDef, field: string) => {
  const c = t.cols.find((x) => x.field === field);
  if (!c) throw new Error(`${t.key}.${field}`);
  return c;
};

/** Bảng tra giả: `names[table][name]` = các mã mang tên đó trong máy. */
function lookup(names: Record<string, Record<string, string[]>>): RefLookup {
  return {
    exists: () => true,
    get: () => undefined,
    sheetOf: (t) => t,
    idsByName: (table, name) => names[table]?.[name] ?? [],
    idByName: (table, name) => {
      const ids = names[table]?.[name] ?? [];
      return ids.length === 0 ? null : ids.length > 1 ? 'ambiguous' : ids[0];
    },
    nameOf: (table, id) =>
      Object.entries(names[table] ?? {}).find(([, ids]) => ids.includes(id))?.[0] ?? '',
  };
}

describe('các trang Sheet của Kế hoạch', () => {
  it('DAT-06 có đủ 14 trang của các thực thể chính (Cài đặt để sau: chỉ trong bản sao lưu)', () => {
    expect(PLAN_TABLES.map((t) => t.sheet)).toEqual(SHEETS);
    expect(PLAN_STORES).toEqual([
      'milestones',
      'areas',
      'longGoals',
      'cycles',
      'goals',
      'tactics',
      'steps',
      'weekTasks',
      'dayTasks',
      'blocks',
      'dayReviews',
      'weekReviews',
      'cycleReviews',
      'diary',
    ]);
    expect(PLAN_TABLES.map((t) => t.sheet)).not.toContain('Cài đặt');
  });

  it('DAT-04 tiêu đề tiếng Việt, cột ngày/giờ đúng kiểu', () => {
    for (const t of PLAN_TABLES) {
      for (const c of t.cols) {
        expect(c.header, `${t.key}.${c.field}`).not.toBe(c.field);
        expect(c.header).toMatch(/^[\p{L}\d %/]+$/u);
      }
      const hs = headersOf(t);
      expect(hs[0]).toBe(TECH.id);
      expect(hs.slice(-3)).toEqual([TECH.del, TECH.stamp, TECH.note]);
    }
    const dates: [TableDef, string][] = [
      [LONG_GOALS, 'due'],
      [CYCLES, 'start'],
      [DAY_TASKS, 'date'],
      [DAY_REVIEWS, 'date'],
      [DIARY, 'date'],
    ];
    for (const [t, f] of dates) expect(col(t, f).type, `${t.key}.${f}`).toBe('date');
    for (const t of PLAN_TABLES)
      for (const f of ['start', 'end', 'freeFrom'])
        if (t !== CYCLES && t !== GOALS && t.cols.some((c) => c.field === f))
          expect(col(t, f).type, `${t.key}.${f}`).toBe('time');
    // Nhóm ghi Work / Personal trên Sheet.
    expect(col(GOALS, 'group').values?.map((v) => v.label)).toEqual(['Work', 'Personal']);
  });

  it('mọi ref trỏ tới bảng đứng trước (chỉ Mục tiêu trung hạn được trỏ về chính nó)', () => {
    PLAN_TABLES.forEach((t, i) => {
      for (const c of t.cols.filter((x) => x.ref)) {
        const j = PLAN_TABLES.findIndex((p) => p.key === c.ref!.table);
        expect(j, `${t.key}.${c.field}`).toBeGreaterThanOrEqual(0);
        if (j === i) expect(`${t.key}.${c.field}`).toBe('longGoals.parentId');
        else expect(j, `${t.key}.${c.field}`).toBeLessThan(i);
      }
    });
  });

  it('cha gọi theo tên thì tên đó duy nhất trong phạm vi của nó: validate chặn trùng', () => {
    const byName = new Set(
      PLAN_TABLES.flatMap((t) =>
        t.cols.filter((c) => c.ref?.by === 'name' && !c.readOnly).map((c) => c.ref!.table),
      ),
    );
    expect([...byName].sort()).toEqual([
      'areas',
      'cycles',
      'goals',
      'longGoals',
      'milestones',
      'tactics',
      'weekTasks',
    ]);
    // Không còn tham chiếu theo Mã: người dùng không thấy Mã.
    expect(PLAN_TABLES.flatMap((t) => t.cols).filter((c) => c.ref?.by === 'id')).toEqual([]);
    // Phạm vi duy nhất của từng cha: [trường tên khác bản ghi cùng phạm vi]
    const within: Record<string, Record<string, unknown>> = {
      milestones: {},
      cycles: {},
      areas: {},
      longGoals: {},
      goals: { cycleId: 'cy1' },
      tactics: { goalId: 'gl1' },
    };
    for (const key of byName) {
      if (key === 'weekTasks') continue; // trùng tên cho phép; Việc ngày báo "trùng" khi cần chọn
      const t = PLAN_TABLES.find((x) => x.key === key)!;
      expect(t.nameField).toBe('name');
      const ctx = lookup({ [key]: { A: ['x1'] } });
      const rec = { name: 'A', ...within[key] };
      // `lookup` giả không có bản ghi: `get` trả đúng phạm vi của bản ghi x1.
      const ctxIn = { ...ctx, get: () => ({ name: 'A', ...within[key] }) };
      expect(t.validate?.(rec, ctxIn), `${key} dòng mới trùng tên`).toMatch(/trùng/);
      expect(t.validate?.({ ...rec, id: 'x1' }, ctxIn)).toBeFalsy();
      expect(t.validate?.({ ...rec, id: 'x2' }, ctxIn)).toMatch(/trùng/);
      expect(t.validate?.({ ...rec, id: 'x2', name: 'B' }, ctxIn)).toBeFalsy();
    }
    // Cùng tên ở phạm vi khác thì không trùng (mục tiêu 12 tuần ở hai chu kỳ).
    const other = {
      ...lookup({ goals: { A: ['x1'] } }),
      get: () => ({ name: 'A', cycleId: 'cy2' }),
    };
    expect(GOALS.validate?.({ name: 'A', cycleId: 'cy1' }, other)).toBeFalsy();
  });

  it('ref theo tên có phạm vi: tiêu đề phạm vi có ở cả bảng con (cột thật hoặc ảo) lẫn bảng cha', () => {
    for (const t of PLAN_TABLES)
      for (const c of t.cols.filter((x) => x.ref?.scope)) {
        const parent = PLAN_TABLES.find((p) => p.key === c.ref!.table)!;
        for (const h of c.ref!.scope!) {
          expect(
            t.cols.some((x) => x.header === h),
            `${t.key}.${c.field} con có ${h}`,
          ).toBe(true);
          expect(
            parent.cols.some((x) => x.header === h),
            `${t.key}.${c.field} cha có ${h}`,
          ).toBe(true);
        }
      }
    // Cột ảo không lưu và không so sánh.
    const tactics = PLAN_TABLES.find((t) => t.key === 'tactics')!;
    expect(tactics.cols.find((c) => c.header === 'Chu kỳ')?.virtual).toBeTruthy();
    expect(rowVector(tactics, recordToRow(tactics, { goalId: 'gl1' }, lookup({})))).not.toContain(
      'Chu kỳ 1',
    );
  });

  it('tên trang không trùng, tiền tố mã không trùng, tiêu đề cột không trùng; dựng được SPEC', () => {
    expect(new Set(PLAN_TABLES.map((t) => t.sheet)).size).toBe(14);
    expect(new Set(PLAN_TABLES.map((t) => t.prefix)).size).toBe(14);
    expect(new Set(PLAN_TABLES.map((t) => t.key)).size).toBe(14);
    const spec = gasSpec('plan', PLAN_TABLES, 'x');
    expect(spec.sheets.map((s) => s.name)).toEqual(SHEETS);
  });

  it('idFrom: Tổng kết ngày, Nhật ký theo ngày; Tổng kết tuần theo chu kỳ:tuần; Tổng kết chu kỳ theo chu kỳ', () => {
    expect(DAY_REVIEWS.idFrom?.({ date: '2026-12-13' })).toBe('2026-12-13');
    expect(DIARY.idFrom?.({ date: '2026-12-13' })).toBe('2026-12-13');
    expect(WEEK_REVIEWS.idFrom?.({ cycleId: 'cy1', week: 3 })).toBe('cy1:3');
    expect(CYCLE_REVIEWS.idFrom?.({ cycleId: 'cy1' })).toBe('cy1');
    const ctx = lookup({});
    expect(DIARY.validate?.({ id: '2026-12-13', date: '2026-12-14', title: 'a' }, ctx)).toMatch(
      /Không đổi được ngày/,
    );
    expect(
      DIARY.validate?.({ id: '2026-12-13', date: '2026-12-13', title: '', body: '' }, ctx),
    ).toBe('Bài nhật ký trống');
  });

  it('kiểm tra từng dòng: giờ, tuần, đánh giá %, thời điểm, cha là chính nó', () => {
    const ctx = lookup({});
    expect(DAY_TASKS.validate?.({ start: '09:00', end: '08:00', percent: null }, ctx)).toMatch(
      /Kết thúc phải sau/,
    );
    expect(DAY_TASKS.validate?.({ start: '08:00', end: '09:00', percent: 30 }, ctx)).toMatch(
      /0, 25, 50, 75 hoặc 100/,
    );
    expect(DAY_TASKS.validate?.({ start: '08:00', end: '09:00', percent: 75 }, ctx)).toBeNull();
    expect(TACTICS.validate?.({ fromWeek: 5, toWeek: 2 }, ctx)).toMatch(/Từ tuần/);
    expect(CYCLES.validate?.({ name: 'C', closedAt: 'hôm qua' }, ctx)).toMatch(/Đóng lúc/);
    expect(LONG_GOALS.validate?.({ id: 'lg1', parentId: 'lg1' }, ctx)).toMatch(/chính nó/);
    expect(MILESTONES.cols.find((c) => c.field === 'years')?.required).toBeFalsy();
  });

  it('trang Hướng dẫn: cách sửa, cột kỹ thuật, dấu Xóa, dòng mới để trống Mã, cách ghi cha', () => {
    const text = planGuideRows()
      .map((r) => r.join(' | '))
      .join('\n');
    for (const h of [TECH.id, TECH.del, TECH.stamp, TECH.note]) expect(text).toContain(h);
    expect(text).toContain('Ghi x');
    expect(text).toContain('Cột Mã (ẩn) để trống');
    expect(text).toContain('dòng chép trở thành bản ghi mới');
    expect(text).toContain('danh sách thả xuống');
    expect(text).toContain('Mục tiêu: chọn tên ở trang Mục tiêu 12 tuần (thu hẹp theo Chu kỳ)');
    expect(text).toContain('Mục tiêu cha: chọn tên ở trang Mục tiêu trung hạn');
    expect(text).toContain('Lĩnh vực: chọn tên ở trang Lĩnh vực cuộc sống');
    expect(text).not.toContain('Tầm nhìn: chọn');
    expect(text).not.toContain('(xem)');
    expect(text).toContain('Nhiệm vụ tuần: chọn tên ở trang Nhiệm vụ tuần');
    expect(text).not.toContain('ghi Mã');
    expect(text).toContain('YYYY-MM-DD');
  });

  it('FR-DATA-03 cột Tuần nhận 13 cho việc tuần và khối, nhiệm vụ 12 tuần vẫn 1–12', () => {
    expect(col(WEEK_TASKS, 'week').max).toBe(13);
    expect(col(BLOCKS, 'week').max).toBe(13);
    expect(col(TACTICS, 'fromWeek').max).toBe(12);
    expect(col(TACTICS, 'toWeek').max).toBe(12);
    expect(col(WEEK_REVIEWS, 'week').max).toBe(12);
    const ctx = lookup({});
    expect(fromCell(col(WEEK_TASKS, 'week'), '13', ctx)).toBe(13);
    expect(() => fromCell(col(WEEK_TASKS, 'week'), '14', ctx)).toThrow();
    expect(fromCell(col(BLOCKS, 'week'), '13', ctx)).toBe(13);
    expect(() => fromCell(col(TACTICS, 'toWeek'), '13', ctx)).toThrow();
  });

  it('FR-STEP-09 bảng Bước ngay sau Nhiệm vụ 12 tuần; cột "Các bước" của Việc ngày là optional', () => {
    const keys = PLAN_TABLES.map((t) => t.key);
    expect(keys.indexOf('steps')).toBe(keys.indexOf('tactics') + 1);
    expect(col(DAY_TASKS, 'steps').optional).toBe(true);
    expect(col(DAY_TASKS, 'steps').header).toBe('Các bước');
  });

  it('trang Lĩnh vực cuộc sống và Mục tiêu trung hạn thay ba trang cũ; cả hai là trang bắt buộc', () => {
    expect(AREAS.cols.map((c) => c.header)).toEqual(['Tên lĩnh vực', 'Khát vọng dài hạn', 'STT']);
    expect(LONG_GOALS.cols.map((c) => c.header)).toEqual([
      'Lĩnh vực',
      'Thời hạn',
      'Mục tiêu cha',
      'Tên mục tiêu',
      'Lý do',
      'Ngày kết thúc',
      'Trạng thái',
      // Cột thêm sau nằm cuối và được phép thiếu: Sheet cũ vẫn đọc được, mốc cũ vẫn khớp vị trí.
      'Ngày bắt đầu',
      'Tiêu chí hoàn thành',
      'Chỉ số ban đầu',
      'Chỉ số hiện tại',
      'Chỉ số đích',
      'Đơn vị',
      'Đánh đổi',
      'Trở ngại',
      'Giải pháp',
    ]);
    expect(LONG_GOALS.cols.slice(7).every((c) => c.optional)).toBe(true);
    expect(GOALS.cols.slice(-3).every((c) => c.optional)).toBe(true);
    expect(AREAS.aka).toEqual(['Mặt cuộc sống']);
    expect(LONG_GOALS.aka).toEqual(['Kế hoạch dài hạn']);
    expect(AREAS.must).toBe(true);
    expect(LONG_GOALS.must).toBe(true);
    expect(col(LONG_GOALS, 'areaId').required).toBe(true);
    // Không còn phạm vi Nhóm: cha kế hoạch được khác lĩnh vực, tên kế hoạch duy nhất toàn bộ.
    expect(LONG_GOALS.cols.every((c) => !c.ref?.scope)).toBe(true);
    expect(
      PLAN_TABLES.some((t) => ['Tầm nhìn', 'Lĩnh vực', 'Mục tiêu dài hạn'].includes(t.sheet)),
    ).toBe(false);
    // Thứ tự đồng bộ để tham chiếu có đích: lĩnh vực và mốc → mục tiêu trung hạn → mục tiêu 12 tuần.
    const keys = PLAN_TABLES.map((t) => t.key);
    expect(keys.indexOf('areas')).toBeLessThan(keys.indexOf('longGoals'));
    expect(keys.indexOf('milestones')).toBeLessThan(keys.indexOf('longGoals'));
    expect(keys.indexOf('longGoals')).toBeLessThan(keys.indexOf('goals'));
  });

  it('Mục tiêu 12 tuần: Mục tiêu trung hạn và Lĩnh vực nhận tiêu đề cũ, không còn phạm vi Nhóm', () => {
    expect(col(GOALS, 'longGoalId')).toMatchObject({
      header: 'Mục tiêu trung hạn',
      aka: ['Kế hoạch dài hạn', 'Mục tiêu dài hạn'],
    });
    expect(col(GOALS, 'areaId')).toMatchObject({ header: 'Lĩnh vực', aka: ['Mặt'] });
    expect(col(GOALS, 'longGoalId').ref?.scope).toBeUndefined();
    expect(col(GOALS, 'areaId').ref?.scope).toBeUndefined();
    expect(col(GOALS, 'group').header).toBe('Nhóm');
    expect(CYCLES.cols.map((c) => c.header)).toContain('Ngưỡng Work %');
    expect(CYCLES.cols.map((c) => c.header)).toContain('Ngưỡng Personal %');
    const spec = gasSpec('plan', PLAN_TABLES, 'x');
    const goals = spec.sheets.find((s) => s.name === 'Mục tiêu 12 tuần')!;
    expect(goals.cols.find((c) => c.header === 'Lĩnh vực')?.aka).toEqual(['Mặt']);
  });

  it('untouchedSeed của lĩnh vực: chỉ khi còn mã mặc định, tên mặc định, mong muốn trống, và không kế hoạch hay mục tiêu 12 tuần trỏ tới', () => {
    const seed = AREAS.untouchedSeed!;
    const rec = { id: 'ar-tai-chinh', name: 'Tài chính', vision: '', order: 5 };
    expect(seed(rec, {})).toBe(true);
    expect(seed({ ...rec, vision: '   ' }, {})).toBe(true);
    expect(seed({ ...rec, vision: 'Đủ ăn' }, {})).toBe(false);
    expect(seed({ ...rec, name: 'Tiền bạc' }, {})).toBe(false);
    expect(seed({ ...rec, id: 'ar-moi', name: 'Tài chính' }, {})).toBe(false);
    const at = (areaId: string) => ({ id: 'x', areaId, createdAt: '', updatedAt: '' });
    expect(seed(rec, { longGoals: [at('ar-tai-chinh')] })).toBe(false);
    expect(seed(rec, { goals: [at('ar-tai-chinh')] })).toBe(false);
    expect(seed(rec, { longGoals: [at('ar-khac')], goals: [at('ar-khac')] })).toBe(true);
  });

  it('untouchedSeed của mốc: mã, tên và số năm còn mặc định, và chưa kế hoạch nào dùng', () => {
    const seed = MILESTONES.untouchedSeed!;
    const rec = { id: 'ms-3-nam', name: '3 năm', years: 3, order: 2 };
    expect(seed(rec, {})).toBe(true);
    expect(seed({ ...rec, order: 9 }, {})).toBe(true);
    expect(seed({ ...rec, name: 'Ba năm' }, {})).toBe(false);
    expect(seed({ ...rec, years: 4 }, {})).toBe(false);
    expect(seed({ ...rec, id: 'ms-khac' }, {})).toBe(false);
    const plan = (milestoneId: string) => ({ id: 'x', milestoneId, createdAt: '', updatedAt: '' });
    expect(seed(rec, { longGoals: [plan('ms-3-nam')] })).toBe(false);
    expect(seed(rec, { longGoals: [plan('ms-1-nam')] })).toBe(true);
  });

  it('Nhóm: đọc được bốn nhãn cũ, ghi Work / Personal; ngưỡng đổi tên có tiêu đề cũ làm aka', () => {
    const group = col(GOALS, 'group');
    const ctx = {} as RefLookup;
    for (const [text, v] of [
      ['Công việc', 'work'],
      ['Công ty', 'work'],
      ['công việc', 'work'],
      ['Bản thân', 'self'],
      ['Cá nhân', 'self'],
      ['Work', 'work'],
      ['personal', 'self'],
    ] as const)
      expect(fromCell(group, text, ctx), text).toBe(v);
    expect(group.values?.map((x) => x.label)).toEqual(['Work', 'Personal']);
    expect(col(CYCLES, 'thresholdWork')).toMatchObject({
      header: 'Ngưỡng Work %',
      aka: ['Ngưỡng Công việc %'],
    });
    expect(col(CYCLES, 'thresholdSelf')).toMatchObject({
      header: 'Ngưỡng Personal %',
      aka: ['Ngưỡng Bản thân %'],
    });
  });
});
