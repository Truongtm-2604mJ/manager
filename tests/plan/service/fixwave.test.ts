// Đợt sửa sau rà soát cuối phase 3 (I1..I5 và các lỗi nhỏ).
import type { BaseRecord } from '../../../src/core/storage/types';
import type { Cycle, CycleReview, DayTask, Goal, Milestone } from '../../../src/plan/model/types';
import { afterSync, restoreCascade, trashCascade } from '../../../src/plan/service/cascade';
import type { PlanCtx } from '../../../src/plan/service/context';
import {
  createCycle,
  deleteCycle,
  previewStartChange,
  updateCycle,
} from '../../../src/plan/service/cycle';
import { saveBlock } from '../../../src/plan/service/block';
import { saveDayTask } from '../../../src/plan/service/day';
import { deleteDiary, saveDiary } from '../../../src/plan/service/diary';
import { saveGoal } from '../../../src/plan/service/goal';
import {
  addArea,
  goalTree,
  renameArea,
  renameMilestone,
  saveLongGoal,
  seedMilestones,
} from '../../../src/plan/service/life';
import {
  completeCycleReview,
  cycleReviewAvailable,
  saveCycleReview,
  saveDayReview,
  saveWeekReview,
} from '../../../src/plan/service/review';
import { weekScore } from '../../../src/plan/service/score';
import { saveTactic } from '../../../src/plan/service/tactic';
import { saveWeekTasks } from '../../../src/plan/service/week';
import { saveSettings } from '../../../src/plan/store';
import { addTactic, addWeekTask, code, setup } from './helpers5';

const trashed = (store: PlanCtx['store'], t: string, id: string) =>
  store.get<BaseRecord>(t, id, { includeTrashed: true })?.deletedAt;

describe('FR-DATA-02 I1 xóa dây chuyền lần hai', () => {
  it('xóa gốc đã nằm trong thùng rác thì ném record.trashed và không đóng dấu lại', async () => {
    const { ctx, store } = await setup();
    const t = await addTactic(ctx, 'work');
    const wt = await addWeekTask(ctx, t.id);
    const stamp = (): string | undefined => trashed(store, 'cycles', 'c1');
    let clock = new Date(2026, 0, 6);
    const ctx2: PlanCtx = { store, now: () => clock };
    await deleteCycle(ctx2, 'c1');
    const first = stamp();
    expect(first).toBeTruthy();
    clock = new Date(2026, 0, 7);
    expect((await code(deleteCycle(ctx2, 'c1'))).code).toBe('record.trashed');
    expect((await code(trashCascade(ctx2, 'goals', t.goalId))).code).toBe('record.trashed');
    expect(stamp()).toBe(first);
    await restoreCascade(ctx2, 'cycles', 'c1');
    expect(store.get('weekTasks', wt.id)).toBeDefined();
    expect(store.get('tactics', t.id)).toBeDefined();
  });

  it('FR-DATA-02 afterSync: cha đã xóa, con cháu sống ở độ sâu 3 cùng lượt', async () => {
    const { ctx, store } = await setup();
    const t = await addTactic(ctx, 'work');
    const wt = await addWeekTask(ctx, t.id);
    const { task } = await saveDayTask(ctx, {
      weekTaskId: wt.id,
      date: '2026-01-06',
      start: '09:00',
      end: '10:00',
    });
    await store.trash('cycles', 'c1'); // như đến từ Sheet: chỉ chu kỳ bị xóa
    const n = await afterSync(ctx);
    expect(n).toBe(4); // goal, tactic, weekTask, dayTask
    const stamp = trashed(store, 'cycles', 'c1');
    for (const [tb, id] of [
      ['goals', t.goalId],
      ['tactics', t.id],
      ['weekTasks', wt.id],
      ['dayTasks', task.id],
    ]) {
      expect(trashed(store, tb, id)).toBe(stamp);
    }
    await restoreCascade(ctx, 'cycles', 'c1');
    expect(store.get('dayTasks', task.id)).toBeDefined();
  });
});

