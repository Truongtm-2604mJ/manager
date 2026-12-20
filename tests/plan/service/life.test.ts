import { AppError } from '../../../src/core/errors';
import { memoryAdapter } from '../../../src/core/storage/memory';
import { DEFAULT_AREAS, DEFAULT_MILESTONES } from '../../../src/plan/model/life-defaults';
import type { Area, Goal, LongGoal, Milestone } from '../../../src/plan/model/types';
import type { PlanCtx } from '../../../src/plan/service/context';
import { saveGoal } from '../../../src/plan/service/goal';
import {
  addMilestone,
  areaOfGoal,
  deleteArea,
  deleteLongGoal,
  deleteMilestone,
  goalTree,
  orphanTree,
  plansByArea,
  renameMilestone,
  reorderAreas,
  reorderMilestones,
  saveArea,
  saveLongGoal,
  seedLife,
  sortedAreas,
  unlinkedGoals,
} from '../../../src/plan/service/life';
import { openPlanStore, PLAN_DB_STORES } from '../../../src/plan/store';

/** Kho kiểu 2 trống (cài mới) rồi seedLife: 7 lĩnh vực, 3 mốc, thêm hai mốc dài để thử cha con. */
async function setup() {
  const now = () => new Date('2026-03-01T10:00:00.000Z');
  const adapter = memoryAdapter(PLAN_DB_STORES, { schemaVersion: 2, stores: {} });
  const store = await openPlanStore(adapter, { now });
  const ctx: PlanCtx = { store, now };
  await seedLife(ctx);
  await addMilestone(ctx, { name: '10 năm', years: 10 });
  await addMilestone(ctx, { name: 'Cả đời', years: null });
  const ms = store.all<Milestone>('milestones');
  const m = (name: string) => ms.find((x) => x.name === name)!.id;
  const ar = (name: string) => store.all<Area>('areas').find((x) => x.name === name)!.id;
  return { ctx, store, m, ar };
}

const code = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e as AppError;
  }
  throw new Error('không ném lỗi');
};

const blankGoal = (over: Partial<Goal>): Goal =>
  ({
    cycleId: 'c1',
    group: 'work',
    why: '',
    metric: '',
    start: null,
    current: null,
    target: null,
    unit: '',
    achieved: false,
    ...over,
  }) as Goal;

