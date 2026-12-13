import type { DayTask, Percent } from '../../../src/plan/model/types';
import {
  dayAgenda,
  moveDayTask,
  overlaps,
  rateDayTask,
  saveDayTask,
  suggestDay,
} from '../../../src/plan/service/day';
import { saveGoal } from '../../../src/plan/service/goal';
import { saveSettings } from '../../../src/plan/store';
import { saveTactic } from '../../../src/plan/service/tactic';
import { addTactic, addWeekTask, code, setup } from './helpers5';

// 2026-01-05 là Thứ Hai (tuần 1); 2026-01-10 là Thứ Bảy.
const MON = '2026-01-05';
const SAT = '2026-01-10';

describe('day', () => {
  it('FR-DAY-01 giờ kết thúc sau giờ bắt đầu; việc Công việc ngày nghỉ có cảnh báo', async () => {
    const { ctx } = await setup();
    const w = await addWeekTask(ctx, (await addTactic(ctx, 'work')).id);
    const s = await addWeekTask(ctx, (await addTactic(ctx, 'self')).id);
    expect(
      (await code(saveDayTask(ctx, { weekTaskId: w.id, date: MON, start: '10:00', end: '10:00' })))
        .code,
    ).toBe('plan.day.end_before_start');
    expect(
      (await code(saveDayTask(ctx, { weekTaskId: '', date: MON, start: '09:00', end: '10:00' })))
        .code,
    ).toBe('plan.day.week_task_required');
    const ok = await saveDayTask(ctx, {
      weekTaskId: w.id,
      date: MON,
      start: '09:00',
      end: '10:00',
    });
    expect(ok.warnings).toEqual([]);
    expect(ok.task.percent ?? null).toBeNull();
    const sat = await saveDayTask(ctx, {
      weekTaskId: w.id,
      date: SAT,
      start: '09:00',
      end: '10:00',
    });
    expect(sat.warnings).toEqual(['plan.day.non_working_day']);
    const mine = await saveDayTask(ctx, {
      weekTaskId: s.id,
      date: SAT,
      start: '09:00',
      end: '10:00',
    });
    expect(mine.warnings).toEqual(['plan.day.overlap']); // trùng việc trên, nhưng không cảnh báo ngày nghỉ
    const out = await saveDayTask(ctx, {
      weekTaskId: w.id,
      date: '2026-01-14',
      start: '09:00',
      end: '10:00',
    });
    expect(out.warnings).toContain('plan.day.outside_week');
    // cập nhật một phần giữ tên/đánh giá; null xóa đánh giá
    await rateDayTask(ctx, ok.task.id, 50, 'tạm');
    const p = await saveDayTask(ctx, {
      id: ok.task.id,
      weekTaskId: w.id,
      date: MON,
      start: '09:00',
      end: '10:30',
    });
    expect(p.task).toMatchObject({ percent: 50, feedback: 'tạm', end: '10:30' });
    const q = await saveDayTask(ctx, {
      id: ok.task.id,
      weekTaskId: w.id,
      date: MON,
      start: '09:00',
      end: '10:30',
      percent: null,
    });
    expect(q.task.percent).toBeNull();
  });

  it('FR-DAY-02 đề xuất vào chỗ trống, đúng giờ theo nhóm, không trùng', async () => {
    const { ctx } = await setup();
    const hi = await addWeekTask(ctx, (await addTactic(ctx, 'work')).id, {
      name: 'Cao',
      priority: 'high',
      days: [1],
    });
    const lo = await addWeekTask(ctx, (await addTactic(ctx, 'work')).id, {
      name: 'Thấp',
      priority: 'low',
      days: [1],
    });
    const fx = await addWeekTask(ctx, (await addTactic(ctx, 'work')).id, {
      name: 'Cố định',
      days: [1],
      start: '08:00',
      end: '09:00',
    });
    const me = await addWeekTask(ctx, (await addTactic(ctx, 'self')).id, { name: 'Tự', days: [1] });
    await addWeekTask(ctx, (await addTactic(ctx, 'work')).id, { name: 'Thứ Ba', days: [2] });
    // chiếm sẵn 08:30–09:30 -> việc cố định 08:00–09:00 trùng nên bị bỏ
    const busy = await addWeekTask(ctx, (await addTactic(ctx, 'work')).id, {
      name: 'Bận',
      days: [3],
    });
    await saveDayTask(ctx, { weekTaskId: busy.id, date: MON, start: '08:30', end: '09:30' });
    const got = suggestDay(ctx, MON);
    const by = (id: string) => got.find((g) => g.weekTaskId === id);
    expect(by(fx.id)).toBeUndefined();
    expect(by(hi.id)).toMatchObject({ start: '08:00', end: '08:30' });
    expect(by(lo.id)).toMatchObject({ start: '09:30', end: '10:00' });
    expect(by(me.id)).toMatchObject({ start: '19:00', end: '19:30' });
    expect(got).toHaveLength(3);
    // không có cặp nào trùng nhau hoặc trùng việc có sẵn
    const all = [...got, { start: '08:30', end: '09:30' }].sort((a, b) =>
      a.start.localeCompare(b.start),
    );
    for (let i = 1; i < all.length; i++) expect(all[i - 1].end <= all[i].start).toBe(true);
    // xác định: cùng đầu vào cùng kết quả
    expect(suggestDay(ctx, MON)).toEqual(got);
    // ngày nghỉ: việc Công việc không được xếp, việc Bản thân vẫn từ freeFrom
    const wk = await addWeekTask(ctx, (await addTactic(ctx, 'work')).id, { name: 'W', days: [6] });
    const sf = await addWeekTask(ctx, (await addTactic(ctx, 'self')).id, { name: 'S', days: [6] });
    const sat = suggestDay(ctx, SAT);
    expect(sat.find((g) => g.weekTaskId === wk.id)).toBeUndefined();
    expect(sat.find((g) => g.weekTaskId === sf.id)).toMatchObject({ start: '19:00' });
    // còn thiếu buổi trong tuần: gợi ý dù không đúng thứ
    const { goal } = await saveGoal(ctx, { cycleId: 'c1', group: 'work', name: 'Gs' });
    const ts = await saveTactic(ctx, {
      goalId: goal.id,
      name: 'Buổi',
      fromWeek: 1,
      toWeek: 12,
      sessions: 2,
    });
    const sw = await addWeekTask(ctx, ts.id, { name: 'Buổi' });
    expect(suggestDay(ctx, '2026-01-07').some((g) => g.weekTaskId === sw.id)).toBe(true);
    expect(suggestDay(ctx, '2026-01-14').some((g) => g.weekTaskId === sw.id)).toBe(false);
  });

  it('FR-DAY-03 dời giữ cha', async () => {
    const { ctx } = await setup();
    const w = await addWeekTask(ctx, (await addTactic(ctx, 'work')).id);
    const { task } = await saveDayTask(ctx, {
      weekTaskId: w.id,
      date: MON,
      start: '09:00',
      end: '10:00',
    });
    await rateDayTask(ctx, task.id, 50);
    const m = await moveDayTask(ctx, task.id, '2026-01-06');
    expect(m).toMatchObject({ id: task.id, weekTaskId: w.id, date: '2026-01-06', percent: null });
  });

  it('FR-DAY-03 việc đã 100% không dời được', async () => {
    const { ctx } = await setup();
    const w = await addWeekTask(ctx, (await addTactic(ctx, 'work')).id);
    const { task } = await saveDayTask(ctx, {
      weekTaskId: w.id,
      date: MON,
      start: '09:00',
      end: '10:00',
    });
    await rateDayTask(ctx, task.id, 100);
    expect((await code(moveDayTask(ctx, task.id, '2026-01-06'))).code).toBe('plan.day.move_done');
    expect(dayAgenda(ctx, MON)[0].task.percent).toBe(100);
  });

  it('FR-DAY-02 không khe nào kết thúc sau 23:59, hết chỗ thì bỏ qua', async () => {
    const { ctx, store } = await setup();
    const s = await addWeekTask(ctx, (await addTactic(ctx, 'self')).id, { name: 'S', days: [1] });
    await saveSettings(store, { freeFrom: '23:30' });
    expect(suggestDay(ctx, MON)).toEqual([]);
    await saveSettings(store, { freeFrom: '23:00' });
    expect(suggestDay(ctx, MON)).toMatchObject([{ start: '23:00', end: '23:30' }]);
    // ngày kín tới cuối ngày
    await saveSettings(store, { freeFrom: '19:00' });
    const busy = await addWeekTask(ctx, (await addTactic(ctx, 'work')).id, {
      name: 'B',
      days: [3],
    });
    await saveDayTask(ctx, { weekTaskId: busy.id, date: MON, start: '19:00', end: '23:59' });
    expect(() => suggestDay(ctx, MON)).not.toThrow();
    expect(suggestDay(ctx, MON).some((g) => g.weekTaskId === s.id)).toBe(false);
  });

  it('FR-DAY-04 trùng giờ cảnh báo cả hai', async () => {
    const { ctx } = await setup();
    const w = await addWeekTask(ctx, (await addTactic(ctx, 'work')).id);
    const a = await saveDayTask(ctx, { weekTaskId: w.id, date: MON, start: '09:00', end: '10:00' });
    const b = await saveDayTask(ctx, { weekTaskId: w.id, date: MON, start: '09:30', end: '10:30' });
    const c = await saveDayTask(ctx, { weekTaskId: w.id, date: MON, start: '10:30', end: '11:00' });
    expect(a.warnings).toEqual([]);
    expect(b.warnings).toEqual(['plan.day.overlap']);
    expect(c.warnings).toEqual([]);
    expect(overlaps(ctx, MON)).toEqual([[a.task.id, b.task.id].sort()]);
    expect(overlaps(ctx, '2026-01-06')).toEqual([]);
  });

  it('FR-DAY-05 lịch hôm nay gộp mọi chu kỳ, ghi chu kỳ, đánh dấu việc đang đến giờ', async () => {
    const { ctx, store } = await setup(() => new Date(2026, 0, 5, 9, 30));
    await store.put<never>('cycles', { id: 'c2', name: 'C2', start: '2026-01-01' } as never);
    const w1 = await addWeekTask(ctx, (await addTactic(ctx, 'work')).id);
    const { goal } = await saveGoal(ctx, { cycleId: 'c2', group: 'self', name: 'G2' });
    const t2 = await saveTactic(ctx, { goalId: goal.id, name: 'T2', fromWeek: 1, toWeek: 12 });
    const w2 = (
      await (
        await import('../../../src/plan/service/week')
      ).saveWeekTasks(ctx, [{ tacticId: t2.id, week: 1 }])
    )[0];
    await saveDayTask(ctx, { weekTaskId: w1.id, date: MON, start: '09:00', end: '10:00' });
    await saveDayTask(ctx, { weekTaskId: w2.id, date: MON, start: '08:00', end: '09:00' });
    await saveDayTask(ctx, { weekTaskId: w1.id, date: MON, start: '09:30', end: '09:45' });
    const ag = dayAgenda(ctx, MON);
    expect(ag.map((x) => x.task.start)).toEqual(['08:00', '09:00', '09:30']);
    expect(ag.map((x) => x.cycle?.id)).toEqual(['c2', 'c1', 'c1']);
    expect(ag.map((x) => x.group)).toEqual(['self', 'work', 'work']);
    expect(ag.map((x) => x.now)).toEqual([false, true, true]); // 09:30 thuộc [09:00,10:00) và [09:30,09:45)
    // chỉ đánh dấu "đang đến giờ" cho hôm nay
    expect(dayAgenda(ctx, '2026-01-06').every((x) => !x.now)).toBe(true);
    const edge = await setup(() => new Date(2026, 0, 5, 10, 0));
    const w = await addWeekTask(edge.ctx, (await addTactic(edge.ctx, 'work')).id);
    await saveDayTask(edge.ctx, { weekTaskId: w.id, date: MON, start: '09:00', end: '10:00' });
    expect(dayAgenda(edge.ctx, MON)[0].now).toBe(false); // end loại trừ
  });

  it('FR-REV-01 chỉ các mức 0/25/50/75/100', async () => {
    const { ctx, store } = await setup();
    const w = await addWeekTask(ctx, (await addTactic(ctx, 'work')).id);
    const { task } = await saveDayTask(ctx, {
      weekTaskId: w.id,
      date: MON,
      start: '09:00',
      end: '10:00',
    });
    for (const p of [0, 25, 50, 75, 100] as Percent[]) {
      expect((await rateDayTask(ctx, task.id, p)).percent).toBe(p);
    }
    for (const bad of [10, -25, 101, 12.5]) {
      expect((await code(rateDayTask(ctx, task.id, bad as Percent))).code).toBe('plan.day.percent');
    }
    expect(store.get<DayTask>('dayTasks', task.id)!.percent).toBe(100);
    await rateDayTask(ctx, task.id, 75, 'ok');
    expect((await rateDayTask(ctx, task.id, 50)).feedback).toBe('ok');
  });
});
