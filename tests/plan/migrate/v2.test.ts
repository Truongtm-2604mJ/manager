import { describe, expect, it } from 'vitest';
import type { BaseRecord, Snapshot } from '../../../src/core/storage/types';
import { DEFAULT_AREAS, DEFAULT_MILESTONES } from '../../../src/plan/model/life-defaults';
import { toV2 } from '../../../src/plan/migrate/v2';

type R = Record<string, unknown> & BaseRecord;
const T0 = '2026-03-01T00:00:00.000Z';
const NEW = '2026-12-20T00:00:00.000Z';
const rec = (id: string, extra: Record<string, unknown> = {}): R => ({
  id,
  createdAt: T0,
  updatedAt: T0,
  ...extra,
});
const snap = (stores: Record<string, R[]> = {}): Snapshot => ({ schemaVersion: 1, stores });
const run = (stores: Record<string, R[]> = {}): Record<string, R[]> =>
  toV2.up(snap(stores)).stores as Record<string, R[]>;
const byId = (list: R[], id: string): R => {
  const r = list.find((x) => x.id === id);
  if (!r) throw new Error(`thiếu ${id}`);
  return r;
};
const lg = (id: string, extra: Record<string, unknown> = {}): R =>
  rec(id, { group: 'work', milestoneId: 'ms-x', name: id, why: '', status: 'active', ...extra });

