import type { Cycle } from '../../../src/plan/model/types';
import type { DayTask } from '../../../src/plan/model/types';
import { goalProgress } from '../../../src/plan/service/goal';
import { saveDayTask } from '../../../src/plan/service/day';
import { cycleScore, dayScore, weekScore, weekTable } from '../../../src/plan/service/score';
import { addTactic, addWeekTask, setup } from './helpers5';

type Ctx = Awaited<ReturnType<typeof setup>>['ctx'];

async function task(ctx: Ctx, wtId: string, date: string, start: string, percent: number | null) {
  const end = `${String(Number(start.slice(0, 2)) + 1).padStart(2, '0')}:00`;
  const { task: t } = await saveDayTask(ctx, {
    weekTaskId: wtId,
    date,
    start: start as never,
    end: end as never,
    percent: percent as never,
  });
  return t as DayTask;
}

describe('score', () => {
  it('FR-STAT-01 điểm theo nhóm cho ngày, tuần, chu kỳ; đạt khi ≥ ngưỡng', async () => {
    const { ctx } = await setup();
    const tw = await addTactic(ctx, 'work');
    const ts = await addTactic(ctx, 'self');
    const ww = await addWeekTask(ctx, tw.id);
    const ws = await addWeekTask(ctx, ts.id);
    await task(ctx, ww.id, '2026-01-05', '08:00', 100);
    await task(ctx, ww.id, '2026-01-05', '09:00', 50);
    await task(ctx, ws.id, '2026-01-05', '20:00', 100);
    await task(ctx, ww.id, '2026-01-06', '08:00', 100);

    const d = dayScore(ctx, '2026-01-05');
    expect(d.work).toEqual({ planned: 2, done: 1, value: 50 });
    expect(d.self).toEqual({ planned: 1, done: 1, value: 100 });
    expect(dayScore(ctx, '2026-01-05', 'nope').work.planned).toBe(0);

    const w = weekScore(ctx, 'c1', 1);
    expect(w.work).toMatchObject({ planned: 3, done: 2, threshold: 85, passed: false });
    expect(w.work.value).toBeCloseTo(66.67, 1);
    expect(w.self).toMatchObject({ value: 100, passed: true });
    expect(weekScore(ctx, 'c1', 2).work).toMatchObject({ value: null, passed: null });

    const c = cycleScore(ctx, 'c1');
    expect(c.work.average).toBeCloseTo(66.67, 1);
    expect(c.work.weeksPassed).toBe(0);
    expect(c.self).toEqual({ average: 100, weeksPassed: 1 });
  });

  it('FR-STAT-01 không có việc → null, mục tiêu đích = đầu → null', async () => {
    const { ctx } = await setup();
    expect(dayScore(ctx, '2026-01-05').work).toEqual({ planned: 0, done: 0, value: null });
    expect(weekScore(ctx, 'c1', 3).self.value).toBeNull();
    expect(weekScore(ctx, 'c1', 3).self.passed).toBeNull();
    expect(cycleScore(ctx, 'c1').work).toEqual({ average: null, weeksPassed: 0 });
    expect(weekTable(ctx, 'c1')).toHaveLength(12);
    expect(goalProgress({ start: 5, current: 7, target: 5 })).toBeNull();
    expect(goalProgress({ start: null, current: 7, target: 9 })).toBeNull();
  });

  it('FR-SET-03 ngưỡng chu kỳ null dùng Cài đặt', async () => {
    const { ctx, store } = await setup();
    const tw = await addTactic(ctx, 'work');
    const ww = await addWeekTask(ctx, tw.id);
    await task(ctx, ww.id, '2026-01-05', '08:00', 100);
    await task(ctx, ww.id, '2026-01-05', '09:00', 0);
    expect(weekScore(ctx, 'c1', 1).work.threshold).toBe(85);
    const cy = store.get<Cycle>('cycles', 'c1');
    await store.put<never>('cycles', { ...cy, thresholdWork: 50, thresholdSelf: null } as never);
    const w = weekScore(ctx, 'c1', 1);
    expect(w.work).toMatchObject({ threshold: 50, passed: true });
    expect(w.self.threshold).toBe(85);
  });

  it('FR-STAT-02 bảng 12 tuần', async () => {
    const { ctx } = await setup();
    const tw = await addTactic(ctx, 'work');
    const ww = await addWeekTask(ctx, tw.id);
    await task(ctx, ww.id, '2026-01-12', '08:00', 100);
    const rows = weekTable(ctx, 'c1');
    expect(rows.map((r) => r.week)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(rows[0].work.value).toBeNull();
    expect(rows[1].work).toMatchObject({ value: 100, passed: true });
    expect(rows[1].self.value).toBeNull();
  });

  it('FR-DATA-02 việc ngày mồ côi không tính vào chu kỳ, không làm lỗi', async () => {
    const { ctx, store } = await setup();
    await store.put<never>('dayTasks', {
      id: 'x',
      weekTaskId: 'gone',
      date: '2026-01-05',
      start: '08:00',
      end: '09:00',
      percent: 100,
    } as never);
    expect(dayScore(ctx, '2026-01-05').work.planned).toBe(0);
    expect(weekScore(ctx, 'c1', 1).work.planned).toBe(0);
  });

  it('FR-DATA-02 việc ngày thiếu chu kỳ nhưng còn nhóm vẫn tính điểm ngày không chu kỳ', async () => {
    const { ctx, store } = await setup();
    const tw = await addTactic(ctx, 'work');
    const ww = await addWeekTask(ctx, tw.id);
    await task(ctx, ww.id, '2026-01-05', '08:00', 100);
    await store.trash('cycles', 'c1');
    expect(dayScore(ctx, '2026-01-05').work).toEqual({ planned: 1, done: 1, value: 100 });
  });

  it('FR-STAT-01 việc tuần 13 tính vào điểm ngày, không vào điểm chu kỳ', async () => {
    const { ctx } = await setup();
    const tw = await addTactic(ctx, 'work');
    const ww = await addWeekTask(ctx, tw.id);
    await task(ctx, ww.id, '2026-03-23', '08:00', 100); // tuần 12
    await task(ctx, ww.id, '2026-03-30', '08:00', 0); // tuần 13
    expect(dayScore(ctx, '2026-03-30').work).toEqual({ planned: 1, done: 0, value: 0 });
    expect(weekScore(ctx, 'c1', 13).work).toMatchObject({ planned: 1, done: 0, value: 0 });
    expect(weekScore(ctx, 'c1', 12).work.value).toBe(100);
    expect(weekTable(ctx, 'c1')).toHaveLength(12);
    expect(weekTable(ctx, 'c1').at(-1)?.week).toBe(12);
    expect(cycleScore(ctx, 'c1').work).toEqual({ average: 100, weeksPassed: 1 });
  });
});
