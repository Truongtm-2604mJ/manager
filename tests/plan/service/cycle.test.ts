import { memoryAdapter } from '../../../src/core/storage/memory';
import { addDays, diffDays, weekday, type FirstDay } from '../../../src/core/util/date';
import type { Cycle, DayTask, WeekTask } from '../../../src/plan/model/types';
import type { PlanCtx } from '../../../src/plan/service/context';
import {
  alignStart,
  closeCycle,
  createCycle,
  cycleEnd,
  cycleStatus,
  dateOfWeek,
  deleteCycle,
  previewStartChange,
  reopenCycle,
  runningCycles,
  suggestStart,
  updateCycle,
  weekOf,
  workEnd,
  CYCLE_DAYS,
  PLAN_WEEKS,
  REVIEW_WEEK,
} from '../../../src/plan/service/cycle';
import { openPlanStore, PLAN_DB_STORES } from '../../../src/plan/store';

async function setup(iso = '2026-03-10T10:00:00.000Z') {
  const now = () => new Date(iso);
  const store = await openPlanStore(memoryAdapter(PLAN_DB_STORES), { now });
  const ctx: PlanCtx = { store, now };
  return { ctx, store };
}
const fake = (start: string, closedAt?: string) => ({ start, closedAt }) as Cycle;

