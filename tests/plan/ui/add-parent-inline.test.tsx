import { signal } from '@preact/signals';
import { render, screen, waitFor, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { lang } from '../../../src/core/i18n/i18n';
import type { DayTask, Goal, Tactic, WeekTask } from '../../../src/plan/model/types';
import { loadSampleData } from '../../../src/plan/service/sample';
import { PlanServicesContext } from '../../../src/plan/ui/plan-context';
import { TaskForm } from '../../../src/plan/ui/TaskForm';
import { memoryServices } from '../../helpers/plan-app';

// 17/06/2026 là thứ Tư, tuần 3 của chu kỳ mẫu.
const now = () => new Date(2026, 5, 17, 9, 30);

beforeEach(() => {
  lang.value = 'vi';
});

async function setup(onDone = () => {}) {
  const services = await memoryServices(now);
  await loadSampleData(services.ctx);
  render(
    <PlanServicesContext.Provider value={{ ...services, version: signal(0) }}>
      <TaskForm date="2026-06-17" onDone={onDone} />
    </PlanServicesContext.Provider>,
  );
  return services.ctx;
}

const nested = () => document.querySelector<HTMLElement>('form.week-task-form')!;

test('FR-ADD-10 TaskForm: ＋ Việc tuần mới… tạo việc tuần đúng tuần và chọn nó', async () => {
  const user = userEvent.setup();
  const ctx = await setup();
  const outer = document.querySelector<HTMLElement>('form.task-form')!;
  await user.selectOptions(within(outer).getByLabelText('Việc tuần'), '__new');
  const form = nested();
  expect(form.parentElement?.closest('form')).toBeNull();
  await user.selectOptions(within(form).getByLabelText('Nhiệm vụ 12 tuần'), 'demo-tactic-w1');
  const name = within(form).getByLabelText('Tên việc tuần');
  await user.clear(name);
  await user.type(name, 'Đọc sách ABC');
  await user.click(within(form).getByRole('button', { name: 'Lưu' }));
  await waitFor(() =>
    expect(
      ctx.store.all<WeekTask>('weekTasks').filter((x) => x.name === 'Đọc sách ABC'),
    ).toHaveLength(1),
  );
  const made = ctx.store.all<WeekTask>('weekTasks').find((x) => x.name === 'Đọc sách ABC')!;
  expect(made).toMatchObject({ week: 3, tacticId: 'demo-tactic-w1' });
  expect(within(outer).getByLabelText('Việc tuần')).toHaveValue(made.id);
  expect(document.querySelector('form.week-task-form')).toBeNull();
  expect(within(outer).getByLabelText('Tên riêng (tùy chọn)')).toHaveValue('Đọc sách ABC');
});

test('FR-ADD-11 form việc tuần: ＋ Nhiệm vụ mới… chọn mục tiêu, lưu → nhiệm vụ mới được chọn', async () => {
  const user = userEvent.setup();
  const ctx = await setup();
  await user.selectOptions(screen.getByLabelText('Việc tuần'), '__new');
  const form = nested();
  await user.selectOptions(within(form).getByLabelText('Nhiệm vụ 12 tuần'), '__new');
  const tform = document.querySelector<HTMLElement>('form.tactic-form')!;
  expect(tform.parentElement?.closest('form')).toBeNull();
  const goalSel = within(tform).getByLabelText('Thuộc mục tiêu') as HTMLSelectElement;
  const goals = ctx.store.all<Goal>('goals');
  expect(goalSel.options).toHaveLength(goals.filter((g) => g.cycleId === 'demo-cycle').length);
  await user.selectOptions(goalSel, 'demo-goal-1');
  const name = within(tform).getByLabelText('Tên nhiệm vụ');
  await user.clear(name);
  await user.type(name, 'Đọc 2 quyển sách');
  await user.click(within(tform).getByRole('button', { name: 'Tạo nhiệm vụ' }));
  await waitFor(() =>
    expect(
      ctx.store.all<Tactic>('tactics').filter((x) => x.name === 'Đọc 2 quyển sách'),
    ).toHaveLength(1),
  );
  const made = ctx.store.all<Tactic>('tactics').find((x) => x.name === 'Đọc 2 quyển sách')!;
  expect(made.goalId).toBe('demo-goal-1');
  expect(within(nested()).getByLabelText('Nhiệm vụ 12 tuần')).toHaveValue(made.id);
  expect(document.querySelector('form.tactic-form')).toBeNull();
});

test('FR-ADD-12 tạo cha rồi Hủy form ngoài: cha còn trong kho, không có việc ngày', async () => {
  const user = userEvent.setup();
  const done = vi.fn();
  const ctx = await setup(done);
  const dayBefore = ctx.store.all<DayTask>('dayTasks').length;
  const wtBefore = ctx.store.all<WeekTask>('weekTasks').length;
  await user.selectOptions(screen.getByLabelText('Việc tuần'), '__new');
  const form = nested();
  await user.selectOptions(within(form).getByLabelText('Nhiệm vụ 12 tuần'), 'demo-tactic-w1');
  await user.click(within(form).getByRole('button', { name: 'Lưu' }));
  await waitFor(() => expect(ctx.store.all<WeekTask>('weekTasks')).toHaveLength(wtBefore + 1));
  const outer = document.querySelector<HTMLElement>('form.task-form')!;
  await user.click(within(outer).getByRole('button', { name: 'Hủy' }));
  expect(done).toHaveBeenCalled();
  expect(ctx.store.all<WeekTask>('weekTasks')).toHaveLength(wtBefore + 1);
  expect(ctx.store.all<DayTask>('dayTasks')).toHaveLength(dayBefore);
});

test('FR-ADD-13 Hủy form con: ô chọn về giá trị trước, kho không đổi', async () => {
  const user = userEvent.setup();
  const ctx = await setup();
  const outer = document.querySelector<HTMLElement>('form.task-form')!;
  const sel = within(outer).getByLabelText('Việc tuần');
  await user.selectOptions(sel, 'demo-wt-w1');
  const wtBefore = ctx.store.all<WeekTask>('weekTasks').length;
  await user.selectOptions(sel, '__new');
  await user.click(within(nested()).getByRole('button', { name: 'Hủy' }));
  expect(document.querySelector('form.week-task-form')).toBeNull();
  expect(sel).toHaveValue('demo-wt-w1');
  expect(ctx.store.all<WeekTask>('weekTasks')).toHaveLength(wtBefore);
  // Hủy form nhiệm vụ lồng: về lựa chọn trước của form việc tuần.
  await user.selectOptions(sel, '__new');
  const form = nested();
  const ts = within(form).getByLabelText('Nhiệm vụ 12 tuần');
  await user.selectOptions(ts, 'demo-tactic-w1');
  const tBefore = ctx.store.all<Tactic>('tactics').length;
  await user.selectOptions(ts, '__new');
  await user.click(
    within(document.querySelector<HTMLElement>('form.tactic-form')!).getByRole('button', {
      name: 'Hủy',
    }),
  );
  expect(ts).toHaveValue('demo-tactic-w1');
  expect(ctx.store.all<Tactic>('tactics')).toHaveLength(tBefore);
});
