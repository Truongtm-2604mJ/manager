import { AppError } from '../../../src/core/errors';
import { memoryAdapter } from '../../../src/core/storage/memory';
import type { Area, Goal, LongGoal, Milestone, Vision } from '../../../src/plan/model/types';
import type { PlanCtx } from '../../../src/plan/service/context';
import {
  addArea,
  addMilestone,
  deleteArea,
  deleteLongGoal,
  deleteMilestone,
  goalTree,
  renameArea,
  renameMilestone,
  reorderMilestones,
  saveLongGoal,
  seedMilestones,
  setVision,
  suggestedMilestones,
  unlinkedGoals,
} from '../../../src/plan/service/life';
import { openPlanStore, PLAN_DB_STORES } from '../../../src/plan/store';

async function setup() {
  const now = () => new Date('2026-03-01T10:00:00.000Z');
  const store = await openPlanStore(memoryAdapter(PLAN_DB_STORES), { now });
  const ctx: PlanCtx = { store, now };
  await seedMilestones(ctx);
  const ms = store.all<Milestone>('milestones');
  const m = (name: string) => ms.find((x) => x.name === name)!.id;
  return { ctx, store, m };
}

const code = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e as AppError;
  }
  throw new Error('không ném lỗi');
};

describe('life', () => {
  it('FR-LIFE-01 mỗi nhóm một tầm nhìn, ghi lại thì cập nhật', async () => {
    const { ctx, store } = await setup();
    const a = await setVision(ctx, 'work', 'Một');
    const b = await setVision(ctx, 'work', 'Hai');
    await setVision(ctx, 'self', 'Ba');
    expect(b.id).toBe(a.id);
    const all = store.all<Vision>('visions');
    expect(all).toHaveLength(2);
    expect(all.find((v) => v.group === 'work')?.text).toBe('Hai');
  });

  it('FR-LIFE-02 gợi ý khi chưa có mốc; không xóa mốc đang dùng, báo số mục tiêu', async () => {
    const { ctx, store, m } = await setup();
    expect(suggestedMilestones().map((x) => x.name)).toEqual([
      '1 năm',
      '3 năm',
      '5 năm',
      '10 năm',
      'Cả đời',
    ]);
    await seedMilestones(ctx);
    expect(store.all('milestones')).toHaveLength(5);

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

    await saveLongGoal(ctx, { group: 'work', milestoneId: m('3 năm'), name: 'A' });
    await saveLongGoal(ctx, { group: 'self', milestoneId: m('3 năm'), name: 'B' });
    const err = await code(deleteMilestone(ctx, m('3 năm')));
    expect(err.code).toBe('plan.milestone.in_use');
    expect(err.data).toEqual({ count: 2 });
    await deleteMilestone(ctx, x.id);
    expect(store.get('milestones', x.id)).toBeUndefined();
  });

  it('FR-LIFE-03 xóa lĩnh vực chỉ gỡ nhãn', async () => {
    const { ctx, store, m } = await setup();
    const area = await addArea(ctx, { group: 'work', name: 'Sức khỏe' });
    await addArea(ctx, { group: 'self', name: 'Sức khỏe' }); // khác nhóm được
    await expect(addArea(ctx, { group: 'work', name: 'Sức khỏe' })).rejects.toMatchObject({
      code: 'plan.area.name_taken',
    });
    await renameArea(ctx, area.id, 'Thể chất');
    expect(store.get<Area>('areas', area.id)?.name).toBe('Thể chất');
    const lg = await saveLongGoal(ctx, {
      group: 'work',
      milestoneId: m('1 năm'),
      areaId: area.id,
      name: 'A',
    });
    await store.put<Goal>('goals', {
      id: 'g1',
      cycleId: 'c1',
      group: 'work',
      areaId: area.id,
      name: 'G',
      why: '',
      metric: '',
      start: null,
      current: null,
      target: null,
      unit: '',
      achieved: false,
    });
    await deleteArea(ctx, area.id);
    expect(store.get<LongGoal>('longGoals', lg.id)?.areaId).toBeUndefined();
    expect(store.get<Goal>('goals', 'g1')?.areaId).toBeUndefined();
    expect(store.get('goals', 'g1')).toBeDefined();
    expect(store.get('areas', area.id)).toBeUndefined();
    expect(store.get('areas', area.id, { includeTrashed: true })?.deletedAt).toBeDefined();
  });

  it('FR-LIFE-04 cha phải ở mốc dài hơn; không vòng; xóa cha giữ con, mất liên kết', async () => {
    const { ctx, store, m } = await setup();
    await expect(
      saveLongGoal(ctx, { group: 'work', milestoneId: '', name: 'X' }),
    ).rejects.toMatchObject({ code: 'plan.longgoal.milestone_required' });
    await expect(
      saveLongGoal(ctx, { group: 'work', milestoneId: m('1 năm'), name: ' ' }),
    ).rejects.toMatchObject({ code: 'plan.longgoal.name_required' });

    const life = await saveLongGoal(ctx, { group: 'work', milestoneId: m('Cả đời'), name: 'Đời' });
    const ten = await saveLongGoal(ctx, {
      group: 'work',
      milestoneId: m('10 năm'),
      parentId: life.id,
      name: 'Mười',
    });
    const one = await saveLongGoal(ctx, {
      group: 'work',
      milestoneId: m('1 năm'),
      parentId: ten.id,
      name: 'Một',
    });
    // tên duy nhất trong nhóm, nhóm khác được
    await expect(
      saveLongGoal(ctx, { group: 'work', milestoneId: m('1 năm'), name: 'Một' }),
    ).rejects.toMatchObject({ code: 'plan.longgoal.name_taken' });
    await saveLongGoal(ctx, { group: 'self', milestoneId: m('1 năm'), name: 'Một' });
    // cha cùng mốc / ngắn hơn
    await expect(
      saveLongGoal(ctx, { group: 'work', milestoneId: m('10 năm'), parentId: ten.id, name: 'Y' }),
    ).rejects.toMatchObject({ code: 'plan.longgoal.parent_shorter' });
    await expect(
      saveLongGoal(ctx, { group: 'work', milestoneId: m('10 năm'), parentId: one.id, name: 'Y' }),
    ).rejects.toMatchObject({ code: 'plan.longgoal.parent_shorter' });
    // cha khác nhóm
    await expect(
      saveLongGoal(ctx, { group: 'self', milestoneId: m('1 năm'), parentId: life.id, name: 'Z' }),
    ).rejects.toMatchObject({ code: 'plan.longgoal.parent_shorter' });
    // vòng: đặt "Đời" làm con của "Một"
    await expect(saveLongGoal(ctx, { ...life, parentId: one.id })).rejects.toMatchObject({
      code: 'plan.longgoal.cycle',
    });
    await expect(saveLongGoal(ctx, { ...life, parentId: life.id })).rejects.toMatchObject({
      code: 'plan.longgoal.cycle',
    });
    // sửa chính mình giữ nguyên tên không bị báo trùng
    const renamed = await saveLongGoal(ctx, { ...one, why: 'vì' });
    expect(renamed.why).toBe('vì');

    await store.put<Goal>('goals', {
      id: 'g1',
      cycleId: 'c1',
      group: 'work',
      longGoalId: ten.id,
      name: 'G',
      why: '',
      metric: '',
      start: null,
      current: null,
      target: null,
      unit: '',
      achieved: false,
    });
    const res = await deleteLongGoal(ctx, ten.id);
    expect(res).toEqual({ unlinkedChildren: 1 });
    expect(store.get('longGoals', ten.id)).toBeUndefined();
    expect(store.get<LongGoal>('longGoals', one.id)?.parentId).toBeUndefined();
    expect(store.get<LongGoal>('longGoals', one.id)?.deletedAt).toBeUndefined();
    expect(store.get<Goal>('goals', 'g1')?.longGoalId).toBeUndefined();
    expect(store.get('goals', 'g1')?.deletedAt).toBeUndefined();
  });

  it('FR-LIFE-05 cây có mục tiêu 12 tuần mọi chu kỳ và mục Chưa gắn', async () => {
    const { ctx, store, m } = await setup();
    const top = await saveLongGoal(ctx, { group: 'work', milestoneId: m('5 năm'), name: 'Top' });
    const kid = await saveLongGoal(ctx, {
      group: 'work',
      milestoneId: m('1 năm'),
      parentId: top.id,
      name: 'Kid',
    });
    await saveLongGoal(ctx, { group: 'self', milestoneId: m('1 năm'), name: 'Riêng' });
    const g = (id: string, cycleId: string, group: 'work' | 'self', longGoalId?: string) =>
      store.put<Goal>('goals', {
        id,
        cycleId,
        group,
        longGoalId,
        name: id,
        why: '',
        metric: '',
        start: null,
        current: null,
        target: null,
        unit: '',
        achieved: false,
      });
    await g('g1', 'c1', 'work', kid.id);
    await g('g2', 'c2', 'work', kid.id);
    await g('g3', 'c1', 'work');
    await g('g4', 'c1', 'self');

    const work = goalTree(ctx, 'work');
    expect(work).toHaveLength(1);
    expect(work[0].longGoal.id).toBe(top.id);
    expect(work[0].milestone?.name).toBe('5 năm');
    expect(work[0].goals).toEqual([]);
    expect(work[0].children).toHaveLength(1);
    expect(work[0].children[0].goals.map((x) => x.id).sort()).toEqual(['g1', 'g2']);
    expect(goalTree(ctx)).toHaveLength(2);
    expect(
      unlinkedGoals(ctx)
        .map((x) => x.id)
        .sort(),
    ).toEqual(['g3', 'g4']);
  });
});
