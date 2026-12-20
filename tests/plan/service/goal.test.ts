import { AppError } from '../../../src/core/errors';
import { memoryAdapter } from '../../../src/core/storage/memory';
import type { BaseRecord } from '../../../src/core/storage/types';
import type { Goal, LongGoal } from '../../../src/plan/model/types';
import type { PlanCtx } from '../../../src/plan/service/context';
import {
  deleteGoal,
  goalProgress,
  relinkGoal,
  saveGoal,
  setGoalAchieved,
  setGoalCurrent,
} from '../../../src/plan/service/goal';
import { openPlanStore, PLAN_DB_STORES } from '../../../src/plan/store';

async function setup() {
  const now = () => new Date('2026-03-01T10:00:00.000Z');
  const store = await openPlanStore(memoryAdapter(PLAN_DB_STORES), { now });
  const ctx: PlanCtx = { store, now };
  const put = (s: string, r: Record<string, unknown>) => store.put<never>(s, r as never);
  await put('cycles', { id: 'c1', name: 'C1', start: '2026-01-05' });
  await put('longGoals', { id: 'lw', areaId: 'ar-su-nghiep', name: 'LW', milestoneId: 'm' });
  await put('longGoals', { id: 'ls', areaId: 'ar-the-chat', name: 'LS', milestoneId: 'm' });
  return { ctx, store, put };
}

const code = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e as AppError;
  }
  throw new Error('không ném lỗi');
};