describe('FR-DATA-02 I2 lưu theo id không hồi sinh bản ghi trong thùng rác', () => {
  it('goal / tactic / weekTask / dayTask / block', async () => {
    const { ctx, store } = await setup();
    const t = await addTactic(ctx, 'work');
    const wt = await addWeekTask(ctx, t.id);
    const { task } = await saveDayTask(ctx, {
      weekTaskId: wt.id,
      date: '2026-01-06',
      start: '09:00',
      end: '10:00',
    });
    const blk = await saveBlock(ctx, {
      cycleId: 'c1',
      week: 1,
      name: 'B',
      start: '09:00',
      end: '10:00',
    });
    const goalIn = { id: t.goalId, cycleId: 'c1', group: 'work' as const, name: 'G9' };
    const tacticIn = { id: t.id, goalId: t.goalId, name: 'T', fromWeek: 1, toWeek: 2 };
    const dayIn = {
      id: task.id,
      weekTaskId: wt.id,
      date: '2026-01-06' as const,
      start: '09:00' as const,
      end: '10:00' as const,
    };
    const blockIn = {
      id: blk.id,
      cycleId: 'c1',
      week: 1,
      name: 'B',
      start: '09:00' as const,
      end: '10:00' as const,
    };
    // id không tồn tại
    expect((await code(saveGoal(ctx, { ...goalIn, id: 'zz' }))).code).toBe('record.not_found');
    expect((await code(saveTactic(ctx, { ...tacticIn, id: 'zz' }))).code).toBe('record.not_found');
    expect((await code(saveWeekTasks(ctx, [{ id: 'zz', tacticId: t.id, week: 1 }]))).code).toBe(
      'record.not_found',
    );
    expect((await code(saveDayTask(ctx, { ...dayIn, id: 'zz' }))).code).toBe('record.not_found');
    expect((await code(saveBlock(ctx, { ...blockIn, id: 'zz' }))).code).toBe('record.not_found');
    expect(store.get('goals', 'zz')).toBeUndefined();
    // xóa rồi lưu lại
    await store.trash('blocks', blk.id);
    await store.trash('dayTasks', task.id);
    expect((await code(saveBlock(ctx, blockIn))).code).toBe('record.trashed');
    expect((await code(saveDayTask(ctx, dayIn))).code).toBe('record.trashed');
    await store.trash('weekTasks', wt.id);
    expect((await code(saveWeekTasks(ctx, [{ id: wt.id, tacticId: t.id, week: 1 }]))).code).toBe(
      'record.trashed',
    );
    await store.trash('tactics', t.id);
    expect((await code(saveTactic(ctx, tacticIn))).code).toBe('record.trashed');
    await store.trash('goals', t.goalId);
    expect((await code(saveGoal(ctx, goalIn))).code).toBe('record.trashed');
    for (const [tb, id] of [
      ['goals', t.goalId],
      ['tactics', t.id],
      ['weekTasks', wt.id],
      ['dayTasks', task.id],
      ['blocks', blk.id],
    ]) {
      expect(store.get(tb, id)).toBeUndefined(); // vẫn trong thùng rác
    }
  });

  it('cycle, area, milestone, longGoal', async () => {
    const { ctx, store } = await setup();
    await seedMilestones(ctx);
    const ms = store.all<Milestone>('milestones')[0];
    const ms2 = store.all<Milestone>('milestones')[1];
    const lg = await saveLongGoal(ctx, { group: 'work', milestoneId: ms.id, name: 'L' });
    const ar = await addArea(ctx, { group: 'work', name: 'A' });
    const cy = await createCycle(ctx, { name: 'X', start: '2026-06-01' });
    expect(
      (await code(saveLongGoal(ctx, { id: 'zz', group: 'work', milestoneId: ms.id, name: 'N' })))
        .code,
    ).toBe('record.not_found');
    expect((await code(updateCycle(ctx, 'zz', { name: 'N' }))).code).toBe('record.not_found');
    await store.trash('longGoals', lg.id);
    await store.trash('areas', ar.id);
    await store.trash('cycles', cy.id);
    await store.trash('milestones', ms2.id);
    expect(
      (await code(saveLongGoal(ctx, { id: lg.id, group: 'work', milestoneId: ms.id, name: 'L' })))
        .code,
    ).toBe('record.trashed');
    expect((await code(renameArea(ctx, ar.id, 'B'))).code).toBe('record.trashed');
    expect((await code(updateCycle(ctx, cy.id, { name: 'Y' }))).code).toBe('record.trashed');
    expect((await code(renameMilestone(ctx, ms2.id, 'Q'))).code).toBe('record.trashed');
    expect(store.get('longGoals', lg.id)).toBeUndefined();
    expect(store.get('cycles', cy.id)).toBeUndefined();
  });

  it('review và nhật ký theo khóa: có bản trong thùng rác thì ném record.trashed', async () => {
    const { ctx, store } = await setup();
    await saveDayReview(ctx, '2026-01-06', { notes: 'cũ' });
    await saveWeekReview(ctx, 'c1', 1, { good: 'cũ' });
    await saveCycleReview(ctx, 'c1', { lessons: 'cũ' });
    await saveDiary(ctx, '2026-01-06', { title: 'cũ', body: 'cũ' });
    await store.trash('dayReviews', '2026-01-06');
    await store.trash('weekReviews', 'c1:1');
    await store.trash('cycleReviews', 'c1');
    await deleteDiary(ctx, '2026-01-06');
    expect((await code(saveDayReview(ctx, '2026-01-06', { notes: 'mới' }))).code).toBe(
      'record.trashed',
    );
    expect((await code(saveWeekReview(ctx, 'c1', 1, { good: 'mới' }))).code).toBe('record.trashed');
    expect((await code(saveCycleReview(ctx, 'c1', { lessons: 'mới' }))).code).toBe(
      'record.trashed',
    );
    expect((await code(saveDiary(ctx, '2026-01-06', { title: 'mới' }))).code).toBe(
      'record.trashed',
    );
    expect(store.get('diary', '2026-01-06', { includeTrashed: true })?.deletedAt).toBeTruthy();
    expect(
      (store.get('diary', '2026-01-06', { includeTrashed: true }) as unknown as { body: string })
        .body,
    ).toBe('cũ');
  });
});

