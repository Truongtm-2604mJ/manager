import { memoryAdapter } from '../../../src/core/storage/memory';
import { planIndex } from '../../../src/plan/service/index';
import { openPlanStore, PLAN_DB_STORES } from '../../../src/plan/store';

describe('plan index', () => {
  it('index: tactic → goal → cycle, nhóm theo goal; cha thiếu → null', async () => {
    const store = await openPlanStore(memoryAdapter(PLAN_DB_STORES));
    await store.put<never>('cycles', { id: 'c1' } as never);
    await store.put<never>('goals', { id: 'g1', cycleId: 'c1', group: 'self' } as never);
    const t = await store.put<never>('tactics', { id: 't1', goalId: 'g1' } as never);
    const orphan = await store.put<never>('tactics', { id: 't2', goalId: 'zz' } as never);
    const w = await store.put<never>('weekTasks', { id: 'w1', tacticId: 't1' } as never);
    const d = await store.put<never>('dayTasks', { id: 'd1', weekTaskId: 'w1' } as never);

    const idx = planIndex(store);
    expect(idx.cycleIdOf('tactics', t)).toBe('c1');
    expect(idx.groupOf('tactics', t)).toBe('self');
    expect(idx.cycleIdOf('dayTasks', d)).toBe('c1');
    expect(idx.groupOf('weekTasks', w)).toBe('self');
    expect(idx.goalOfTactic.get('t1')).toBe('g1');
    expect(idx.cycleIdOf('tactics', orphan)).toBeNull();
    expect(idx.groupOf('tactics', orphan)).toBeNull();
    expect(planIndex(store)).toBe(idx);

    await store.trash('cycles', 'c1');
    const after = planIndex(store);
    expect(after).not.toBe(idx);
    expect(after.cycleIdOf('dayTasks', d)).toBeNull();
    expect(after.groupOf('dayTasks', d)).toBe('self');
  });
});
