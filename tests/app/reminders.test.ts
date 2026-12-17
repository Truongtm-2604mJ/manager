import { startReminders } from '../../src/app/reminders';
import { createMemoryNotifier, type MemoryNotifier, type NotifyItem } from '../../src/core/notify';
import { route } from '../../src/core/ui/router';
import type { DayTask } from '../../src/plan/model/types';
import { saveDayTask } from '../../src/plan/service/day';
import { clearSampleData, loadSampleData } from '../../src/plan/service/sample';
import { saveSettings } from '../../src/plan/store';
import { addTactic, addWeekTask, setup } from '../plan/service/helpers5';

let now = new Date(2026, 0, 5, 10, 0);
const clock = () => now;
const OFF = { on: false };
const quiet = {
  reminders: { planTomorrow: OFF, dayReview: OFF, weekReview: OFF, cycleReview: OFF },
};

async function env() {
  const e = await setup(clock);
  await saveSettings(e.store, quiet);
  const tactic = await addTactic(e.ctx, 'work');
  const wt = await addWeekTask(e.ctx, tactic.id, { name: 'Viết' });
  const { task } = await saveDayTask(e.ctx, {
    weekTaskId: wt.id,
    date: '2026-01-05',
    start: '14:00',
    end: '15:00',
  });
  const notifier: MemoryNotifier = createMemoryNotifier();
  return { ...e, task, notifier };
}
const last = (n: MemoryNotifier) => n.calls.replaceAll[n.calls.replaceAll.length - 1]!;
const count = (n: MemoryNotifier) => n.calls.replaceAll.length;

beforeEach(() => {
  vi.useFakeTimers();
  now = new Date(2026, 0, 5, 10, 0);
  vi.setSystemTime(now);
  location.hash = '#/plan/today';
});
afterEach(() => {
  vi.useRealTimers();
});

