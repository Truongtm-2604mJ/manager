import { AppError } from '../../../src/core/errors';
import { memoryAdapter } from '../../../src/core/storage/memory';
import type { BaseRecord } from '../../../src/core/storage/types';
import { planIndex } from '../../../src/plan/service';
import type { PlanCtx } from '../../../src/plan/service/context';
import { saveGoal } from '../../../src/plan/service/goal';
import { deleteTactic, saveTactic, setTacticActive } from '../../../src/plan/service/tactic';
import { openPlanStore, PLAN_DB_STORES } from '../../../src/plan/store';
import type { Tactic } from '../../../src/plan/model/types';

async function setup() {
  const now = () => new Date('2026-03-01T10:00:00.000Z');
  const store = await openPlanStore(memoryAdapter(PLAN_DB_STORES), { now });
  const ctx: PlanCtx = { store, now };
  await store.put<never>('cycles', { id: 'c1', name: 'C1', start: '2026-01-05' } as never);
  const { goal } = await saveGoal(ctx, { cycleId: 'c1', group: 'self', name: 'G' });
  return { ctx, store, goal };
}

const code = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e as AppError;
  }
  throw new Error('không ném lỗi');
};

describe('tactic', () => {
  it('FR-TACT-01 ưu tiên mặc định Vừa, tuần 1–12', async () => {
    const { ctx, store, goal } = await setup();
    const t = await saveTactic(ctx, { goalId: goal.id, name: 'T', fromWeek: 1, toWeek: 12 });
    expect(t.priority).toBe('medium');
    expect(t.active).toBe(true);
    expect('group' in t).toBe(false);
    expect(planIndex(store).groupOf('tactics', t)).toBe('self');
    for (const [f, to] of [
      [0, 3],
      [5, 4],
      [1, 13],
      [1.5, 3],
    ]) {
      const e = await code(
        saveTactic(ctx, { goalId: goal.id, name: 'X', fromWeek: f, toWeek: to }),
      );
      expect(e.code).toBe('plan.tactic.weeks');
    }
    expect(
      (await code(saveTactic(ctx, { goalId: 'nope', name: 'X', fromWeek: 1, toWeek: 2 }))).code,
    ).toBe('plan.tactic.goal_required');
    expect(
      (await code(saveTactic(ctx, { goalId: goal.id, name: ' ', fromWeek: 1, toWeek: 2 }))).code,
    ).toBe('plan.tactic.name_required');
    const hi = await saveTactic(ctx, {
      id: t.id,
      goalId: goal.id,
      name: 'T2',
      fromWeek: 2,
      toWeek: 5,
      priority: 'high',
    });
    expect(hi.id).toBe(t.id);
    expect(hi.priority).toBe('high');
  });

  it('FR-TACT-01 giờ bỏ trống thì giữ, null thì xóa', async () => {
    const { ctx, goal } = await setup();
    const base = { goalId: goal.id, name: 'T', fromWeek: 1, toWeek: 2 };
    const t1 = await saveTactic(ctx, { ...base, start: '08:00', end: '09:00' });
    const kept = await saveTactic(ctx, { ...base, id: t1.id });
    expect(kept).toMatchObject({ start: '08:00', end: '09:00' });
    const cleared = await saveTactic(ctx, { ...base, id: t1.id, start: null, end: null });
    expect(cleared.start).toBeUndefined();
    expect(cleared.end).toBeUndefined();
  });

  it('FR-TACT-02 tạm dừng', async () => {
    const { ctx, goal } = await setup();
    const t = await saveTactic(ctx, { goalId: goal.id, name: 'T', fromWeek: 1, toWeek: 4 });
    expect((await setTacticActive(ctx, t.id, false)).active).toBe(false);
    expect((await setTacticActive(ctx, t.id, true)).active).toBe(true);
    expect((await code(setTacticActive(ctx, 'zz', true))).code).toBe('record.not_found');
  });

  it('FR-TACT-03 xóa dây chuyền', async () => {
    const { ctx, store, goal } = await setup();
    const t = await saveTactic(ctx, { goalId: goal.id, name: 'T', fromWeek: 1, toWeek: 4 });
    await store.put<never>('weekTasks', { id: 'w1', tacticId: t.id } as never);
    await store.put<never>('dayTasks', { id: 'd1', weekTaskId: 'w1' } as never);
    expect(await deleteTactic(ctx, t.id)).toEqual({ weekTasks: 1, dayTasks: 1 });
    expect(store.all<Tactic>('tactics')).toHaveLength(0);
    const stamp = store.get<BaseRecord>('tactics', t.id, { includeTrashed: true })?.deletedAt;
    expect(store.get<BaseRecord>('dayTasks', 'd1', { includeTrashed: true })?.deletedAt).toBe(
      stamp,
    );
    expect(store.all('goals')).toHaveLength(1);
  });
});