describe('FR-CYC-03 I3 dời ngày bắt đầu cũng dời việc ngày trong thùng rác', () => {
  it('khôi phục nhiệm vụ sau khi dời thì việc ngày vẫn khớp tuần', async () => {
    const { ctx, store } = await setup();
    const t = await addTactic(ctx, 'work');
    const wt = await addWeekTask(ctx, t.id);
    const { task } = await saveDayTask(ctx, {
      weekTaskId: wt.id,
      date: '2026-01-06',
      start: '09:00',
      end: '10:00',
    });
    const t2 = await addTactic(ctx, 'self');
    const wt2 = await addWeekTask(ctx, t2.id);
    const live = await saveDayTask(ctx, {
      weekTaskId: wt2.id,
      date: '2026-01-07',
      start: '09:00',
      end: '10:00',
    });
    await trashCascade(ctx, 'tactics', t.id);
    expect(previewStartChange(ctx, 'c1', '2026-01-12').dayTasks).toBe(1);
    await updateCycle(ctx, 'c1', { start: '2026-01-12' });
    const d = store.get<DayTask>('dayTasks', task.id, { includeTrashed: true });
    expect(d?.date).toBe('2026-01-13');
    expect(d?.deletedAt).toBeTruthy();
    expect(store.get<DayTask>('dayTasks', live.task.id, { includeTrashed: true })?.date).toBe(
      '2026-01-14',
    );
  });

  it('FR-CYC-03 tên trùng và ngày bắt đầu sai', async () => {
    const { ctx } = await setup();
    await createCycle(ctx, { name: 'Y', start: '2026-06-01' });
    expect((await code(updateCycle(ctx, 'c1', { name: 'Y' }))).code).toBe('plan.cycle.name_taken');
    expect((await code(updateCycle(ctx, 'c1', { start: '2026-13-40' }))).code).toBe(
      'plan.cycle.bad_start',
    );
  });
});

