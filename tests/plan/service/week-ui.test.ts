import type { Block, DayTask, WeekTask } from '../../../src/plan/model/types';
import { deleteBlock, saveBlock } from '../../../src/plan/service/block';
import { restoreCascade } from '../../../src/plan/service/cascade';
import { saveDayTask } from '../../../src/plan/service/day';
import { deleteWeekTask } from '../../../src/plan/service/week';
import { addTactic, addWeekTask, setup } from './helpers5';

describe('week-ui services', () => {
  it('FR-WEEK-02 xóa việc tuần đưa việc ngày con vào thùng rác, khôi phục được', async () => {
    const { ctx, store } = await setup();
    const wt = await addWeekTask(ctx, (await addTactic(ctx, 'work')).id);
    const { task } = await saveDayTask(ctx, {
      weekTaskId: wt.id,
      date: '2026-01-05',
      start: '09:00',
      end: '10:00',
    });
    const counts = await deleteWeekTask(ctx, wt.id);
    expect(counts).toEqual({ dayTasks: 1 });
    expect(store.get<WeekTask>('weekTasks', wt.id)).toBeUndefined();
    expect(store.get<DayTask>('dayTasks', task.id)).toBeUndefined();
    await restoreCascade(ctx, 'weekTasks', wt.id);
    expect(store.get<WeekTask>('weekTasks', wt.id)).toBeDefined();
    expect(store.get<DayTask>('dayTasks', task.id)).toBeDefined();
  });

  it('FR-WEEK-04 xóa khối thời gian', async () => {
    const { ctx, store } = await setup();
    const b = await saveBlock(ctx, {
      cycleId: 'c1',
      week: 1,
      name: 'Buffer',
      start: '09:00',
      end: '10:00',
    });
    await deleteBlock(ctx, b.id);
    expect(store.get<Block>('blocks', b.id)).toBeUndefined();
    expect(store.get<Block>('blocks', b.id, { includeTrashed: true })?.deletedAt).toBeTruthy();
  });
});