test('FR-NOTI-05 sửa, dời, hoàn thành, xóa việc ngày thì hẹn lại trong vòng 2 giây', async () => {
  const { ctx, notifier, task } = await env();
  const h = startReminders({ ctx, notifier, now: clock });
  await vi.advanceTimersByTimeAsync(0);
  expect(count(notifier)).toBe(1);
  expect(last(notifier)).toHaveLength(1);
  expect(h.status.value).toMatchObject({ scheduled: 1, error: null });
  expect(h.status.value.next).toEqual(new Date(2026, 0, 5, 13, 50));

  await ctx.store.put<DayTask>('dayTasks', { ...task, start: '16:00' });
  await vi.advanceTimersByTimeAsync(1999);
  expect(count(notifier)).toBe(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(count(notifier)).toBe(2);
  expect(last(notifier)[0]!.at).toEqual(new Date(2026, 0, 5, 15, 50));

  // nhiều thay đổi sát nhau gộp thành một lần hẹn
  await ctx.store.put<DayTask>('dayTasks', { ...task, start: '16:00', percent: 100 });
  await ctx.store.put<DayTask>('dayTasks', { ...task, start: '16:00', percent: 100, end: '17:30' });
  await vi.advanceTimersByTimeAsync(2000);
  expect(count(notifier)).toBe(3);
  expect(last(notifier)).toEqual([]);

  await ctx.store.put<DayTask>('dayTasks', { ...task, start: '16:00', percent: 0 });
  await vi.advanceTimersByTimeAsync(2000);
  expect(last(notifier)).toHaveLength(1);
  await ctx.store.trash('dayTasks', task.id);
  await vi.advanceTimersByTimeAsync(2000);
  expect(last(notifier)).toEqual([]);

  await saveSettings(ctx.store, { reminders: { planTomorrow: { on: true } } });
  await vi.advanceTimersByTimeAsync(2000);
  expect(last(notifier).length).toBeGreaterThan(0);
  h.stop();
});

test('FR-NOTI-05 qua nửa đêm thì hẹn lại', async () => {
  const { ctx, notifier } = await env();
  const h = startReminders({ ctx, notifier, now: clock });
  await vi.advanceTimersByTimeAsync(0);
  expect(count(notifier)).toBe(1);
  // 10:00 → 00:00 hôm sau còn 14 giờ
  now = new Date(2026, 0, 6, 0, 0, 0);
  await vi.advanceTimersByTimeAsync(14 * 3600_000 + 1000);
  expect(count(notifier)).toBe(2);
  // hẹn lại cho đêm kế tiếp
  now = new Date(2026, 0, 7, 0, 0, 0);
  await vi.advanceTimersByTimeAsync(24 * 3600_000 + 1000);
  expect(count(notifier)).toBe(3);
  h.stop();
});

test('FR-NOTI-05 trở lại ứng dụng thì hẹn lại', async () => {
  const { ctx, notifier } = await env();
  const h = startReminders({ ctx, notifier, now: clock });
  await vi.advanceTimersByTimeAsync(0);
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.advanceTimersByTimeAsync(0);
  expect(count(notifier)).toBe(2);
  h.stop();
});

test('4c-mẫu có dữ liệu mẫu thì không hẹn nhắc nào', async () => {
  const { ctx, notifier } = await env();
  const h = startReminders({ ctx, notifier, now: clock });
  await vi.advanceTimersByTimeAsync(0);
  expect(last(notifier)).toHaveLength(1);
  await loadSampleData(ctx);
  await vi.advanceTimersByTimeAsync(2000);
  expect(last(notifier)).toEqual([]);
  expect(h.status.value.scheduled).toBe(0);
  await clearSampleData(ctx);
  await vi.advanceTimersByTimeAsync(2000);
  expect(last(notifier)).toHaveLength(1);
  h.stop();
});

test('FR-NOTI-08 bấm thông báo mở đúng màn hình', async () => {
  const { ctx, notifier } = await env();
  const h = startReminders({ ctx, notifier, now: clock });
  await vi.advanceTimersByTimeAsync(0);
  notifier.open('/plan/day/2026-01-06/plan');
  expect(route.value).toBe('/plan/day/2026-01-06/plan');
  h.stop();
  notifier.open('/plan/week');
  expect(route.value).toBe('/plan/day/2026-01-06/plan');
});

test('4c-lỗi sau một lần hẹn tốt thì số đã hẹn về 0', async () => {
  const { ctx, notifier } = await env();
  const h = startReminders({ ctx, notifier, now: clock });
  await vi.advanceTimersByTimeAsync(0);
  expect(h.status.value.scheduled).toBe(1);
  notifier.replaceAll = async () => {
    throw new Error('boom');
  };
  await h.refresh();
  expect(h.status.value).toMatchObject({ scheduled: 0, next: null, error: 'notify.failed' });
  h.stop();
});

test('4c-lỗi khi hẹn không ném ra, ghi vào trạng thái', async () => {
  const { ctx, notifier } = await env();
  const spy = vi.spyOn(console, 'error');
  let fail = true;
  const orig = notifier.replaceAll;
  notifier.replaceAll = async (l: readonly NotifyItem[]) => {
    if (fail) throw new Error('boom');
    return orig(l);
  };
  const h = startReminders({ ctx, notifier, now: clock });
  await vi.advanceTimersByTimeAsync(0);
  expect(h.status.value.error).toBe('notify.failed');
  // lần hẹn trước đã bị hủy trước khi lỗi, nên không còn nhắc nào đang hẹn
  expect(h.status.value).toMatchObject({ scheduled: 0, next: null });
  await expect(h.refresh()).resolves.toBeUndefined();
  fail = false;
  await h.refresh();
  expect(h.status.value.error).toBeNull();
  expect(spy).not.toHaveBeenCalled();
  h.stop();
});

test('4c-chạy lần lượt: các lần hẹn không chồng nhau và gộp khi đang chờ', async () => {
  const { ctx, notifier } = await env();
  let active = 0;
  let maxActive = 0;
  let calls = 0;
  const release: (() => void)[] = [];
  notifier.replaceAll = async () => {
    calls += 1;
    active += 1;
    maxActive = Math.max(maxActive, active);
    await new Promise<void>((r) => release.push(r));
    active -= 1;
  };
  const h = startReminders({ ctx, notifier, now: clock });
  await vi.advanceTimersByTimeAsync(0);
  expect(calls).toBe(1);
  const a = h.refresh();
  const b = h.refresh();
  const c = h.refresh();
  await vi.advanceTimersByTimeAsync(0);
  expect(calls).toBe(1); // lần đầu chưa xong, các lần sau chờ
  release.shift()!();
  await vi.advanceTimersByTimeAsync(0);
  expect(calls).toBe(2);
  release.shift()!();
  await Promise.all([a, b, c]);
  expect(calls).toBe(2); // ba lần gọi gộp thành một
  expect(maxActive).toBe(1);
  h.stop();
});

test('4c-dừng thì không hẹn nữa', async () => {
  const { ctx, notifier, task } = await env();
  const h = startReminders({ ctx, notifier, now: clock });
  await vi.advanceTimersByTimeAsync(0);
  await ctx.store.put<DayTask>('dayTasks', { ...task, start: '16:00' }); // đang chờ debounce
  h.stop();
  const n = count(notifier);
  await ctx.store.put<DayTask>('dayTasks', { ...task, start: '17:00' });
  document.dispatchEvent(new Event('visibilitychange'));
  await h.refresh();
  await vi.advanceTimersByTimeAsync(3 * 24 * 3600_000);
  expect(count(notifier)).toBe(n);
  expect(vi.getTimerCount()).toBe(0);
});