describe('life', () => {
  it('FR-LIFE-01 seedLife: cài mới có 7 lĩnh vực đúng thứ tự và 3 mốc; chạy lại không thêm gì', async () => {
    const { ctx, store } = await setup();
    expect(sortedAreas(ctx).map((a) => a.name)).toEqual(DEFAULT_AREAS.map((a) => a.name));
    expect(sortedAreas(ctx).every((a) => a.vision === '')).toBe(true);
    expect(
      store
        .all<Milestone>('milestones')
        .filter((m) => DEFAULT_MILESTONES.some((d) => d.id === m.id))
        .map((m) => m.name)
        .sort(),
    ).toEqual(['1 năm', '3 năm', '5 năm']);
    await seedLife(ctx);
    expect(store.all('areas')).toHaveLength(7);
    expect(store.all('milestones')).toHaveLength(5);
  });

  it('FR-LIFE-01 seedLife không đưa lại lĩnh vực đã xóa, kể cả khi đã xóa hết (thùng rác tính là đã có)', async () => {
    const { ctx, store } = await setup();
    await deleteArea(ctx, 'ar-the-chat');
    await seedLife(ctx);
    expect(store.all('areas')).toHaveLength(6);
    for (const a of store.all<Area>('areas')) await deleteArea(ctx, a.id);
    await seedLife(ctx);
    expect(store.all('areas')).toHaveLength(0);
    expect(store.all('areas', { includeTrashed: true })).toHaveLength(7);
  });

  it('FR-LIFE-01 seedLife không thêm vào dữ liệu đã chuyển từ bản cũ', async () => {
    const now = () => new Date('2026-03-01T10:00:00.000Z');
    const old = {
      schemaVersion: 1,
      stores: {
        areas: [
          {
            id: 'a1',
            group: 'work',
            name: 'Nghề',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      },
    };
    const store = await openPlanStore(memoryAdapter(PLAN_DB_STORES, old), { now });
    const before = JSON.stringify(store.snapshot());
    await seedLife({ store, now });
    expect(JSON.stringify(store.snapshot())).toBe(before);
  });

  it('FR-LIFE-02 mốc: thêm, đổi tên, sắp xếp; không xóa mốc đang dùng, báo số kế hoạch', async () => {
    const { ctx, store, m, ar } = await setup();
    const x = await addMilestone(ctx, { name: '2 năm', years: 2 });
    expect(x.order).toBe(6);
    await expect(addMilestone(ctx, { name: '2 năm', years: 2 })).rejects.toMatchObject({
      code: 'plan.milestone.name_taken',
    });
    await renameMilestone(ctx, x.id, '2 năm rưỡi');
    expect(store.get<Milestone>('milestones', x.id)?.name).toBe('2 năm rưỡi');

    const ids = store
      .all<Milestone>('milestones')
      .map((r) => r.id)
      .reverse();
    await reorderMilestones(ctx, ids);
    expect(ids.map((id) => store.get<Milestone>('milestones', id)?.order)).toEqual([
      1, 2, 3, 4, 5, 6,
    ]);

    await saveLongGoal(ctx, { areaId: ar('Sự nghiệp'), milestoneId: m('3 năm'), name: 'A' });
    await saveLongGoal(ctx, { areaId: ar('Cá nhân'), milestoneId: m('3 năm'), name: 'B' });
    const err = await code(deleteMilestone(ctx, m('3 năm')));
    expect(err.code).toBe('plan.milestone.in_use');
    expect(err.data).toEqual({ count: 2 });
    await deleteMilestone(ctx, x.id);
    expect(store.get('milestones', x.id)).toBeUndefined();
  });

  it('FR-LIFE-03 saveArea: thêm xếp cuối, đổi tên giữ thứ tự, tên không trùng, mong muốn giữ khi bỏ trống', async () => {
    const { ctx, store } = await setup();
    const a = await saveArea(ctx, { name: 'Gia đình', vision: 'Ấm áp' });
    expect(a.order).toBe(8);
    expect(a.vision).toBe('Ấm áp');
    await expect(saveArea(ctx, { name: 'Gia đình' })).rejects.toMatchObject({
      code: 'plan.area.name_taken',
    });
    await expect(saveArea(ctx, { name: '  ' })).rejects.toMatchObject({
      code: 'plan.area.name_required',
    });
    const b = await saveArea(ctx, { id: a.id, name: 'Gia đình nhỏ' });
    expect(b).toMatchObject({ order: 8, vision: 'Ấm áp', name: 'Gia đình nhỏ' });
    // sửa chính mình giữ nguyên tên không bị báo trùng; xóa chữ bằng chuỗi rỗng
    expect((await saveArea(ctx, { id: a.id, name: 'Gia đình nhỏ', vision: '' })).vision).toBe('');
    expect(store.all('areas')).toHaveLength(8);
  });

  it('FR-LIFE-03 reorderAreas ghi lại thứ tự; lĩnh vực không nêu xếp sau', async () => {
    const { ctx } = await setup();
    await reorderAreas(ctx, ['ar-ca-nhan', 'ar-the-chat']);
    expect(sortedAreas(ctx).map((a) => a.id)).toEqual([
      'ar-ca-nhan',
      'ar-the-chat',
      'ar-tinh-than',
      'ar-tri-tue',
      'ar-moi-quan-he',
      'ar-tai-chinh',
      'ar-su-nghiep',
    ]);
    expect(sortedAreas(ctx).map((a) => a.order)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    await expect(reorderAreas(ctx, ['không-có'])).rejects.toMatchObject({
      code: 'record.not_found',
    });
  });

  it('FR-LIFE-03 xóa lĩnh vực: còn kế hoạch thì báo số lượng; hết thì gỡ nhãn mục tiêu chưa gắn', async () => {
    const { ctx, store, m, ar } = await setup();
    const lg = await saveLongGoal(ctx, {
      areaId: ar('Thể chất'),
      milestoneId: m('1 năm'),
      name: 'Chạy',
    });
    const err = await code(deleteArea(ctx, ar('Thể chất')));
    expect(err.code).toBe('plan.area.in_use');
    expect(err.data).toEqual({ count: 1 });
    expect(store.get('areas', ar('Thể chất'))).toBeDefined();

    await store.put<Goal>('goals', blankGoal({ id: 'g1', name: 'G', areaId: ar('Tinh thần') }));
    await deleteArea(ctx, ar('Tinh thần'));
    expect(store.get<Goal>('goals', 'g1')?.areaId).toBeUndefined();
    expect(store.get('goals', 'g1')?.deletedAt).toBeUndefined();
    expect(store.get('areas', 'ar-tinh-than')).toBeUndefined();
    expect(store.get('areas', 'ar-tinh-than', { includeTrashed: true })?.deletedAt).toBeDefined();

    await deleteLongGoal(ctx, lg.id);
    await deleteArea(ctx, 'ar-the-chat');
    expect(store.get('areas', 'ar-the-chat')).toBeUndefined();
  });

  it('FR-LIFE-04 kế hoạch cần lĩnh vực; tên kế hoạch duy nhất trong toàn bộ, kể cả khác lĩnh vực', async () => {
    const { ctx, m, ar } = await setup();
    await expect(
      saveLongGoal(ctx, { areaId: '', milestoneId: m('1 năm'), name: 'X' }),
    ).rejects.toMatchObject({ code: 'plan.longgoal.area_required' });
    await expect(
      saveLongGoal(ctx, { areaId: 'không-có', milestoneId: m('1 năm'), name: 'X' }),
    ).rejects.toMatchObject({ code: 'plan.longgoal.area_required' });
    await expect(
      saveLongGoal(ctx, { areaId: ar('Tài chính'), milestoneId: '', name: 'X' }),
    ).rejects.toMatchObject({ code: 'plan.longgoal.milestone_required' });
    await expect(
      saveLongGoal(ctx, { areaId: ar('Tài chính'), milestoneId: m('1 năm'), name: ' ' }),
    ).rejects.toMatchObject({ code: 'plan.longgoal.name_required' });
    const one = await saveLongGoal(ctx, {
      areaId: ar('Tài chính'),
      milestoneId: m('1 năm'),
      name: 'Tiết kiệm',
    });
    await expect(
      saveLongGoal(ctx, { areaId: ar('Sự nghiệp'), milestoneId: m('1 năm'), name: 'Tiết kiệm' }),
    ).rejects.toMatchObject({ code: 'plan.longgoal.name_taken' });
    // sửa chính mình giữ nguyên tên không bị báo trùng
    expect((await saveLongGoal(ctx, { ...one, why: 'vì' })).why).toBe('vì');
  });

  it('FR-LIFE-04 cha ở lĩnh vực khác lưu được; cha cùng mốc hay ngắn hơn và vòng lặp vẫn bị chặn', async () => {
    const { ctx, store, m, ar } = await setup();
    const life = await saveLongGoal(ctx, {
      areaId: ar('Sự nghiệp'),
      milestoneId: m('Cả đời'),
      name: 'Đời',
    });
    const ten = await saveLongGoal(ctx, {
      areaId: ar('Tài chính'),
      milestoneId: m('10 năm'),
      parentId: life.id,
      name: 'Mười',
    });
    expect(store.get<LongGoal>('longGoals', ten.id)?.parentId).toBe(life.id);
    const one = await saveLongGoal(ctx, {
      areaId: ar('Thể chất'),
      milestoneId: m('1 năm'),
      parentId: ten.id,
      name: 'Một',
    });
    await expect(
      saveLongGoal(ctx, {
        areaId: ar('Tài chính'),
        milestoneId: m('10 năm'),
        parentId: ten.id,
        name: 'Y',
      }),
    ).rejects.toMatchObject({ code: 'plan.longgoal.parent_shorter' });
    await expect(
      saveLongGoal(ctx, {
        areaId: ar('Tài chính'),
        milestoneId: m('10 năm'),
        parentId: one.id,
        name: 'Y',
      }),
    ).rejects.toMatchObject({ code: 'plan.longgoal.parent_shorter' });
    await expect(saveLongGoal(ctx, { ...life, parentId: one.id })).rejects.toMatchObject({
      code: 'plan.longgoal.cycle',
    });
    await expect(saveLongGoal(ctx, { ...life, parentId: life.id })).rejects.toMatchObject({
      code: 'plan.longgoal.cycle',
    });
    // đổi mốc của cha xuống ngang con (khác lĩnh vực) vẫn bị chặn
    await expect(saveLongGoal(ctx, { ...ten, milestoneId: m('1 năm') })).rejects.toMatchObject({
      code: 'plan.longgoal.parent_shorter',
    });
  });

  it('FR-LIFE-04 xóa kế hoạch giữ con và mục tiêu 12 tuần, chỉ mất liên kết', async () => {
    const { ctx, store, m, ar } = await setup();
    const ten = await saveLongGoal(ctx, {
      areaId: ar('Tài chính'),
      milestoneId: m('10 năm'),
      name: 'Mười',
    });
    const one = await saveLongGoal(ctx, {
      areaId: ar('Thể chất'),
      milestoneId: m('1 năm'),
      parentId: ten.id,
      name: 'Một',
    });
    await store.put<Goal>('goals', blankGoal({ id: 'g1', name: 'G', longGoalId: ten.id }));
    expect(await deleteLongGoal(ctx, ten.id)).toEqual({ unlinkedChildren: 1 });
    expect(store.get('longGoals', ten.id)).toBeUndefined();
    expect(store.get<LongGoal>('longGoals', one.id)?.parentId).toBeUndefined();
    expect(store.get<LongGoal>('longGoals', one.id)?.deletedAt).toBeUndefined();
    expect(store.get<Goal>('goals', 'g1')?.longGoalId).toBeUndefined();
    expect(store.get('goals', 'g1')?.deletedAt).toBeUndefined();
  });

  it('FR-LIFE-05 cây theo lĩnh vực: mục tiêu 12 tuần mọi chu kỳ, cha khác lĩnh vực thành gốc của lĩnh vực mình, mục Chưa gắn', async () => {
    const { ctx, store, m, ar } = await setup();
    const top = await saveLongGoal(ctx, {
      areaId: ar('Sự nghiệp'),
      milestoneId: m('5 năm'),
      name: 'Top',
    });
    const kid = await saveLongGoal(ctx, {
      areaId: ar('Sự nghiệp'),
      milestoneId: m('1 năm'),
      parentId: top.id,
      name: 'Kid',
    });
    const other = await saveLongGoal(ctx, {
      areaId: ar('Tài chính'),
      milestoneId: m('1 năm'),
      parentId: top.id,
      name: 'Khác lĩnh vực',
    });
    const g = (id: string, cycleId: string, group: 'work' | 'self', longGoalId?: string) =>
      store.put<Goal>('goals', blankGoal({ id, cycleId, group, longGoalId, name: id }));
    await g('g1', 'c1', 'work', kid.id);
    await g('g2', 'c2', 'work', kid.id);
    await g('g3', 'c1', 'work');
    await g('g4', 'c1', 'self');

    const career = goalTree(ctx, ar('Sự nghiệp'));
    expect(career).toHaveLength(1);
    expect(career[0].longGoal.id).toBe(top.id);
    expect(career[0].area?.name).toBe('Sự nghiệp');
    expect(career[0].milestone?.name).toBe('5 năm');
    expect(career[0].children.map((c) => c.longGoal.id)).toEqual([kid.id]);
    expect(career[0].children[0].goals.map((x) => x.id).sort()).toEqual(['g1', 'g2']);
    // cha ở lĩnh vực khác: kế hoạch con là gốc trong lĩnh vực Tài chính
    const money = goalTree(ctx, ar('Tài chính'));
    expect(money.map((n) => n.longGoal.id)).toEqual([other.id]);
    // toàn bộ: cha có con cùng lĩnh vực, con khác lĩnh vực vẫn nằm dưới cha
    const all = goalTree(ctx);
    expect(all.map((n) => n.longGoal.id)).toEqual([top.id]);
    expect(all[0].children.map((c) => c.longGoal.id).sort()).toEqual([kid.id, other.id].sort());
    expect(
      unlinkedGoals(ctx)
        .map((x) => x.id)
        .sort(),
    ).toEqual(['g3', 'g4']);
  });

  it('FR-LIFE-05 areaOfGoal: theo kế hoạch đã gắn, không thì theo lĩnh vực gắn trực tiếp', async () => {
    const { ctx, store, m, ar } = await setup();
    const lg = await saveLongGoal(ctx, {
      areaId: ar('Trí tuệ'),
      milestoneId: m('1 năm'),
      name: 'Đọc',
    });
    const linked = blankGoal({ id: 'g1', name: 'G1', longGoalId: lg.id, areaId: ar('Thể chất') });
    const direct = blankGoal({ id: 'g2', name: 'G2', areaId: ar('Tài chính') });
    const none = blankGoal({ id: 'g3', name: 'G3' });
    expect(areaOfGoal(ctx, linked)?.name).toBe('Trí tuệ');
    expect(areaOfGoal(ctx, direct)?.name).toBe('Tài chính');
    expect(areaOfGoal(ctx, none)).toBeUndefined();
    await store.put<Goal>('goals', direct);
    await deleteArea(ctx, ar('Tài chính'));
    expect(areaOfGoal(ctx, direct)).toBeUndefined();
  });

  it('FR-GOAL-06 gắn kế hoạch thì lĩnh vực gắn trực tiếp của mục tiêu bị bỏ', async () => {
    const { ctx, store, m, ar } = await setup();
    await store.put<never>('cycles', { id: 'c1', name: 'C1', start: '2026-01-05' } as never);
    const { goal } = await saveGoal(ctx, {
      cycleId: 'c1',
      group: 'self',
      name: 'G',
      areaId: ar('Thể chất'),
    });
    expect(goal.areaId).toBe(ar('Thể chất'));
    const lg = await saveLongGoal(ctx, {
      areaId: ar('Tinh thần'),
      milestoneId: m('1 năm'),
      name: 'Thiền',
    });
    const linked = await saveGoal(ctx, {
      id: goal.id,
      cycleId: 'c1',
      group: 'self',
      name: 'G',
      longGoalId: lg.id,
    });
    expect(linked.goal.areaId).toBeUndefined();
    expect(areaOfGoal(ctx, linked.goal)?.name).toBe('Tinh thần');
  });
});

describe('lĩnh vực và kế hoạch cho giao diện Cuộc sống', () => {
  it('saveArea bỏ trống tên thì giữ tên đang lưu, bỏ trống mong muốn thì giữ mong muốn đang lưu', async () => {
    const { ctx, store, ar } = await setup();
    const id = ar('Thể chất');
    await saveArea(ctx, { id, vision: 'Dẻo dai' });
    await saveArea(ctx, { id, name: 'Thể lực' });
    expect(store.get<Area>('areas', id)).toMatchObject({ name: 'Thể lực', vision: 'Dẻo dai' });
  });

  it('orphanTree gom kế hoạch mà lĩnh vực không còn; plansByArea xếp lĩnh vực rồi mốc ngắn trước, lĩnh vực mất ở cuối', async () => {
    const { ctx, store, m, ar } = await setup();
    const mk = (name: string, ms: string, areaId: string) =>
      saveLongGoal(ctx, { name, milestoneId: m(ms), areaId });
    await mk('Dài', '5 năm', ar('Thể chất'));
    await mk('Ngắn', '1 năm', ar('Thể chất'));
    await mk('Sự nghiệp A', '3 năm', ar('Sự nghiệp'));
    const lost = await mk('Mồ côi', '1 năm', ar('Cá nhân'));
    await store.put<LongGoal>('longGoals', { ...lost, areaId: 'ar-da-xoa' });
    expect(orphanTree(ctx).map((n) => n.longGoal.name)).toEqual(['Mồ côi']);
    expect(goalTree(ctx, ar('Cá nhân'))).toEqual([]);
    const groups = plansByArea(ctx).map((g) => [g.area?.name ?? null, g.plans.map((p) => p.name)]);
    expect(groups).toEqual([
      ['Thể chất', ['Ngắn', 'Dài']],
      ['Sự nghiệp', ['Sự nghiệp A']],
      [null, ['Mồ côi']],
    ]);
  });
});
