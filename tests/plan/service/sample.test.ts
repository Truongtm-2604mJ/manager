import type { BaseRecord } from '../../../src/core/storage/types';
import { addDays, startOfWeek } from '../../../src/core/util/date';
import type { Cycle, DayTask, Goal, WeekTask } from '../../../src/plan/model/types';
import { saveDayTask, suggestDay } from '../../../src/plan/service/day';
import { clearSampleData, hasSampleData, loadSampleData } from '../../../src/plan/service/sample';
import { PLAN_STORES } from '../../../src/plan/sheet/tables';
import { addTactic, addWeekTask, code, setup } from './helpers5';

// 2026-01-07 là Thứ Tư; tuần chứa nó bắt đầu 2026-01-05.
const NOW = () => new Date(2026, 0, 7, 10, 0);

describe('sample', () => {
  it('4a-mẫu loadSampleData tạo một chu kỳ chứa hôm nay, 2 mục tiêu mỗi nhóm, việc tuần của tuần này, việc ngày hôm nay và hôm qua (hôm qua có đánh giá); mọi id bắt đầu demo-', async () => {
    const { ctx, store } = await setup(NOW);
    await store.remove('cycles', 'c1');
    await loadSampleData(ctx);
    const cycles = store.all<Cycle>('cycles');
    expect(cycles).toHaveLength(1);
    expect(cycles[0].start).toBe(addDays(startOfWeek('2026-01-07', 1), -14));
    const goals = store.all<Goal>('goals');
    expect(goals.filter((g) => g.group === 'work')).toHaveLength(2);
    expect(goals.filter((g) => g.group === 'self')).toHaveLength(2);
    expect(store.all<WeekTask>('weekTasks').every((w) => w.week === 3)).toBe(true);
    expect(store.all('weekTasks').length).toBeGreaterThan(0);
    const days = store.all<DayTask>('dayTasks');
    expect(days.filter((d) => d.date === '2026-01-07').length).toBeGreaterThan(0);
    const yest = days.filter((d) => d.date === '2026-01-06');
    expect(yest.length).toBeGreaterThan(0);
    expect(yest.every((d) => d.percent !== null && d.percent !== undefined)).toBe(true);
    for (const t of PLAN_STORES) {
      for (const r of store.all(t, { includeTrashed: true })) expect(r.id).toMatch(/^demo-/);
    }
  });

  it('4a-mẫu suggestDay(hôm nay) có ít nhất một đề xuất sau khi nạp mẫu', async () => {
    for (const d of [5, 7, 10, 11]) {
      const { ctx, store } = await setup(() => new Date(2026, 0, d, 10, 0));
      await store.remove('cycles', 'c1');
      await loadSampleData(ctx);
      expect(suggestDay(ctx, `2026-01-${String(d).padStart(2, '0')}`).length).toBeGreaterThan(0);
    }
  });

  it('4a-mẫu loadSampleData khi đã có mẫu thì báo plan.sample.present', async () => {
    const { ctx } = await setup(NOW);
    expect(hasSampleData(ctx)).toBe(false);
    await loadSampleData(ctx);
    expect(hasSampleData(ctx)).toBe(true);
    expect((await code(loadSampleData(ctx))).code).toBe('plan.sample.present');
  });

  it('4a-mẫu clearSampleData xóa hẳn bản ghi demo- và bản ghi người dùng tạo dưới cha demo-, giữ bản ghi khác', async () => {
    const { ctx, store } = await setup(NOW);
    const own = await addWeekTask(ctx, (await addTactic(ctx, 'work')).id);
    await loadSampleData(ctx);
    const mine = await saveDayTask(ctx, {
      weekTaskId: 'demo-wt-w1',
      date: '2026-01-07',
      start: '14:00',
      end: '15:00',
    });
    await store.trash('dayTasks', mine.task.id);
    const kept = await saveDayTask(ctx, {
      weekTaskId: own.id,
      date: '2026-01-07',
      start: '16:00',
      end: '17:00',
    });
    const n = await clearSampleData(ctx);
    expect(n).toBeGreaterThan(0);
    expect(hasSampleData(ctx)).toBe(false);
    expect(store.get('dayTasks', mine.task.id, { includeTrashed: true })).toBeUndefined();
    for (const t of PLAN_STORES) {
      for (const r of store.all<BaseRecord & { weekTaskId?: string }>(t, {
        includeTrashed: true,
      })) {
        expect(r.id.startsWith('demo-')).toBe(false);
        expect(r.weekTaskId?.startsWith('demo-') ?? false).toBe(false);
      }
    }
    expect(store.get('dayTasks', kept.task.id)).toBeDefined();
    expect(store.get('cycles', 'c1')).toBeDefined();
    expect(await clearSampleData(ctx)).toBe(0);
  });
});
