import type { BaseRecord } from '../../../src/core/storage/types';
import { memoryAdapter } from '../../../src/core/storage/memory';
import {
  afterSync,
  countDescendants,
  restoreCascade,
  trashCascade,
} from '../../../src/plan/service/cascade';
import type { PlanCtx } from '../../../src/plan/service/context';
import { openPlanStore, PLAN_DB_STORES } from '../../../src/plan/store';

async function setup() {
  const clock = { t: new Date('2026-03-01T10:00:00.000Z') };
  const now = () => new Date(clock.t);
  const store = await openPlanStore(memoryAdapter(PLAN_DB_STORES), { now });
  const ctx: PlanCtx = { store, now };
  const put = (s: string, r: Record<string, unknown>) => store.put<never>(s, r as never);
  await put('cycles', { id: 'c1' });
  await put('goals', { id: 'g1', cycleId: 'c1' });
  await put('goals', { id: 'g2', cycleId: 'c1' });
  await put('tactics', { id: 't1', goalId: 'g1' });
  await put('weekTasks', { id: 'w1', tacticId: 't1' });
  await put('weekTasks', { id: 'w2', tacticId: 't1' });
  await put('dayTasks', { id: 'd1', weekTaskId: 'w1' });
  await put('dayTasks', { id: 'd2', weekTaskId: 'w2' });
  await put('blocks', { id: 'b1', cycleId: 'c1' });
  await put('weekReviews', { id: 'wr1', cycleId: 'c1' });
  await put('cycleReviews', { id: 'cr1', cycleId: 'c1' });
  return { ctx, store, clock, put };
}

describe('cascade', () => {
  it('FR-CYC-04 xóa chu kỳ đưa mọi con cháu vào thùng rác, đếm đúng', async () => {
    const { ctx, store } = await setup();
    expect(countDescendants(store, 'cycles', 'c1')).toEqual({
      goals: 2,
      blocks: 1,
      weekReviews: 1,
      cycleReviews: 1,
      tactics: 1,
      weekTasks: 2,
      dayTasks: 2,
    });
    const n = await trashCascade(ctx, 'cycles', 'c1');
    expect(n.dayTasks).toBe(2);
    const stamp = store.get<BaseRecord>('cycles', 'c1', {
      includeTrashed: true,
    })?.deletedAt;
    expect(stamp).toBeTruthy();
    for (const [s, id] of [
      ['goals', 'g1'],
      ['goals', 'g2'],
      ['tactics', 't1'],
      ['weekTasks', 'w2'],
      ['dayTasks', 'd1'],
      ['blocks', 'b1'],
      ['cycleReviews', 'cr1'],
    ]) {
      expect(store.get<BaseRecord>(s, id, { includeTrashed: true })?.deletedAt).toBe(stamp);
      expect(store.get(s, id)).toBeUndefined();
    }
  });

  it('FR-CYC-04 khôi phục chỉ đưa về con bị xóa cùng lần', async () => {
    const { ctx, store, clock } = await setup();
    await store.trash('dayTasks', 'd2'); // xóa riêng trước
    clock.t = new Date('2026-03-02T10:00:00.000Z');
    await trashCascade(ctx, 'cycles', 'c1');
    clock.t = new Date('2026-03-03T10:00:00.000Z');
    // con khi cha còn trong thùng rác → từ chối
    await expect(restoreCascade(ctx, 'goals', 'g1')).rejects.toMatchObject({
      code: 'plan.restore.parent_trashed',
    });
    await restoreCascade(ctx, 'cycles', 'c1');
    expect(store.get('cycles', 'c1')).toBeDefined();
    expect(store.get('dayTasks', 'd1')).toBeDefined();
    expect(store.get('goals', 'g2')).toBeDefined();
    expect(store.get('dayTasks', 'd2')).toBeUndefined(); // vẫn trong thùng rác
    // xóa lại rồi khôi phục: d2 vẫn ở ngoài
    clock.t = new Date('2026-03-04T10:00:00.000Z');
    await trashCascade(ctx, 'cycles', 'c1');
    await restoreCascade(ctx, 'cycles', 'c1');
    expect(store.get('dayTasks', 'd2')).toBeUndefined();
    expect(store.get('dayTasks', 'd1')).toBeDefined();
  });

  it('FR-DATA-02 sau đồng bộ, con của cha đã xóa vào thùng rác; con mồ côi không làm lỗi dịch vụ', async () => {
    const { ctx, store, put } = await setup();
    await store.trash('weekTasks', 'w1'); // cha bị xóa (như từ máy khác)
    await put('dayTasks', { id: 'dx', weekTaskId: 'missing' }); // mồ côi thật
    const n = await afterSync(ctx);
    expect(n).toBe(1);
    expect(store.get('dayTasks', 'd1')).toBeUndefined();
    const w = store.get<BaseRecord>('weekTasks', 'w1', { includeTrashed: true });
    expect(store.get<BaseRecord>('dayTasks', 'd1', { includeTrashed: true })?.deletedAt).toBe(
      w?.deletedAt,
    );
    expect(store.get('dayTasks', 'dx')).toBeDefined();
    expect(countDescendants(store, 'weekTasks', 'nope')).toEqual({});
    expect(await afterSync(ctx)).toBe(0);
    // chuỗi: xóa goal g2 gốc → không có con; xóa tactic → cháu theo
    await store.trash('tactics', 't1');
    expect(await afterSync(ctx)).toBe(2); // w2 và d2 (cháu theo cha cùng lượt)
    expect(store.get('dayTasks', 'd2')).toBeUndefined();
    await restoreCascade(ctx, 'tactics', 't1');
    expect(store.get('weekTasks', 'w2')).toBeDefined();
    expect(store.get('dayTasks', 'd2')).toBeDefined();
  });
});
