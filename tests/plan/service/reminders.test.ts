import type { DayTask } from '../../../src/plan/model/types';
import { cycleEnd, workEnd } from '../../../src/plan/service/cycle';
import { saveDayTask } from '../../../src/plan/service/day';
import {
  LEAD_CHOICES,
  planReminders,
  reminderId,
  REMINDER_MAX,
} from '../../../src/plan/service/reminders';
import { loadSampleData } from '../../../src/plan/service/sample';
import { saveTactic } from '../../../src/plan/service/tactic';
import { saveSettings } from '../../../src/plan/store';
import { addTactic, addWeekTask, setup } from './helpers5';

const NOW = new Date(2026, 0, 5, 10, 0); // Thứ Hai 2026-01-05 10:00
const OFF = { on: false };
const quiet = {
  reminders: { planTomorrow: OFF, dayReview: OFF, weekReview: OFF, cycleReview: OFF },
};

async function withTask(start: string, date = '2026-01-05') {
  const env = await setup(() => NOW);
  await saveSettings(env.store, quiet);
  const tactic = await addTactic(env.ctx, 'work');
  const wt = await addWeekTask(env.ctx, tactic.id, { name: 'Viết' });
  const { task } = await saveDayTask(env.ctx, {
    weekTaskId: wt.id,
    date,
    start,
    end: '23:30',
  });
  return { ...env, tactic, wt, task };
}

