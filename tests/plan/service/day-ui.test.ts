import { deleteDayTask, saveDayTasks } from '../../../src/plan/service/day';
import { addTactic, addWeekTask, code, setup } from './helpers5';

const MON = '2026-01-05';

describe('day-ui', () => {
  it('FR-DAY-01 saveDayTasks lưu tất cả trong một lô; một việc sai giờ thì không lưu việc nào', async () => {
    const { ctx, store } = await setup();
    const w = await addWeekTask(ctx, (await addTactic(ctx, 'work')).id);
    const r = await saveDayTasks(ctx, [
      { weekTaskId: w.id, date: MON, start: '09:00', end: '10:00' },
      { weekTaskId: w.id, date: MON, start: '11:00', end: '12:00' },
    ]);
    expect(r.tasks).toHaveLength(2);
    expect(r.warnings).toEqual([[], []]);
    expect(store.all('dayTasks')).toHaveLength(2);
    const bad = await code(
      saveDayTasks(ctx, [
        { weekTaskId: w.id, date: MON, start: '13:00', end: '14:00' },
        { weekTaskId: w.id, date: MON, start: '15:00', end: '15:00' },
      ]),
    );
    expect(bad.code).toBe('plan.day.end_before_start');
    expect(store.all('dayTasks')).toHaveLength(2);
  });

  it('FR-DAY-04 saveDayTasks báo trùng giờ giữa hai việc mới', async () => {
    const { ctx } = await setup();
    const w = await addWeekTask(ctx, (await addTactic(ctx, 'work')).id);
    const r = await saveDayTasks(ctx, [
      { weekTaskId: w.id, date: MON, start: '09:00', end: '10:00' },
      { weekTaskId: w.id, date: MON, start: '09:30', end: '10:30' },
      { weekTaskId: w.id, date: '2026-01-06', start: '09:30', end: '10:30' },
    ]);
    expect(r.warnings[0]).toEqual([]);
    expect(r.warnings[1]).toEqual(['plan.day.overlap']);
    expect(r.warnings[2]).toEqual([]);
  });

  it('NFR-USE-04 deleteDayTask đưa việc vào thùng rác, khôi phục được', async () => {
    const { ctx, store } = await setup();
    const w = await addWeekTask(ctx, (await addTactic(ctx, 'work')).id);
    const { tasks } = await saveDayTasks(ctx, [
      { weekTaskId: w.id, date: MON, start: '09:00', end: '10:00' },
    ]);
    await deleteDayTask(ctx, tasks[0].id);
    expect(store.get('dayTasks', tasks[0].id)).toBeUndefined();
    expect(store.get('dayTasks', tasks[0].id, { includeTrashed: true })?.deletedAt).toBeTruthy();
    await store.restore('dayTasks', tasks[0].id);
    expect(store.get('dayTasks', tasks[0].id)).toBeDefined();
    expect((await code(deleteDayTask(ctx, 'nope'))).code).toBe('record.not_found');
  });
});