describe('toV2', () => {
  it('khai báo đích là phiên bản 2', () => {
    expect(toV2.to).toBe(2);
  });

  it('kho trống → 7 mặt đúng mã, tên, thứ tự; 3 mốc', () => {
    const out = run();
    expect(out.areas.map((a) => [a.id, a.name, a.order, a.vision])).toEqual([
      ['ar-the-chat', 'Thể chất', 1, ''],
      ['ar-tinh-than', 'Tinh thần', 2, ''],
      ['ar-tri-tue', 'Trí tuệ', 3, ''],
      ['ar-moi-quan-he', 'Mối quan hệ', 4, ''],
      ['ar-tai-chinh', 'Tài chính', 5, ''],
      ['ar-su-nghiep', 'Sự nghiệp', 6, ''],
      ['ar-ca-nhan', 'Cá nhân', 7, ''],
    ]);
    expect(out.areas.every((a) => a.createdAt === NEW && a.updatedAt === NEW)).toBe(true);
    expect(out.milestones.map((m) => [m.id, m.name, m.years, m.order])).toEqual([
      ['ms-1-nam', '1 năm', 1, 1],
      ['ms-3-nam', '3 năm', 3, 2],
      ['ms-5-nam', '5 năm', 5, 3],
    ]);
    expect(DEFAULT_AREAS).toHaveLength(7);
    expect(DEFAULT_MILESTONES).toHaveLength(3);
  });

  it('chạy hai lần trên hai bản sao cùng đầu vào → toEqual', () => {
    const mk = (): Snapshot =>
      snap({
        areas: [
          rec('ar_2', { group: 'work', name: 'Nhà' }),
          rec('ar_1', { group: 'self', name: 'nhà' }),
        ],
        visions: [rec('v1', { group: 'work', text: 'A' })],
        longGoals: [lg('g1', { areaId: 'ar_1' })],
      });
    expect(toV2.up(mk())).toEqual(toV2.up(mk()));
  });

  it('không sửa dữ liệu đầu vào', () => {
    const input = snap({
      areas: [rec('ar_1', { group: 'work', name: 'Nhà' })],
      longGoals: [lg('g1')],
      settings: [rec('settings', { groupNames: { work: 'Công ty', self: 'Cá nhân' } })],
    });
    const copy = structuredClone(input);
    toV2.up(input);
    expect(input).toEqual(copy);
  });

  it('tầm nhìn work "A", self "B" → vào Sự nghiệp, Cá nhân; visions thành []', () => {
    const out = run({
      visions: [rec('v1', { group: 'work', text: 'A' }), rec('v2', { group: 'self', text: 'B' })],
    });
    expect(byId(out.areas, 'ar-su-nghiep').vision).toBe('A');
    expect(byId(out.areas, 'ar-ca-nhan').vision).toBe('B');
    expect(out.visions).toEqual([]);
  });

  it('nhiều tầm nhìn sống trong một nhóm → lấy updatedAt mới nhất, hòa thì mã nhỏ; bỏ rác và chữ trống', () => {
    const out = run({
      visions: [
        rec('v3', { group: 'work', text: 'cũ', updatedAt: '2026-01-01T00:00:00.000Z' }),
        rec('v2', { group: 'work', text: 'mới b', updatedAt: '2026-05-01T00:00:00.000Z' }),
        rec('v1', { group: 'work', text: 'mới a', updatedAt: '2026-05-01T00:00:00.000Z' }),
        rec('v4', {
          group: 'work',
          text: 'rác',
          updatedAt: '2026-09-01T00:00:00.000Z',
          deletedAt: T0,
        }),
        rec('v5', { group: 'self', text: '   ' }),
        rec('v6', { group: 'self', text: 'còn', updatedAt: '2026-01-01T00:00:00.000Z' }),
        rec('v7', { group: 'self', text: '', updatedAt: '2026-08-01T00:00:00.000Z' }),
      ],
    });
    expect(byId(out.areas, 'ar-su-nghiep').vision).toBe('mới a');
    expect(byId(out.areas, 'ar-ca-nhan').vision).toBe('còn');
  });

  it('lĩnh vực " thể CHẤT " (self) → nhập vào ar-the-chat; kế hoạch trỏ tới nó đổi areaId', () => {
    const out = run({
      areas: [rec('ar_1', { group: 'self', name: ' thể CHẤT ' })],
      longGoals: [lg('g1', { group: 'self', areaId: 'ar_1' })],
    });
    expect(out.areas).toHaveLength(7);
    expect(byId(out.longGoals, 'g1').areaId).toBe('ar-the-chat');
  });

  it('khớp tên chuẩn hóa NFC và gộp khoảng trắng trong', () => {
    const out = run({
      areas: [rec('ar_1', { group: 'self', name: 'Mối   quan\u00A0hệ'.normalize('NFD') })],
      longGoals: [lg('g1', { areaId: 'ar_1' })],
    });
    expect(out.areas).toHaveLength(7);
    expect(byId(out.longGoals, 'g1').areaId).toBe('ar-moi-quan-he');
  });

  it('"Sức khỏe" ở cả hai nhóm → một mặt, mã nhỏ hơn, order 8, hai liên kết trỏ về', () => {
    const out = run({
      areas: [
        rec('ar_b', { group: 'self', name: 'Sức khỏe' }),
        rec('ar_a', { group: 'work', name: 'sức khỏe' }),
      ],
      longGoals: [lg('g1', { areaId: 'ar_a' }), lg('g2', { group: 'self', areaId: 'ar_b' })],
    });
    const extra = out.areas.filter((a) => a.order !== undefined && (a.order as number) > 7);
    expect(extra).toHaveLength(1);
    expect(extra[0]).toMatchObject({ id: 'ar_a', name: 'sức khỏe', order: 8, vision: '' });
    expect(extra[0]).not.toHaveProperty('group');
    expect(byId(out.longGoals, 'g1').areaId).toBe('ar_a');
    expect(byId(out.longGoals, 'g2').areaId).toBe('ar_a');
  });

  it('mặt thêm xếp 8, 9… theo (tên, mã) so mã đơn vị, giữ createdAt/updatedAt cũ', () => {
    const out = run({
      areas: [
        rec('ar_3', { group: 'work', name: 'c', createdAt: '2026-01-01T00:00:00.000Z' }),
        rec('ar_2', { group: 'work', name: 'B' }),
        rec('ar_1', { group: 'work', name: 'a' }),
      ],
    });
    expect(out.areas.slice(7).map((a) => [a.id, a.order])).toEqual([
      ['ar_2', 8],
      ['ar_1', 9],
      ['ar_3', 10],
    ]);
    expect(byId(out.areas, 'ar_3').createdAt).toBe('2026-01-01T00:00:00.000Z');
  });

  it('kế hoạch không có lĩnh vực hoặc lĩnh vực không còn → mặt mặc định theo nhóm; không còn group', () => {
    const out = run({
      areas: [rec('ar_t', { group: 'work', name: 'Đã xóa', deletedAt: T0 })],
      longGoals: [
        lg('g1'),
        lg('g2', { group: 'self' }),
        lg('g3', { areaId: 'ar_khong_co' }),
        lg('g4', { group: 'self', areaId: 'ar_t' }),
      ],
    });
    expect(byId(out.longGoals, 'g1').areaId).toBe('ar-su-nghiep');
    expect(byId(out.longGoals, 'g2').areaId).toBe('ar-ca-nhan');
    expect(byId(out.longGoals, 'g3').areaId).toBe('ar-su-nghiep');
    expect(byId(out.longGoals, 'g4').areaId).toBe('ar-ca-nhan');
    for (const store of ['areas', 'longGoals', 'visions'])
      expect(out[store].some((r) => 'group' in r)).toBe(false);
  });

  it('lĩnh vực trong thùng rác: trùng mặt mặc định hoặc mặt sống → nhập; còn lại giữ riêng và vẫn trong thùng rác', () => {
    const out = run({
      areas: [
        rec('ar_1', { group: 'self', name: 'Trí tuệ', deletedAt: T0 }),
        rec('ar_2', { group: 'work', name: 'Nhà' }),
        rec('ar_3', { group: 'work', name: 'nhà', deletedAt: T0 }),
        rec('ar_4', { group: 'work', name: 'Riêng', deletedAt: T0 }),
      ],
      longGoals: [
        lg('g1', { areaId: 'ar_1' }),
        lg('g2', { areaId: 'ar_3', deletedAt: T0 }),
        lg('g3', { areaId: 'ar_4' }),
      ],
    });
    expect(out.areas.map((a) => a.id)).not.toContain('ar_1');
    expect(out.areas.map((a) => a.id)).not.toContain('ar_3');
    expect(byId(out.areas, 'ar_4').deletedAt).toBe(T0);
    expect(byId(out.longGoals, 'g1').areaId).toBe('ar-tri-tue');
    expect(byId(out.longGoals, 'g2').areaId).toBe('ar_2');
    expect(byId(out.longGoals, 'g2').deletedAt).toBe(T0);
    expect(byId(out.longGoals, 'g3').areaId).toBe('ar-su-nghiep');
  });

  it('hai kế hoạch cùng tên "Nhà" ở hai nhóm → "Nhà (Work)", "Nhà (Personal)"; trùng nữa thì " 2", " 3"', () => {
    const out = run({
      longGoals: [
        lg('g1', { name: 'Nhà' }),
        lg('g2', { name: ' Nhà ', group: 'self' }),
        lg('g3', { name: 'Nhà (Work)' }),
        lg('g4', { name: 'Nhà (Work) 2' }),
        lg('g5', { name: 'Riêng' }),
      ],
    });
    expect(byId(out.longGoals, 'g1').name).toBe('Nhà (Work) 3');
    expect(byId(out.longGoals, 'g2').name).toBe('Nhà (Personal)');
    expect(byId(out.longGoals, 'g3').name).toBe('Nhà (Work)');
    expect(byId(out.longGoals, 'g5').name).toBe('Riêng');
  });

  it('tên trùng chỉ xét kế hoạch sống; kế hoạch trong thùng rác giữ tên', () => {
    const out = run({
      longGoals: [
        lg('g1', { name: 'Nhà' }),
        lg('g2', { name: 'Nhà', group: 'self', deletedAt: T0 }),
      ],
    });
    expect(byId(out.longGoals, 'g1').name).toBe('Nhà');
    expect(byId(out.longGoals, 'g2').name).toBe('Nhà');
  });

  it('parentId giữ nguyên kể cả khi cha con ra hai mặt khác nhau', () => {
    const out = run({
      longGoals: [lg('g1', { group: 'self' }), lg('g2', { parentId: 'g1' })],
    });
    expect(byId(out.longGoals, 'g1').areaId).toBe('ar-ca-nhan');
    expect(byId(out.longGoals, 'g2').areaId).toBe('ar-su-nghiep');
    expect(byId(out.longGoals, 'g2').parentId).toBe('g1');
  });

  it('mục tiêu 12 tuần: đã gắn kế hoạch sống → bỏ areaId; chưa gắn → đổi theo mặt mới; group, longGoalId giữ', () => {
    const goal = (id: string, extra: Record<string, unknown>): R =>
      rec(id, { cycleId: 'c1', group: 'self', name: id, ...extra });
    const out = run({
      areas: [
        rec('ar_1', { group: 'self', name: 'thể chất' }),
        rec('ar_2', { group: 'self', name: 'Riêng' }),
      ],
      longGoals: [lg('L1'), lg('L2', { deletedAt: T0 })],
      goals: [
        goal('a', { longGoalId: 'L1', areaId: 'ar_1' }),
        goal('b', { areaId: 'ar_1' }),
        goal('c', { longGoalId: 'L2', areaId: 'ar_1' }),
        goal('d', { areaId: 'ar_khong_co' }),
        goal('e', { longGoalId: 'L_mat', areaId: 'ar_2' }),
        goal('f', { deletedAt: T0, areaId: 'ar_1' }),
      ],
    });
    const g = (id: string): R => byId(out.goals, id);
    expect(g('a')).not.toHaveProperty('areaId');
    expect(g('a')).toMatchObject({ group: 'self', longGoalId: 'L1' });
    expect(g('b').areaId).toBe('ar-the-chat');
    expect(g('c')).toMatchObject({ longGoalId: 'L2', areaId: 'ar-the-chat' });
    expect(g('d')).not.toHaveProperty('areaId');
    expect(g('e')).toMatchObject({ longGoalId: 'L_mat', areaId: 'ar_2' });
    expect(g('f')).toMatchObject({ areaId: 'ar-the-chat', deletedAt: T0 });
  });

  it('mục tiêu 12 tuần trỏ mặt đang trong thùng rác → mất areaId', () => {
    const out = run({
      areas: [rec('ar_4', { group: 'work', name: 'Riêng', deletedAt: T0 })],
      goals: [rec('x', { cycleId: 'c1', group: 'work', areaId: 'ar_4' })],
    });
    expect(byId(out.goals, 'x')).not.toHaveProperty('areaId');
  });

  it('mốc: đã có "1 năm" mã khác → không thêm ms-1-nam; trùng years cũng tính là có', () => {
    const out = run({
      milestones: [
        rec('m1', { name: '1 năm', years: 1, order: 1 }),
        rec('m3', { name: 'Ba năm', years: 3, order: 2 }),
      ],
    });
    expect(out.milestones.map((m) => m.id).sort()).toEqual(['m1', 'm3', 'ms-5-nam']);
  });

  it('mốc đã trong thùng rác không tính là có → vẫn thêm', () => {
    const out = run({
      milestones: [rec('m1', { name: '1 năm', years: 1, order: 1, deletedAt: T0 })],
    });
    expect(out.milestones.map((m) => m.id)).toContain('ms-1-nam');
  });

  it('"10 năm" và "Cả đời" không có kế hoạch → có deletedAt; có kế hoạch (kể cả trong thùng rác) → giữ; "20 năm" giữ', () => {
    const out = run({
      milestones: [
        rec('m10', { name: '10 năm', years: 10, order: 4 }),
        rec('mlife', {
          name: 'Cả đời',
          years: null,
          order: 5,
          updatedAt: '2026-07-01T00:00:00.000Z',
        }),
        rec('m20', { name: '20 năm', years: 20, order: 6 }),
        rec('mkeep', { name: '10 năm', years: 10, order: 7 }),
        rec('mrename', { name: 'Mười năm', years: 10, order: 8 }),
        rec('myears', { name: '10 năm', years: 11, order: 9 }),
      ],
      longGoals: [lg('g1', { milestoneId: 'mkeep', deletedAt: T0 })],
    });
    const stamp = '2026-07-01T00:00:00.000Z';
    expect(byId(out.milestones, 'm10').deletedAt).toBe(stamp);
    expect(byId(out.milestones, 'mlife').deletedAt).toBe(stamp);
    for (const id of ['m20', 'mkeep', 'mrename', 'myears'])
      expect(byId(out.milestones, id)).not.toHaveProperty('deletedAt');
  });

  it('kho trống không có gì để lấy updatedAt → mốc bị bỏ dùng hằng 2026-12-20', () => {
    const out = run({
      milestones: [rec('m10', { name: '10 năm', years: 10, order: 4, updatedAt: '' })],
    });
    expect(byId(out.milestones, 'm10').deletedAt).toBe(NEW);
  });

  it('bản ghi trong thùng rác được chuyển và giữ deletedAt', () => {
    const out = run({
      longGoals: [lg('g1', { deletedAt: T0 })],
      milestones: [rec('m1', { name: '1 năm', years: 1, order: 1, deletedAt: T0 })],
    });
    expect(byId(out.longGoals, 'g1')).toMatchObject({ deletedAt: T0, areaId: 'ar-su-nghiep' });
    expect(byId(out.milestones, 'm1').deletedAt).toBe(T0);
  });

  it('settings.groupNames: "Công ty" → "Work"; "Cá nhân" → "Personal"; "Sự nghiệp" giữ; chưa có bản ghi → không tạo', () => {
    const names = (work: string, self: string): Record<string, R[]> => ({
      settings: [rec('settings', { firstDay: 1, groupNames: { work, self } })],
    });
    expect(run(names('Công ty', 'Cá nhân')).settings[0]).toMatchObject({
      firstDay: 1,
      groupNames: { work: 'Work', self: 'Personal' },
    });
    expect(run(names('Sự nghiệp', 'Cá nhân')).settings[0]).toMatchObject({
      groupNames: { work: 'Sự nghiệp', self: 'Personal' },
    });
    expect(run().settings).toBeUndefined();
    expect(run({ settings: [rec('settings', { firstDay: 1 })] }).settings[0]).not.toHaveProperty(
      'groupNames',
    );
  });

  it('kho khác (tactics, weekTasks, dayTasks, diary…) toEqual trước khi chuyển', () => {
    const others: Record<string, R[]> = {
      cycles: [rec('c1', { name: 'C' })],
      tactics: [rec('t1', { goalId: 'g' })],
      steps: [rec('s1')],
      weekTasks: [rec('w1')],
      dayTasks: [rec('d1')],
      blocks: [rec('b1')],
      dayReviews: [rec('2026-01-01')],
      diary: [rec('2026-01-02', { title: 'x' })],
    };
    const out = run(structuredClone(others));
    for (const k of Object.keys(others)) expect(out[k]).toEqual(others[k]);
  });
});
