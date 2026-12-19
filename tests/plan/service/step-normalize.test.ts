import { describe, expect, it } from 'vitest';
import type { DayTask, Step, WeekTask } from '../../../src/plan/model/types';
import { saveDayTask } from '../../../src/plan/service/day';
import { normalizeSteps } from '../../../src/plan/service/step-normalize';
import { stepsOf } from '../../../src/plan/service/step';
import { saveWeekTasks } from '../../../src/plan/service/week';
import { addTactic, setup } from './helpers5';

async function base() {
  const { ctx, store } = await setup();
  const t = await addTactic(ctx, 'work');
  return { ctx, store, t };
}

type Ctx = Awaited<ReturnType<typeof setup>>['ctx'];

async function week(ctx: Ctx, tacticId: string, w: number, steps: string[]): Promise<WeekTask> {
  const [wt] = await saveWeekTasks(ctx, [{ tacticId, week: w }]);
  // ghi thẳng dữ liệu cũ (kiểu `[x]`), không qua service
  return ctx.store.put<WeekTask>('weekTasks', { ...wt, steps });
}

describe('normalizeSteps', () => {
  it('FR-STEP-14 chuyển [x] thành bước đã xong, ghi lại tên chuẩn, lần hai trả 0', async () => {
    const { ctx, store, t } = await base();
    const wt = await week(ctx, t.id, 1, ['[x] Chương 1', 'Chương 2']);
    expect(await normalizeSteps(ctx)).toBeGreaterThan(0);
    expect(stepsOf(ctx, t.id).map((s) => [s.name, s.order, s.done])).toEqual([
      ['Chương 1', 1, true],
      ['Chương 2', 2, false],
    ]);
    expect(store.get<WeekTask>('weekTasks', wt.id)?.steps).toEqual(['Chương 1', 'Chương 2']);
    const before = JSON.stringify([
      store.all('steps'),
      store.all('weekTasks'),
      store.all('dayTasks'),
    ]);
    expect(await normalizeSteps(ctx)).toBe(0);
    expect(
      JSON.stringify([store.all('steps'), store.all('weekTasks'), store.all('dayTasks')]),
    ).toBe(before);
  });

  it('FR-STEP-15 hai việc tuần cùng nhiệm vụ cùng tên bước → 1 bước', async () => {
    const { ctx, t } = await base();
    await week(ctx, t.id, 3, ['Chương 2']);
    await week(ctx, t.id, 4, ['[ ] Chương 2']);
    await normalizeSteps(ctx);
    expect(stepsOf(ctx, t.id).map((s) => s.name)).toEqual(['Chương 2']);
  });

  it('FR-STEP-16 gộp hai bước trùng, giữ done, tham chiếu không đổi', async () => {
    const { ctx, store, t } = await base();
    const wt = await week(ctx, t.id, 1, ['Chương 1']);
    const d = (
      await saveDayTask(ctx, {
        weekTaskId: wt.id,
        date: '2026-01-05',
        start: '09:00',
        end: '10:00',
      })
    ).task;
    await store.put<DayTask>('dayTasks', { ...d, steps: ['Chương 1'] });
    await store.put<Step>('steps', {
      id: 'a',
      tacticId: t.id,
      name: 'Chương 1',
      order: 1,
      done: false,
    } as Step);
    await store.put<Step>('steps', {
      id: 'b',
      tacticId: t.id,
      name: 'Chương 1',
      order: 2,
      done: true,
      doneOn: '2026-01-06',
    } as Step);
    expect(await normalizeSteps(ctx)).toBeGreaterThan(0);
    const left = stepsOf(ctx, t.id);
    expect(left).toHaveLength(1);
    expect(left[0]).toMatchObject({ id: 'a', done: true, doneOn: '2026-01-06' });
    expect(store.get<WeekTask>('weekTasks', wt.id)?.steps).toEqual(['Chương 1']);
    expect(store.get<DayTask>('dayTasks', d.id)?.steps).toEqual(['Chương 1']);
    expect(await normalizeSteps(ctx)).toBe(0);
  });

  it('FR-STEP-17 việc ngày có bước lạ → tạo bước và thêm vào việc tuần cha', async () => {
    const { ctx, store, t } = await base();
    const wt = await week(ctx, t.id, 1, ['Chương 1']);
    const d = (
      await saveDayTask(ctx, {
        weekTaskId: wt.id,
        date: '2026-01-05',
        start: '09:00',
        end: '10:00',
      })
    ).task;
    await store.put<DayTask>('dayTasks', { ...d, steps: ['Chương 9'] });
    await normalizeSteps(ctx);
    expect(stepsOf(ctx, t.id).map((s) => s.name)).toEqual(['Chương 1', 'Chương 9']);
    expect(store.get<WeekTask>('weekTasks', wt.id)?.steps).toEqual(['Chương 1', 'Chương 9']);
    expect(await normalizeSteps(ctx)).toBe(0);
  });

  it('FR-STEP-16b bước của nhiệm vụ mất tích không bị gộp hay xóa', async () => {
    const { ctx, store } = await base();
    for (const id of ['x1', 'x2'])
      await store.put<Step>('steps', {
        id,
        tacticId: 'ghost',
        name: 'Chương 1',
        order: 1,
        done: false,
      } as Step);
    expect(await normalizeSteps(ctx)).toBe(0);
    expect(store.all<Step>('steps')).toHaveLength(2);
  });
});