describe('goal', () => {
  it('FR-GOAL-01 lĩnh vực gắn trực tiếp: lưu khi chưa gắn kế hoạch, lĩnh vực đã mất thì bỏ, không ràng buộc nhóm', async () => {
    const { ctx } = await setup();
    const ok = await saveGoal(ctx, {
      cycleId: 'c1',
      group: 'work',
      name: 'A',
      areaId: 'ar-the-chat',
    });
    expect(ok.goal.areaId).toBe('ar-the-chat');
    const self = await saveGoal(ctx, {
      cycleId: 'c1',
      group: 'self',
      name: 'B',
      areaId: 'ar-su-nghiep',
    });
    expect(self.goal.areaId).toBe('ar-su-nghiep');
    const gone = await saveGoal(ctx, {
      cycleId: 'c1',
      group: 'work',
      name: 'C',
      areaId: 'khong-co',
    });
    expect(gone.goal.areaId).toBeUndefined();
  });

  it('FR-GOAL-01 mục tiêu trung hạn tùy chọn; nhóm work và self cùng gắn được một kế hoạch', async () => {
    const { ctx } = await setup();
    const free = await saveGoal(ctx, { cycleId: 'c1', group: 'work', name: 'A' });
    expect(free.goal.longGoalId).toBeUndefined();
    expect(free.goal.achieved).toBe(false);
    const linked = await saveGoal(ctx, {
      cycleId: 'c1',
      group: 'work',
      name: 'B',
      longGoalId: 'lw',
    });
    expect(linked.goal.longGoalId).toBe('lw');
    const other = await saveGoal(ctx, {
      cycleId: 'c1',
      group: 'self',
      name: 'C',
      longGoalId: 'lw',
    });
    expect(other.goal.longGoalId).toBe('lw');
    expect(
      (await code(saveGoal(ctx, { cycleId: 'c1', group: 'work', name: 'E', longGoalId: 'nope' })))
        .code,
    ).toBe('record.not_found');
    expect((await code(saveGoal(ctx, { cycleId: 'nope', group: 'work', name: 'D' }))).code).toBe(
      'plan.goal.cycle_required',
    );
    expect((await code(saveGoal(ctx, { cycleId: 'c1', group: 'work', name: 'A' }))).code).toBe(
      'plan.goal.name_taken',
    );
    // sửa chính nó không trùng tên; đổi sang tên đã có thì lỗi
    const again = await saveGoal(ctx, {
      id: free.goal.id,
      cycleId: 'c1',
      group: 'work',
      name: 'A',
    });
    expect(again.goal.id).toBe(free.goal.id);
  });

  it('FR-GOAL-02 mục tiêu thứ tư trong nhóm có cảnh báo nhưng vẫn lưu', async () => {
    const { ctx, store } = await setup();
    for (const n of ['1', '2', '3']) {
      const r = await saveGoal(ctx, { cycleId: 'c1', group: 'work', name: n });
      expect(r.warnings).toEqual([]);
    }
    const other = await saveGoal(ctx, { cycleId: 'c1', group: 'self', name: 'x' });
    expect(other.warnings).toEqual([]);
    const fourth = await saveGoal(ctx, { cycleId: 'c1', group: 'work', name: '4' });
    expect(fourth.warnings).toEqual(['plan.goal.too_many']);
    expect(store.all<Goal>('goals').filter((g) => g.group === 'work')).toHaveLength(4);
    // sửa mục tiêu đã có không tự đếm thêm
    const edit = await saveGoal(ctx, {
      id: fourth.goal.id,
      cycleId: 'c1',
      group: 'work',
      name: '4b',
    });
    expect(edit.warnings).toEqual(['plan.goal.too_many']);
    const three = await saveGoal(ctx, {
      id: other.goal.id,
      cycleId: 'c1',
      group: 'self',
      name: 'y',
    });
    expect(three.warnings).toEqual([]);
  });

  it('FR-GOAL-03 tiến độ và giới hạn 0–100%', async () => {
    const g = (start: number | null, current: number | null, target: number | null) =>
      goalProgress({ start, current, target } as Goal);
    expect(g(0, 50, 100)).toBe(0.5);
    expect(g(10, 20, 30)).toBe(0.5);
    expect(g(0, 150, 100)).toBe(1);
    expect(g(0, -5, 100)).toBe(0);
    expect(g(100, 70, 40)).toBe(0.5);
    expect(g(null, 1, 2)).toBeNull();
    expect(g(0, null, 2)).toBeNull();
    expect(g(0, 1, null)).toBeNull();
    expect(g(5, 5, 5)).toBeNull();

    const { ctx } = await setup();
    const { goal } = await saveGoal(ctx, {
      cycleId: 'c1',
      group: 'self',
      name: 'Chạy',
      start: 0,
      target: 10,
    });
    const upd = await setGoalCurrent(ctx, goal.id, 4);
    expect(goalProgress(upd)).toBe(0.4);
    expect((await setGoalAchieved(ctx, goal.id, true)).achieved).toBe(true);
    expect((await setGoalAchieved(ctx, goal.id, false)).achieved).toBe(false);
    expect((await code(setGoalCurrent(ctx, 'zz', 1))).code).toBe('record.not_found');
  });

  it('FR-GOAL-05 xóa kéo theo nhiệm vụ và việc ngày', async () => {
    const { ctx, store, put } = await setup();
    const { goal } = await saveGoal(ctx, { cycleId: 'c1', group: 'work', name: 'G' });
    await put('tactics', { id: 't1', goalId: goal.id });
    await put('weekTasks', { id: 'w1', tacticId: 't1' });
    await put('dayTasks', { id: 'd1', weekTaskId: 'w1' });
    const n = await deleteGoal(ctx, goal.id);
    expect(n).toEqual({ tactics: 1, weekTasks: 1, dayTasks: 1 });
    const stamp = store.get<BaseRecord>('goals', goal.id, { includeTrashed: true })?.deletedAt;
    expect(stamp).toBeTruthy();
    expect(store.get<BaseRecord>('dayTasks', 'd1', { includeTrashed: true })?.deletedAt).toBe(
      stamp,
    );
    expect(store.all('goals')).toHaveLength(0);
  });

  it('FR-GOAL-06 gắn lại cha cả khi chu kỳ đã kết thúc', async () => {
    const { ctx, store, put } = await setup();
    const { goal } = await saveGoal(ctx, { cycleId: 'c1', group: 'work', name: 'G' });
    await put('cycles', {
      id: 'c1',
      name: 'C1',
      start: '2026-01-05',
      closedAt: '2026-04-01T00:00:00.000Z',
    });
    const a = await relinkGoal(ctx, goal.id, 'lw');
    expect(a.longGoalId).toBe('lw');
    const b2 = await relinkGoal(ctx, goal.id, 'ls');
    expect(b2.longGoalId).toBe('ls');
    expect((await code(relinkGoal(ctx, goal.id, 'nope'))).code).toBe('record.not_found');
    const b = await relinkGoal(ctx, goal.id, null);
    expect('longGoalId' in b).toBe(false);
    expect(store.get<Goal>('goals', goal.id)?.longGoalId).toBeUndefined();
    expect(store.all<LongGoal>('longGoals')).toHaveLength(2);
  });

  it('FR-GOAL-01 sửa mục tiêu giữ liên kết; null để gỡ; gắn kế hoạch thì bỏ lĩnh vực gắn trực tiếp', async () => {
    const { ctx } = await setup();
    const { goal } = await saveGoal(ctx, {
      cycleId: 'c1',
      group: 'work',
      name: 'A',
      areaId: 'ar-tai-chinh',
    });
    expect(goal.areaId).toBe('ar-tai-chinh');
    const linked = await saveGoal(ctx, {
      id: goal.id,
      cycleId: 'c1',
      group: 'work',
      name: 'A',
      longGoalId: 'lw',
    });
    expect(linked.goal.longGoalId).toBe('lw');
    expect('areaId' in linked.goal).toBe(false);
    const kept = await saveGoal(ctx, { id: goal.id, cycleId: 'c1', group: 'self', name: 'A2' });
    expect(kept.goal.longGoalId).toBe('lw');
    const cleared = await saveGoal(ctx, {
      id: goal.id,
      cycleId: 'c1',
      group: 'self',
      name: 'A2',
      longGoalId: null,
      areaId: null,
    });
    expect('longGoalId' in cleared.goal).toBe(false);
    expect('areaId' in cleared.goal).toBe(false);
  });

  it('FR-GOAL-06 gắn lại kế hoạch thì lĩnh vực gắn trực tiếp bị bỏ', async () => {
    const { ctx } = await setup();
    const { goal } = await saveGoal(ctx, {
      cycleId: 'c1',
      group: 'work',
      name: 'A',
      areaId: 'ar-tai-chinh',
    });
    expect(goal.areaId).toBe('ar-tai-chinh');
    const b = await relinkGoal(ctx, goal.id, 'lw');
    expect('areaId' in b).toBe(false);
  });
});