describe('FR-LIFE-03 I4 saveLongGoal giữ giá trị khi bỏ trống', () => {
  async function mk() {
    const s = await setup();
    await seedMilestones(s.ctx);
    const ms = s.store.all<Milestone>('milestones');
    const by = (n: string) => ms.find((m) => m.name === n)!.id;
    const area = await addArea(s.ctx, { group: 'work', name: 'A' });
    const parent = await saveLongGoal(s.ctx, {
      group: 'work',
      milestoneId: by('10 năm'),
      name: 'P',
    });
    const child = await saveLongGoal(s.ctx, {
      group: 'work',
      milestoneId: by('3 năm'),
      name: 'C',
      areaId: area.id,
      parentId: parent.id,
      due: '2030-01-01',
    });
    return { ...s, by, area, parent, child };
  }

  it('bỏ trống areaId/parentId/due thì giữ, null thì gỡ', async () => {
    const { ctx, by, area, parent, child } = await mk();
    const kept = await saveLongGoal(ctx, {
      id: child.id,
      group: 'work',
      milestoneId: by('3 năm'),
      name: 'C2',
    });
    expect(kept).toMatchObject({
      areaId: area.id,
      parentId: parent.id,
      due: '2030-01-01',
      name: 'C2',
    });
    const cleared = await saveLongGoal(ctx, {
      id: child.id,
      group: 'work',
      milestoneId: by('3 năm'),
      name: 'C2',
      areaId: null,
      parentId: null,
      due: null,
    });
    expect(cleared.areaId).toBeUndefined();
    expect(cleared.parentId).toBeUndefined();
    expect(cleared.due).toBeUndefined();
  });

  it('đổi nhóm khi còn cha hoặc con liên kết bị từ chối', async () => {
    const { ctx, by, parent, child } = await mk();
    expect(
      (
        await code(
          saveLongGoal(ctx, { id: child.id, group: 'self', milestoneId: by('3 năm'), name: 'C' }),
        )
      ).code,
    ).toBe('plan.longgoal.parent_shorter');
    expect(
      (
        await code(
          saveLongGoal(ctx, { id: parent.id, group: 'self', milestoneId: by('10 năm'), name: 'P' }),
        )
      ).code,
    ).toBe('plan.longgoal.parent_shorter');
    // gỡ cha rồi mới đổi nhóm được
    const free = await saveLongGoal(ctx, {
      id: child.id,
      group: 'self',
      milestoneId: by('3 năm'),
      name: 'C',
      parentId: null,
    });
    expect(free.group).toBe('self');
  });

  it('cha thừa hưởng đã mất hoặc nằm trong thùng rác thì bỏ liên kết, không ném lỗi', async () => {
    const { ctx, store, by, parent, child } = await mk();
    await store.trash('longGoals', parent.id);
    const r = await saveLongGoal(ctx, {
      id: child.id,
      group: 'work',
      milestoneId: by('3 năm'),
      name: 'C3',
    });
    expect(r.parentId).toBeUndefined();
    expect(r.name).toBe('C3');
  });

  it('goalTree bỏ bản ghi trong thùng rác, mốc thiếu thì milestone null', async () => {
    const { ctx, store, by, parent, child } = await mk();
    await store.trash('longGoals', child.id);
    expect(goalTree(ctx)[0].children).toHaveLength(0);
    await store.restore('longGoals', child.id);
    await store.trash('milestones', by('3 năm'));
    const node = goalTree(ctx)[0].children[0];
    expect(node.milestone).toBeNull();
    await store.trash('longGoals', parent.id);
    const roots = goalTree(ctx);
    expect(roots.map((n) => n.longGoal.id)).toEqual([child.id]);
    await store.put<never>('goals', {
      id: 'gx',
      cycleId: 'c1',
      group: 'work',
      name: 'g',
      longGoalId: child.id,
    } as never);
    await store.trash('goals', 'gx');
    expect(goalTree(ctx)[0].goals).toHaveLength(0);
  });

  it('sắp xếp ổn định khi hai mục tiêu cùng mốc "Cả đời" (vô cực)', async () => {
    const { ctx, by } = await mk();
    await saveLongGoal(ctx, { group: 'self', milestoneId: by('Cả đời'), name: 'Z' });
    await saveLongGoal(ctx, { group: 'self', milestoneId: by('Cả đời'), name: 'A' });
    expect(goalTree(ctx, 'self').map((n) => n.longGoal.name)).toEqual(['A', 'Z']);
  });
});

