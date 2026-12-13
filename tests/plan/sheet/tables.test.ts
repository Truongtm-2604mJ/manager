import { gasSpec } from '../../../scripts/build-gas';
import { headersOf } from '../../../src/core/sheet/cells';
import type { RefLookup, TableDef } from '../../../src/core/sheet/types';
import { TECH } from '../../../src/core/sheet/types';
import { planGuideRows } from '../../../src/plan/sheet/guide';
import {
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
  VISIONS,
  WEEK_REVIEWS,
} from '../../../src/plan/sheet/tables';

const SHEETS = [
  'Tầm nhìn',
  'Mốc',
  'Lĩnh vực',
  'Mục tiêu dài hạn',
  'Chu kỳ',
  'Mục tiêu 12 tuần',
  'Nhiệm vụ 12 tuần',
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
      'visions',
      'milestones',
      'areas',
      'longGoals',
      'cycles',
      'goals',
      'tactics',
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
    // Nhóm hiển thị tên tiếng Việt.
    expect(col(VISIONS, 'group').values?.map((v) => v.label)).toEqual(['Công việc', 'Bản thân']);
  });

  it('mọi ref trỏ tới bảng đứng trước (chỉ Mục tiêu dài hạn được trỏ về chính nó)', () => {
    PLAN_TABLES.forEach((t, i) => {
      for (const c of t.cols.filter((x) => x.ref)) {
        const j = PLAN_TABLES.findIndex((p) => p.key === c.ref!.table);
        expect(j, `${t.key}.${c.field}`).toBeGreaterThanOrEqual(0);
        if (j === i) expect(`${t.key}.${c.field}`).toBe('longGoals.parentId');
        else expect(j, `${t.key}.${c.field}`).toBeLessThan(i);
      }
    });
  });

  it('cha gọi theo tên thì tên đó duy nhất: có nameField và validate chặn trùng', () => {
    const byName = new Set(
      PLAN_TABLES.flatMap((t) =>
        t.cols.filter((c) => c.ref?.by === 'name' && !c.readOnly).map((c) => c.ref!.table),
      ),
    );
    expect([...byName].sort()).toEqual(['cycles', 'milestones']);
    for (const key of byName) {
      const t = PLAN_TABLES.find((x) => x.key === key)!;
      expect(t.nameField).toBe('name');
      const ctx = lookup({ [key]: { A: ['x1'] } });
      expect(t.validate?.({ name: 'A' }, ctx), `${key} dòng mới trùng tên`).toMatch(/trùng/);
      expect(t.validate?.({ id: 'x1', name: 'A' }, ctx)).toBeFalsy();
      expect(t.validate?.({ id: 'x2', name: 'A' }, ctx)).toMatch(/trùng/);
      expect(t.validate?.({ id: 'x2', name: 'B' }, ctx)).toBeFalsy();
      // Tên cũ của bản ghi nay đã đổi tên: không coi là trùng.
      const renamed = lookup({ [key]: { C: ['x1'] } });
      const stale = { ...renamed, idByName: () => 'x1' };
      expect(t.validate?.({ name: 'A' }, stale)).toBeFalsy();
    }
    expect(VISIONS.validate?.({ group: 'work' }, lookup({ visions: { work: ['vs1'] } }))).toMatch(
      /một tầm nhìn/,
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
    expect(text).toContain(`để trống cột ${TECH.id}`);
    expect(text).toContain('Mã mục tiêu: ghi Mã ở trang Mục tiêu 12 tuần');
    expect(text).not.toContain('(xem)');
    expect(text).toContain('Mã nhiệm vụ tuần: ghi Mã ở trang Nhiệm vụ tuần');
    expect(text).toContain('YYYY-MM-DD');
  });
});