describe('cycle', () => {
  it('FR-CYC-01 12 tuần, gợi ý ngày sau chu kỳ gần nhất, không chép gì', async () => {
    const { ctx, store } = await setup();
    expect(suggestStart(ctx)).toBe('2026-03-10');
    const a = await createCycle(ctx, { name: 'Q1', start: '2026-01-05', vision: 'v' });
    await store.put<never>('goals', { id: 'g1', cycleId: a.id } as never);
    expect(workEnd(a)).toBe('2026-03-29');
    expect(cycleEnd(a)).toBe('2026-04-05');
    expect(diffDays(a.start, cycleEnd(a))).toBe(90);
    expect(suggestStart(ctx)).toBe('2026-04-06');
    const b = await createCycle(ctx, { name: 'Q2', start: suggestStart(ctx) });
    expect(b.vision).toBe('');
    expect(b.thresholdWork).toBeNull();
    expect(store.all('goals').length).toBe(1);
    await expect(createCycle(ctx, { name: 'Q1', start: '2026-07-01' })).rejects.toMatchObject({
      code: 'plan.cycle.name_taken',
    });
  });

  it('FR-CYC-02 căn đầu tuần theo firstDay', () => {
    expect(alignStart('2026-03-11', 1)).toEqual({ date: '2026-03-09', aligned: true });
    expect(alignStart('2026-03-09', 1)).toEqual({ date: '2026-03-09', aligned: false });
    expect(alignStart('2026-03-11', 7)).toEqual({ date: '2026-03-08', aligned: true });
  });

  it('FR-CYC-02 weekOf và dateOfWeek khớp nhau mọi ngày, kể cả firstDay=7 và qua năm mới', () => {
    for (const firstDay of [1, 7] as FirstDay[]) {
      const start = alignStart('2026-11-20', firstDay).date;
      const c = fake(start);
      expect(weekday(start)).toBe(firstDay);
      expect(start < '2026-12-31' && cycleEnd(c) > '2027-01-10').toBe(true);
      for (let i = 0; i < CYCLE_DAYS; i++) {
        const d = addDays(start, i);
        const w = weekOf(c, d);
        expect(w).toBe(Math.floor(i / 7) + 1);
        expect(dateOfWeek(c, w as number, weekday(d))).toBe(d);
      }
      expect(weekOf(c, addDays(start, -1))).toBeNull();
      expect(weekOf(c, addDays(start, CYCLE_DAYS))).toBeNull();
    }
  });

  it('FR-CYC-03 đổi ngày bắt đầu báo số việc và dời đúng khoảng lệch', async () => {
    const { ctx, store } = await setup();
    const c = await createCycle(ctx, { name: 'A', start: '2026-03-02' });
    await store.put<never>('goals', { id: 'g', cycleId: c.id } as never);
    await store.put<never>('tactics', { id: 't', goalId: 'g' } as never);
    await store.put<never>('weekTasks', { id: 'w', tacticId: 't', week: 2 } as never);
    await store.put<never>('dayTasks', { id: 'd1', weekTaskId: 'w', date: '2026-03-10' } as never);
    await store.put<never>('dayTasks', { id: 'd2', weekTaskId: 'w', date: '2026-03-11' } as never);
    expect(previewStartChange(ctx, c.id, '2026-03-09')).toEqual({ dayTasks: 2 });
    await updateCycle(ctx, c.id, { start: '2026-03-09', name: 'A2' });
    expect(store.get<DayTask>('dayTasks', 'd1')?.date).toBe('2026-03-17');
    expect(store.get<DayTask>('dayTasks', 'd2')?.date).toBe('2026-03-18');
    expect(store.get<Cycle>('cycles', c.id)?.name).toBe('A2');
  });

  it('FR-CYC-03 đổi ngày bắt đầu chỉ dời việc của chu kỳ đó', async () => {
    const { ctx, store } = await setup();
    const a = await createCycle(ctx, { name: 'A', start: '2026-03-02' });
    const b = await createCycle(ctx, { name: 'B', start: '2026-03-02' });
    for (const [k, c] of [
      ['a', a],
      ['b', b],
    ] as const) {
      await store.put<never>('goals', { id: `g${k}`, cycleId: c.id } as never);
      await store.put<never>('tactics', { id: `t${k}`, goalId: `g${k}` } as never);
      await store.put<never>('weekTasks', { id: `w${k}`, tacticId: `t${k}`, week: 3 } as never);
      await store.put<never>('dayTasks', {
        id: `d${k}`,
        weekTaskId: `w${k}`,
        date: '2026-03-16',
      } as never);
    }
    await store.put<never>('dayTasks', {
      id: 'orph',
      weekTaskId: 'zz',
      date: '2026-03-16',
    } as never);
    await updateCycle(ctx, a.id, { start: '2026-03-04' });
    expect(store.get<DayTask>('dayTasks', 'da')?.date).toBe('2026-03-18');
    expect(store.get<DayTask>('dayTasks', 'db')?.date).toBe('2026-03-16');
    expect(store.get<DayTask>('dayTasks', 'orph')?.date).toBe('2026-03-16');
    expect(store.get<WeekTask>('weekTasks', 'wa')?.week).toBe(3);
  });

  it('FR-CYC-04 xóa chu kỳ qua deleteCycle', async () => {
    const { ctx, store } = await setup();
    const c = await createCycle(ctx, { name: 'A', start: '2026-03-02' });
    await store.put<never>('goals', { id: 'g', cycleId: c.id } as never);
    const n = await deleteCycle(ctx, c.id);
    expect(n.goals).toBe(1);
    expect(store.get('cycles', c.id)).toBeUndefined();
  });

  it('FR-CYC-05 hai chu kỳ trùng ngày đều chạy', async () => {
    const { ctx } = await setup();
    const a = await createCycle(ctx, { name: 'A', start: '2026-03-02' });
    const b = await createCycle(ctx, { name: 'B', start: '2026-04-06' });
    await createCycle(ctx, { name: 'C', start: '2026-09-01' });
    await closeCycle(ctx, a.id);
    expect(
      runningCycles(ctx, '2026-04-10')
        .map((c) => c.id)
        .sort(),
    ).toEqual([a.id, b.id].sort());
    expect(runningCycles(ctx, '2026-03-01')).toEqual([]);
  });

  it('FR-CYC-06 bốn trạng thái và mở lại', async () => {
    const { ctx, store } = await setup();
    const c = fake('2026-03-02');
    expect(cycleStatus(c, '2026-03-01', false)).toBe('upcoming');
    expect(cycleStatus(c, '2026-03-02', false)).toBe('running');
    expect(cycleStatus(c, '2026-05-24', false)).toBe('running');
    expect(cycleStatus(c, '2026-05-25', false)).toBe('review');
    expect(cycleStatus(fake('2026-03-02', 'x'), '2026-03-01', false)).toBe('closed');
    const made = await createCycle(ctx, { name: 'A', start: '2026-03-02' });
    await closeCycle(ctx, made.id);
    expect(store.get<Cycle>('cycles', made.id)?.closedAt).toBeTruthy();
    await reopenCycle(ctx, made.id);
    expect(store.get<Cycle>('cycles', made.id)?.closedAt).toBeUndefined();
  });

  it('FR-CYC-01 hằng số: 12 tuần thực hiện, tuần 13 tổng kết, 91 ngày', () => {
    expect([PLAN_WEEKS, REVIEW_WEEK, CYCLE_DAYS]).toEqual([12, 13, 91]);
  });

  it('FR-CYC-06 ranh giới tuần 12, tuần 13 và sau tuần 13', async () => {
    const { ctx } = await setup('2026-03-10T10:00:00.000Z');
    const c = await createCycle(ctx, { name: 'A', start: '2026-01-05' });
    const wk12 = '2026-03-29';
    const wk13 = '2026-03-30';
    const last = '2026-04-05';
    const after = '2026-04-06';
    expect(workEnd(c)).toBe(wk12);
    expect(cycleEnd(c)).toBe(last);
    expect(weekOf(c, wk12)).toBe(12);
    expect(weekOf(c, wk13)).toBe(13);
    expect(weekOf(c, last)).toBe(13);
    expect(weekOf(c, after)).toBeNull();
    expect(cycleStatus(c, wk12, false)).toBe('running');
    expect(cycleStatus(c, wk13, false)).toBe('review');
    expect(cycleStatus(c, after, false)).toBe('review');
    expect(cycleStatus(fake('2026-01-05', 'x'), wk13, false)).toBe('closed');
    expect(runningCycles(ctx, wk12)).toHaveLength(1);
    expect(runningCycles(ctx, wk13)).toHaveLength(1);
    expect(runningCycles(ctx, last)).toHaveLength(1);
    expect(runningCycles(ctx, after)).toEqual([]);
    expect(suggestStart(ctx)).toBe(after);
  });

  it('FR-CYC-03 đổi ngày bắt đầu dời cả việc tuần 13', async () => {
    const { ctx, store } = await setup();
    const c = await createCycle(ctx, { name: 'A', start: '2026-01-05' });
    await store.put<never>('goals', { id: 'g', cycleId: c.id } as never);
    await store.put<never>('tactics', { id: 't', goalId: 'g' } as never);
    await store.put<never>('weekTasks', { id: 'w', tacticId: 't', week: 13 } as never);
    await store.put<never>('dayTasks', { id: 'd', weekTaskId: 'w', date: '2026-03-31' } as never);
    expect(previewStartChange(ctx, c.id, '2026-01-12')).toEqual({ dayTasks: 1 });
    await updateCycle(ctx, c.id, { start: '2026-01-12' });
    expect(store.get<DayTask>('dayTasks', 'd')?.date).toBe('2026-04-07');
  });
});