describe('FR-GOAL-06 I5 liên kết thừa hưởng đã mất', () => {
  it('đổi tên mục tiêu khi mục tiêu dài hạn đã bị xóa thì bỏ liên kết; id truyền vào thì vẫn kiểm', async () => {
    const { ctx, store } = await setup();
    await seedMilestones(ctx);
    const ms = store.all<Milestone>('milestones')[0];
    const lg = await saveLongGoal(ctx, { group: 'work', milestoneId: ms.id, name: 'L' });
    const { goal } = await saveGoal(ctx, {
      cycleId: 'c1',
      group: 'work',
      name: 'G',
      longGoalId: lg.id,
    });
    await store.trash('longGoals', lg.id);
    const r = await saveGoal(ctx, { id: goal.id, cycleId: 'c1', group: 'work', name: 'G2' });
    expect(r.goal.name).toBe('G2');
    expect(r.goal.longGoalId).toBeUndefined();
    expect(
      (
        await code(
          saveGoal(ctx, {
            id: goal.id,
            cycleId: 'c1',
            group: 'work',
            name: 'G2',
            longGoalId: lg.id,
          }),
        )
      ).code,
    ).toBe('record.not_found');
    expect(
      (
        await code(
          saveGoal(ctx, {
            id: goal.id,
            cycleId: 'c1',
            group: 'work',
            name: 'G2',
            longGoalId: 'nope',
          }),
        )
      ).code,
    ).toBe('record.not_found');
    expect(store.get<Goal>('goals', goal.id)?.name).toBe('G2');
  });
});

describe('FR-SET-03 và FR-REV lỗi nhỏ', () => {
  it('settings: freeFrom sai bị từ chối', async () => {
    const { store } = await setup();
    await expect(saveSettings(store, { freeFrom: '99:99' })).rejects.toMatchObject({
      code: 'plan.settings.invalid',
    });
  });

  it('FR-REV-04 hoàn tất tổng kết chu kỳ lần hai không đổi doneAt/closedAt', async () => {
    let t = new Date('2026-04-01T10:00:00.000Z');
    const { store } = await setup();
    const ctx: PlanCtx = { store, now: () => t };
    await completeCycleReview(ctx, 'c1');
    const rv = store.get<CycleReview>('cycleReviews', 'c1')!.doneAt!;
    const cl = store.get<Cycle>('cycles', 'c1')!.closedAt!;
    t = new Date('2026-04-05T10:00:00.000Z');
    await completeCycleReview(ctx, 'c1');
    expect(store.get<CycleReview>('cycleReviews', 'c1')!.doneAt!).toBe(rv);
    expect(store.get<Cycle>('cycles', 'c1')!.closedAt!).toBe(cl);
  });

  it('FR-REV-04 cycleReviewAvailable: chỉ có doneAt (chu kỳ chưa đóng) thì không mời', async () => {
    const { ctx, store } = await setup();
    expect(cycleReviewAvailable(ctx, 'c1', '2026-03-29')).toBe(true);
    await store.put<never>('cycleReviews', {
      id: 'c1',
      cycleId: 'c1',
      lessons: '',
      carryOver: '',
      doneAt: '2026-03-29T00:00:00.000Z',
    } as never);
    expect(cycleReviewAvailable(ctx, 'c1', '2026-03-29')).toBe(false);
  });

  it('FR-STAT-01 weekScore tuần ngoài 1..12 ném plan.review.bad_week', async () => {
    const { ctx } = await setup();
    expect(() => weekScore(ctx, 'c1', 0)).toThrow(
      expect.objectContaining({ code: 'plan.review.bad_week' }),
    );
    expect(() => weekScore(ctx, 'c1', 13)).toThrow(
      expect.objectContaining({ code: 'plan.review.bad_week' }),
    );
  });
});