describe('reminders', () => {
  it('FR-NOTI-06 việc ngày đặt Tắt rồi trả về Theo mặc định thì không lưu notify và được nhắc lại', async () => {
    const { ctx, task, wt, store } = await withTask('14:00');
    await saveDayTask(ctx, {
      id: task.id,
      weekTaskId: wt.id,
      date: task.date,
      start: '14:00',
      end: '23:30',
      notify: 'off',
    });
    expect(planReminders(ctx, NOW)).toEqual([]);
    await saveDayTask(ctx, {
      id: task.id,
      weekTaskId: wt.id,
      date: task.date,
      start: '14:00',
      end: '23:30',
      notify: '',
    });
    expect(store.get<DayTask>('dayTasks', task.id)?.notify).toBeUndefined();
    expect(planReminders(ctx, NOW)).toHaveLength(1);
  });

  it('FR-NOTI-01 nhắc trước giờ bắt đầu việc chưa xong', async () => {
    const { ctx, task } = await withTask('14:00');
    const list = planReminders(ctx, NOW);
    expect(list).toHaveLength(1);
    expect(list[0].key).toBe(`day:${task.id}`);
    expect(list[0].at).toEqual(new Date(2026, 0, 5, 13, 50));
    expect(list[0].title).toBe('Viết');
    expect(list[0].body).toBe('14:00–23:30 · C1');
    expect(list[0].route).toBe('/plan/today');
  });

  it('FR-NOTI-01 nhắc trước giờ qua nửa đêm, bỏ mốc đã qua', async () => {
    const { ctx } = await withTask('00:05', '2026-01-06');
    const [r] = planReminders(ctx, NOW);
    expect(r.at).toEqual(new Date(2026, 0, 5, 23, 55));
    expect(r.route).toBe('/plan/day/2026-01-06/plan');
    const past = await withTask('10:05'); // 09:55 đã qua so với 10:00
    expect(planReminders(past.ctx, NOW)).toEqual([]);
  });

  it('FR-NOTI-01 việc đã đạt 100% hoặc đã xóa thì không nhắc', async () => {
    const { ctx, task, store } = await withTask('14:00');
    await store.put<DayTask>('dayTasks', { ...task, percent: 100 });
    expect(planReminders(ctx, NOW)).toEqual([]);
    await store.put<DayTask>('dayTasks', { ...task, percent: 50 });
    expect(planReminders(ctx, NOW)).toHaveLength(1);
    await store.trash('dayTasks', task.id);
    expect(planReminders(ctx, NOW)).toEqual([]);
  });

  it('FR-NOTI-02 thời gian báo trước theo cài đặt', async () => {
    const { ctx, store } = await withTask('14:00');
    expect(LEAD_CHOICES).toEqual([0, 5, 10, 15, 30, 60, 120]);
    await saveSettings(store, { reminders: { leadMinutes: 60 } });
    expect(planReminders(ctx, NOW)[0].at).toEqual(new Date(2026, 0, 5, 13, 0));
    await saveSettings(store, { reminders: { leadMinutes: 0 } });
    expect(planReminders(ctx, NOW)[0].at).toEqual(new Date(2026, 0, 5, 14, 0));
  });

  it('FR-NOTI-06 cấp dưới ghi đè cấp trên', async () => {
    const { ctx, store, task, tactic } = await withTask('14:00');
    const n = () => planReminders(ctx, NOW).length;
    expect(n()).toBe(1); // nhóm bật
    await saveSettings(store, { reminders: { groups: { work: false } } });
    expect(n()).toBe(0);
    await saveTactic(ctx, { ...tactic, notify: 'on' });
    expect(n()).toBe(1); // nhiệm vụ bật thắng nhóm tắt
    await store.put<DayTask>('dayTasks', { ...task, notify: 'off' });
    expect(n()).toBe(0); // việc ngày tắt thắng nhiệm vụ bật
    await store.put<DayTask>('dayTasks', { ...task, notify: 'on' });
    await saveTactic(ctx, { ...tactic, notify: 'off' });
    expect(n()).toBe(1); // việc ngày bật thắng nhiệm vụ tắt
    await store.put<DayTask>('dayTasks', { ...task, notify: '' });
    expect(n()).toBe(0); // rỗng = theo nhiệm vụ (tắt)
  });

  it('FR-NOTI-04 nhắc theo nhịp bật tắt riêng, đúng giờ, tổng kết tuần đúng thứ', async () => {
    const { ctx, store } = await setup(() => NOW);
    const keys = () => planReminders(ctx, NOW).map((r) => r.key);
    const all = keys();
    expect(all).toContain('plan:2026-01-05');
    expect(all).toContain('review:2026-01-05');
    expect(all).toContain('week:c1:1'); // Chủ nhật 2026-01-11
    const p = planReminders(ctx, NOW).find((r) => r.key === 'plan:2026-01-05');
    expect(p?.at).toEqual(new Date(2026, 0, 5, 21, 0));
    expect(p?.route).toBe('/plan/day/2026-01-06/plan');
    const w = planReminders(ctx, NOW).find((r) => r.key === 'week:c1:1');
    expect(w?.at).toEqual(new Date(2026, 0, 11, 20, 0));
    expect(w?.route).toBe('/plan/week/c1/1/review');
    expect(planReminders(ctx, NOW).find((r) => r.key === 'review:2026-01-05')?.at).toEqual(
      new Date(2026, 0, 5, 21, 30),
    );
    await saveSettings(store, { reminders: { weekReview: { day: 3 } } });
    expect(keys()).toContain('week:c1:1'); // Thứ Tư 2026-01-07
    expect(planReminders(ctx, NOW).find((r) => r.key === 'week:c1:1')?.at).toEqual(
      new Date(2026, 0, 7, 20, 0),
    );
    await saveSettings(store, { reminders: { planTomorrow: OFF } });
    expect(keys().some((k) => k.startsWith('plan:'))).toBe(false);
    expect(keys().some((k) => k.startsWith('review:'))).toBe(true);
    await saveSettings(store, { reminders: { dayReview: OFF, weekReview: OFF } });
    expect(keys()).toEqual([]);
  });

  it('FR-NOTI-04 tuần 13 không nhắc tổng kết tuần, nhắc tổng kết chu kỳ ngày đầu tuần 13', async () => {
    const env = await setup(() => new Date(2026, 2, 25, 10, 0));
    const { ctx, store } = env;
    const now = env.ctx.now();
    expect(workEnd({ start: '2026-01-05' })).toBe('2026-03-29');
    expect(cycleEnd({ start: '2026-01-05' })).toBe('2026-04-05');
    const cyc = () => planReminders(ctx, now).filter((r) => r.key === 'cycle:c1');
    expect(cyc()).toHaveLength(1);
    expect(cyc()[0].at).toEqual(new Date(2026, 2, 30, 20, 0));
    expect(cyc()[0].route).toBe('/plan/cycle/c1/review');
    await store.put<never>('cycleReviews', { id: 'c1', cycleId: 'c1', doneAt: 'x' } as never);
    expect(cyc()).toEqual([]);
    await store.put<never>('cycleReviews', { id: 'c1', cycleId: 'c1' } as never);
    expect(cyc()).toHaveLength(1);
    await store.put<never>('cycles', {
      id: 'c1',
      name: 'C1',
      start: '2026-01-05',
      closedAt: '2026-03-26T00:00:00.000Z',
    } as never);
    expect(cyc()).toEqual([]);
    // chưa đến cửa sổ: ngày đầu tuần 13 chưa nằm trong 14 ngày
    expect(planReminders(ctx, NOW).some((r) => r.key === 'cycle:c1')).toBe(false);
  });

  it('FR-NOTI-04 chu kỳ A ở tuần 13 chồng chu kỳ B ở tuần 1: tổng kết tuần chỉ cho B', async () => {
    const env = await setup(() => new Date(2026, 2, 25, 10, 0));
    const { ctx, store } = env;
    await store.put<never>('cycles', { id: 'c2', name: 'C2', start: '2026-03-30' } as never);
    const keys = planReminders(ctx, env.ctx.now()).map((r) => r.key);
    // CN 2026-03-29 là tuần 12 của c1; CN 2026-04-05 là tuần 13 của c1 và tuần 1 của c2.
    expect(keys).toContain('week:c1:12');
    expect(keys).toContain('week:c2:1');
    expect(keys.some((k) => k.startsWith('week:c1:13'))).toBe(false);
    expect(keys).toContain('cycle:c1');
    expect(keys).not.toContain('cycle:c2');
  });

  it('4c-giới hạn cửa sổ 14 ngày và tối đa 150, giữ các mốc sớm nhất', async () => {
    const { ctx, store } = await setup(() => NOW);
    await saveSettings(store, quiet);
    const tactic = await addTactic(ctx, 'work');
    const wt = await addWeekTask(ctx, tactic.id);
    const put = (id: string, date: string, start: string) =>
      store.put<DayTask>('dayTasks', {
        id,
        weekTaskId: wt.id,
        date,
        start,
        end: '23:00',
        name: '',
        desc: '',
        priority: 'medium',
        feedback: '',
      } as DayTask);
    await put('in', '2026-01-18', '12:00'); // ngày thứ 14
    await put('out', '2026-01-19', '12:00'); // ngày thứ 15
    expect(planReminders(ctx, NOW).map((r) => r.key)).toEqual(['day:in']);
    for (let i = 0; i < 160; i++) {
      await put(
        `m${i}`,
        '2026-01-06',
        `${String(8 + Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}`,
      );
    }
    const list = planReminders(ctx, NOW);
    expect(list).toHaveLength(REMINDER_MAX);
    expect(list.some((r) => r.key === 'day:in')).toBe(false); // mốc muộn bị bỏ
    expect(list[0].key).toBe('day:m0');
    expect(list.map((r) => r.at.getTime())).toEqual(
      [...list.map((r) => r.at.getTime())].sort((a, b) => a - b),
    );
  });

  it('4c-hai khóa trùng mã 31 bit thì giữ khóa đầu, bỏ khóa sau, mã không lặp', async () => {
    // day:c208110 và day:c954632 cùng băm ra 1609853805.
    expect(reminderId('day:c208110')).toBe(reminderId('day:c954632'));
    const { ctx, wt, task } = await withTask('14:00');
    await ctx.store.put<DayTask>('dayTasks', { ...task, id: 'c208110', start: '14:00' });
    await ctx.store.put<DayTask>('dayTasks', { ...task, id: 'c954632', start: '15:00' });
    await ctx.store.trash('dayTasks', task.id);
    void wt;
    const list = planReminders(ctx, NOW);
    const ids = list.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(list.map((r) => r.key)).toEqual(['day:c208110']);
  });

  it('4c-mã nhắc ổn định, dương, khác 0', () => {
    expect(reminderId('day:abc')).toBe(reminderId('day:abc'));
    expect(reminderId('day:abc')).not.toBe(reminderId('day:abd'));
    for (const k of ['', 'a', 'plan:2026-01-05', 'cycle:c1', 'x'.repeat(100)]) {
      const id = reminderId(k);
      expect(id).toBeGreaterThan(0);
      expect(id).toBeLessThan(2 ** 31);
      expect(Number.isInteger(id)).toBe(true);
    }
  });

  it('4c-mẫu có dữ liệu mẫu thì không hẹn nhắc nào', async () => {
    const { ctx } = await setup(() => NOW);
    expect(planReminders(ctx, NOW).length).toBeGreaterThan(0);
    await loadSampleData(ctx);
    expect(planReminders(ctx, NOW)).toEqual([]);
  });
});
