import { describe, expect, it } from 'vitest';
import type { DayTask, Step, WeekTask } from '../../../src/plan/model/types';
import { rateDayTask, saveDayTask } from '../../../src/plan/service/day';
import {
  deleteStep,
  findStep,
  moveStep,
  saveStep,
  setStepDone,
  stepChoices,
  stepsOf,
  stepWeeks,
} from '../../../src/plan/service/step';
import { saveWeekTasks } from '../../../src/plan/service/week';
import { addTactic, code, setup } from './helpers5';

async function base() {
  const { ctx, store } = await setup();
  const t = await addTactic(ctx, 'work');
  return { ctx, store, t };
}

async function weekTask(
  ctx: Awaited<ReturnType<typeof setup>>['ctx'],
  tacticId: string,
  week: number,
  steps: string[],
): Promise<WeekTask> {
  const [wt] = await saveWeekTasks(ctx, [{ tacticId, week, steps }]);
  return wt;
}

const day = (ctx: Awaited<ReturnType<typeof setup>>['ctx'], wt: WeekTask, steps?: string[]) =>
  saveDayTask(ctx, {
    weekTaskId: wt.id,
    date: '2026-01-05',
    start: '09:00',
    end: '10:00',
    steps,
  }).then((r) => r.task);

describe('step service', () => {
  it('FR-STEP-01 tạo bước: order 1..n, trim, chặn trùng', async () => {
    const { ctx, t } = await base();
    const a = await saveStep(ctx, { tacticId: t.id, name: '  Chương 1 ' });
    await saveStep(ctx, { tacticId: t.id, name: 'Chương 2' });
    await saveStep(ctx, { tacticId: t.id, name: 'Chương 3' });
    expect(a.name).toBe('Chương 1');
    expect(a.done).toBe(false);
    expect(stepsOf(ctx, t.id).map((s) => [s.name, s.order])).toEqual([
      ['Chương 1', 1],
      ['Chương 2', 2],
      ['Chương 3', 3],
    ]);
    expect((await code(saveStep(ctx, { tacticId: t.id, name: '  Chương 1  ' }))).code).toBe(
      'plan.step.duplicate',
    );
    expect((await saveStep(ctx, { tacticId: t.id, name: 'chương 1' })).name).toBe('chương 1');
    expect((await code(saveStep(ctx, { tacticId: t.id, name: '   ' }))).code).toBe(
      'plan.step.name_required',
    );
    expect(findStep(ctx, t.id, ' Chương 2 ')?.name).toBe('Chương 2');
  });

  it('FR-STEP-02 đổi tên sửa việc tuần và việc ngày; trùng thì không đổi gì', async () => {
    const { ctx, t } = await base();
    await saveStep(ctx, { tacticId: t.id, name: 'Chương 2' });
    const s3 = await saveStep(ctx, { tacticId: t.id, name: 'Chương 3' });
    const wt = await weekTask(ctx, t.id, 1, ['Chương 3', 'Chương 2']);
    const dt = await day(ctx, wt, ['Chương 3']);
    await saveStep(ctx, { id: s3.id, tacticId: t.id, name: 'Ch. 3' });
    expect(ctx.store.get<WeekTask>('weekTasks', wt.id)?.steps).toEqual(['Ch. 3', 'Chương 2']);
    expect(ctx.store.get<DayTask>('dayTasks', dt.id)?.steps).toEqual(['Ch. 3']);
    const before = ctx.store.get<WeekTask>('weekTasks', wt.id);
    expect((await code(saveStep(ctx, { id: s3.id, tacticId: t.id, name: ' Chương 2' }))).code).toBe(
      'plan.step.duplicate',
    );
    expect(ctx.store.get<WeekTask>('weekTasks', wt.id)).toEqual(before);
    expect(ctx.store.get<Step>('steps', s3.id)?.name).toBe('Ch. 3');
  });

  it('FR-STEP-03 xóa bước gỡ tên khỏi việc tuần/ngày, bước vào thùng rác', async () => {
    const { ctx, t } = await base();
    const a = await saveStep(ctx, { tacticId: t.id, name: 'A' });
    await saveStep(ctx, { tacticId: t.id, name: 'B' });
    const wt = await weekTask(ctx, t.id, 1, ['A', 'B']);
    const dt = await day(ctx, wt, ['A', 'B']);
    await deleteStep(ctx, a.id);
    expect(ctx.store.get<WeekTask>('weekTasks', wt.id)?.steps).toEqual(['B']);
    expect(ctx.store.get<DayTask>('dayTasks', dt.id)?.steps).toEqual(['B']);
    expect(ctx.store.get('steps', a.id)).toBeUndefined();
    expect(ctx.store.get('steps', a.id, { includeTrashed: true })).toBeDefined();
    expect(stepsOf(ctx, t.id).map((s) => s.name)).toEqual(['B']);
  });

  it('FR-STEP-04 moveStep lên/xuống, biên không đổi', async () => {
    const { ctx, t } = await base();
    const a = await saveStep(ctx, { tacticId: t.id, name: 'A' });
    const b = await saveStep(ctx, { tacticId: t.id, name: 'B' });
    const c = await saveStep(ctx, { tacticId: t.id, name: 'C' });
    const names = () => stepsOf(ctx, t.id).map((s) => s.name);
    await moveStep(ctx, c.id, -1);
    expect(names()).toEqual(['A', 'C', 'B']);
    await moveStep(ctx, a.id, 1);
    expect(names()).toEqual(['C', 'A', 'B']);
    await moveStep(ctx, c.id, -1);
    await moveStep(ctx, b.id, 1);
    expect(names()).toEqual(['C', 'A', 'B']);
  });

  it('FR-STEP-05 tích đủ bước thì việc ngày tự 100, bỏ tích thì về trống', async () => {
    const { ctx, t } = await base();
    const a = await saveStep(ctx, { tacticId: t.id, name: 'A' });
    const b = await saveStep(ctx, { tacticId: t.id, name: 'B' });
    const wt = await weekTask(ctx, t.id, 1, ['A', 'B']);
    const dt = await day(ctx, wt, ['A', 'B']);
    const get = () => ctx.store.get<DayTask>('dayTasks', dt.id)!;
    await setStepDone(ctx, a.id, true);
    expect(get().percent ?? null).toBeNull();
    expect(ctx.store.get<Step>('steps', a.id)?.doneOn).toBe('2026-01-05');
    await setStepDone(ctx, b.id, true);
    expect(get().percent).toBe(100);
    expect(get().autoPercent).toBe(true);
    await setStepDone(ctx, b.id, false);
    expect(get().percent).toBeNull();
    expect(get().autoPercent).toBeUndefined();
    expect(ctx.store.get<Step>('steps', b.id)?.doneOn).toBeUndefined();
  });

  it('FR-STEP-06 đánh giá tay được giữ nguyên khi tích/bỏ tích', async () => {
    const { ctx, t } = await base();
    const a = await saveStep(ctx, { tacticId: t.id, name: 'A' });
    const wt = await weekTask(ctx, t.id, 1, ['A']);
    const dt = await day(ctx, wt, ['A']);
    await rateDayTask(ctx, dt.id, 50);
    await setStepDone(ctx, a.id, true);
    expect(ctx.store.get<DayTask>('dayTasks', dt.id)?.percent).toBe(50);
    await setStepDone(ctx, a.id, false);
    expect(ctx.store.get<DayTask>('dayTasks', dt.id)?.percent).toBe(50);
  });

  it('FR-STEP-07 bỏ bước khỏi việc tuần gỡ khỏi việc ngày; tên ngoài việc tuần bị chặn', async () => {
    const { ctx, t } = await base();
    const wt = await weekTask(ctx, t.id, 1, ['A', 'B']);
    const dt = await day(ctx, wt, ['A', 'B']);
    await saveWeekTasks(ctx, [{ id: wt.id, tacticId: t.id, week: 1, steps: [' B '] }]);
    expect(ctx.store.get<WeekTask>('weekTasks', wt.id)?.steps).toEqual(['B']);
    expect(ctx.store.get<DayTask>('dayTasks', dt.id)?.steps).toEqual(['B']);
    const err = await code(day(ctx, wt, ['Z']));
    expect(err.code).toBe('plan.day.step_not_in_week');
  });

  it('FR-STEP-08 stepChoices: thứ tự, loại bước xong trừ khi keep; stepWeeks', async () => {
    const { ctx, t } = await base();
    const fresh = await saveStep(ctx, { tacticId: t.id, name: 'Chưa xếp' });
    const left = await saveStep(ctx, { tacticId: t.id, name: 'Còn dở' });
    const later = await saveStep(ctx, { tacticId: t.id, name: 'Xếp sau' });
    const done = await saveStep(ctx, { tacticId: t.id, name: 'Đã xong' });
    await weekTask(ctx, t.id, 3, ['Còn dở']);
    await weekTask(ctx, t.id, 4, ['Còn dở']);
    await weekTask(ctx, t.id, 5, ['Xếp sau']);
    await setStepDone(ctx, done.id, true);
    const names = (keep?: string[]) =>
      stepChoices(ctx, t.id, { week: 4, keep }).map((c) => c.step.name);
    expect(names()).toEqual(['Chưa xếp', 'Còn dở', 'Xếp sau']);
    expect(names(['Đã xong'])).toEqual(['Chưa xếp', 'Còn dở', 'Xếp sau', 'Đã xong']);
    const choices = stepChoices(ctx, t.id, { week: 4 });
    expect(choices.map((c) => c.leftover)).toEqual([false, true, false]);
    expect(stepWeeks(ctx, left)).toEqual([3, 4]);
    expect(stepWeeks(ctx, fresh)).toEqual([]);
    expect(stepWeeks(ctx, later)).toEqual([5]);
  });

  it('FR-STEP auto 100% được tính lại khi danh sách bước của việc ngày đổi', async () => {
    const { ctx, t } = await base();
    const a = await saveStep(ctx, { tacticId: t.id, name: 'A' });
    await saveStep(ctx, { tacticId: t.id, name: 'B' });
    await setStepDone(ctx, a.id, true);
    const wt = await weekTask(ctx, t.id, 1, ['A', 'B']);
    const dt = await day(ctx, wt, ['A']);
    expect(ctx.store.get<DayTask>('dayTasks', dt.id)).toMatchObject({
      percent: 100,
      autoPercent: true,
    });
    await saveDayTask(ctx, {
      id: dt.id,
      weekTaskId: wt.id,
      date: dt.date,
      start: dt.start,
      end: dt.end,
      steps: ['A', 'B'],
    });
    const after = ctx.store.get<DayTask>('dayTasks', dt.id)!;
    expect(after.percent).toBeNull();
    expect('autoPercent' in after).toBe(false);
  });

  it('FR-STEP đánh giá tay không bị đổi khi sửa danh sách bước', async () => {
    const { ctx, t } = await base();
    const a = await saveStep(ctx, { tacticId: t.id, name: 'A' });
    await saveStep(ctx, { tacticId: t.id, name: 'B' });
    await setStepDone(ctx, a.id, true);
    const wt = await weekTask(ctx, t.id, 1, ['A', 'B']);
    const dt = await day(ctx, wt, ['A']);
    await rateDayTask(ctx, dt.id, 50);
    await saveDayTask(ctx, {
      id: dt.id,
      weekTaskId: wt.id,
      date: dt.date,
      start: dt.start,
      end: dt.end,
      steps: ['A', 'B'],
    });
    expect(ctx.store.get<DayTask>('dayTasks', dt.id)?.percent).toBe(50);
  });

  it('FR-STEP bỏ bước chưa xong khỏi việc tuần thì việc ngày xong hết được 100% tự động', async () => {
    const { ctx, t } = await base();
    const a = await saveStep(ctx, { tacticId: t.id, name: 'A' });
    await saveStep(ctx, { tacticId: t.id, name: 'B' });
    await setStepDone(ctx, a.id, true);
    const wt = await weekTask(ctx, t.id, 1, ['A', 'B']);
    const dt = await day(ctx, wt, ['A', 'B']);
    expect(ctx.store.get<DayTask>('dayTasks', dt.id)?.percent).toBeNull();
    await saveWeekTasks(ctx, [{ id: wt.id, tacticId: t.id, week: 1, steps: ['A'] }]);
    expect(ctx.store.get<DayTask>('dayTasks', dt.id)).toMatchObject({
      steps: ['A'],
      percent: 100,
      autoPercent: true,
    });
  });
});
