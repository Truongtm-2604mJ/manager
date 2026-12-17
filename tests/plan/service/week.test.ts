import { setTacticActive } from '../../../src/plan/service/tactic';
import { saveWeekTasks, suggestWeek, toggleStep } from '../../../src/plan/service/week';
import type { WeekTask } from '../../../src/plan/model/types';
import { addTactic, code, setup } from './helpers5';

describe('week', () => {
  it('FR-WEEK-01 đề xuất từ nhiệm vụ đang hoạt động trong khoảng tuần', async () => {
    const { ctx } = await setup();
    const a = await addTactic(ctx, 'work', { name: 'A', fromWeek: 2, toWeek: 4, days: [1, 3] });
    await addTactic(ctx, 'work', { name: 'B', fromWeek: 5, toWeek: 6 });
    const c = await addTactic(ctx, 'self', { name: 'C', fromWeek: 1, toWeek: 12, start: '19:00' });
    const got = suggestWeek(ctx, 'c1', 3);
    expect(got.map((d) => d.name).sort()).toEqual(['A', 'C']);
    const da = got.find((d) => d.tacticId === a.id)!;
    expect(da).toMatchObject({ week: 3, priority: 'medium', days: [1, 3], steps: [] });
    expect(got.find((d) => d.tacticId === c.id)!.start).toBe('19:00');
    expect(suggestWeek(ctx, 'other', 3)).toEqual([]);
    await saveWeekTasks(ctx, [da]);
    expect(suggestWeek(ctx, 'c1', 3).map((d) => d.name)).toEqual(['C']);
    expect(
      suggestWeek(ctx, 'c1', 4)
        .map((d) => d.name)
        .sort(),
    ).toEqual(['A', 'C']);
  });

  it('FR-TACT-02 nhiệm vụ tạm dừng không sinh đề xuất', async () => {
    const { ctx } = await setup();
    const t = await addTactic(ctx, 'work', { name: 'A' });
    await setTacticActive(ctx, t.id, false);
    expect(suggestWeek(ctx, 'c1', 1)).toEqual([]);
    await setTacticActive(ctx, t.id, true);
    expect(suggestWeek(ctx, 'c1', 1)).toHaveLength(1);
  });

  it('FR-WEEK-02 kết thúc phải sau bắt đầu khi có đủ hai giờ, lô sai thì không ghi', async () => {
    const { ctx } = await setup();
    const t = await addTactic(ctx, 'work');
    const bad = (start: string | null, end: string | null) =>
      code(
        saveWeekTasks(ctx, [
          { tacticId: t.id, week: 1, name: 'ok' },
          { tacticId: t.id, week: 2, name: 'x', start, end } as never,
        ]),
      );
    expect((await bad('09:00', '08:00')).code).toBe('plan.week.end_before_start');
    expect((await bad('09:00', '09:00')).code).toBe('plan.week.end_before_start');
    expect(ctx.store.all<WeekTask>('weekTasks')).toHaveLength(0);
    const ok = await saveWeekTasks(ctx, [
      { tacticId: t.id, week: 1, start: '08:00', end: '09:00' },
    ]);
    expect(ok[0]).toMatchObject({ start: '08:00', end: '09:00' });
  });

  it('FR-WEEK-02 chỉ có giờ bắt đầu vẫn lưu được; sửa bước trên việc đó không bị chặn', async () => {
    const { ctx } = await setup();
    const t = await addTactic(ctx, 'work', { start: '19:00' });
    const [d] = suggestWeek(ctx, 'c1', 1);
    expect(d).toMatchObject({ start: '19:00' });
    expect(d.end).toBeUndefined();
    const [w] = await saveWeekTasks(ctx, [d]);
    expect(w.start).toBe('19:00');
    expect(w.end).toBeUndefined();
    const [w2] = await saveWeekTasks(ctx, [{ id: w.id, tacticId: t.id, week: 1, steps: ['một'] }]);
    expect(w2).toMatchObject({ start: '19:00', steps: ['một'] });
    const [w3] = await saveWeekTasks(ctx, [{ tacticId: t.id, week: 2, start: null, end: '10:00' }]);
    expect(w3.end).toBe('10:00');
  });

  it('FR-WEEK-02 việc cũ có giờ sai vẫn sửa và đánh dấu bước được; đặt giờ mới sai thì bị chặn', async () => {
    const { ctx, store } = await setup();
    const t = await addTactic(ctx, 'work');
    await store.put<never>('weekTasks', {
      id: 'wbad',
      tacticId: t.id,
      week: 1,
      name: 'Cũ',
      desc: '',
      priority: 'medium',
      steps: ['một'],
      days: [1],
      start: '10:00',
      end: '09:00',
    } as never);
    const [w] = await saveWeekTasks(ctx, [
      { id: 'wbad', tacticId: t.id, week: 1, steps: ['một', 'hai'] },
    ]);
    expect(w.steps).toEqual(['một', 'hai']);
    expect((await toggleStep(ctx, 'wbad', 0)).steps[0]).toBe('[x] một');
    const bad = await code(
      saveWeekTasks(ctx, [{ id: 'wbad', tacticId: t.id, week: 1, start: '10:00', end: '10:00' }]),
    );
    expect(bad.code).toBe('plan.week.end_before_start');
  });

  it('FR-WEEK-02 thêm tay phải có cha', async () => {
    const { ctx, store } = await setup();
    const t = await addTactic(ctx, 'work');
    expect((await code(saveWeekTasks(ctx, [{ tacticId: '', week: 1, name: 'x' }]))).code).toBe(
      'plan.week.tactic_required',
    );
    expect((await code(saveWeekTasks(ctx, [{ tacticId: 'nope', week: 1, name: 'x' }]))).code).toBe(
      'plan.week.tactic_required',
    );
    // một bản nháp sai thì cả lô không được ghi
    await code(
      saveWeekTasks(ctx, [
        { tacticId: t.id, week: 1, name: 'ok' },
        { tacticId: 'nope', week: 1, name: 'x' },
      ]),
    );
    expect(store.all('weekTasks')).toHaveLength(0);
    const [a, b] = await saveWeekTasks(ctx, [
      { tacticId: t.id, week: 1, name: 'một', desc: 'd', days: [2] },
      { tacticId: t.id, week: 2 },
    ]);
    expect(b.name).toBe('T');
    // cập nhật một phần: bỏ qua giữ nguyên, null xóa giờ
    const [a2] = await saveWeekTasks(ctx, [
      { id: a.id, tacticId: t.id, week: 1, start: '09:00', end: '10:00' },
    ]);
    expect(a2).toMatchObject({ name: 'một', desc: 'd', days: [2], start: '09:00' });
    const [a3] = await saveWeekTasks(ctx, [
      { id: a.id, tacticId: t.id, week: 1, start: null, end: null },
    ]);
    expect(a3.start).toBeUndefined();
    expect(a3.end).toBeUndefined();
  });

  it('FR-WEEK-03 đánh dấu bước, trạng thái qua parseSteps', async () => {
    const { ctx, store } = await setup();
    const t = await addTactic(ctx, 'work');
    const [w] = await saveWeekTasks(ctx, [{ tacticId: t.id, week: 1, steps: ['một', '[x] hai'] }]);
    const a = await toggleStep(ctx, w.id, 0);
    expect(a.steps).toEqual(['[x] một', '[x] hai']);
    const b = await toggleStep(ctx, w.id, 1);
    expect(b.steps).toEqual(['[x] một', 'hai']);
    expect(store.get<WeekTask>('weekTasks', w.id)!.steps).toEqual(['[x] một', 'hai']);
    expect((await code(toggleStep(ctx, w.id, 2))).code).toBe('plan.week.step_index');
  });

  it('FR-WEEK-01 tuần 13 không có đề xuất, thêm tay được', async () => {
    const { ctx } = await setup();
    const t = await addTactic(ctx, 'work', { fromWeek: 1, toWeek: 12 });
    expect(suggestWeek(ctx, 'c1', 13)).toEqual([]);
    const [w] = await saveWeekTasks(ctx, [{ tacticId: t.id, week: 13, name: 'Dọn nốt' }]);
    expect(w.week).toBe(13);
    expect((await code(saveWeekTasks(ctx, [{ tacticId: t.id, week: 14 }]))).code).toBe(
      'plan.week.week',
    );
  });
});
