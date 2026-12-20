import { signal } from '@preact/signals';
import { render, screen, waitFor, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { navigate } from '../../../src/core/ui/router';
import type { Cycle, DayTask, Goal, Tactic, WeekTask } from '../../../src/plan/model/types';
import { createCycle } from '../../../src/plan/service/cycle';
import { saveWeekTasks } from '../../../src/plan/service/week';
import { loadSampleData } from '../../../src/plan/service/sample';
import { WeekTaskForm } from '../../../src/plan/ui/week/WeekTaskForm';
import { PlanServicesContext } from '../../../src/plan/ui/plan-context';
import { resetWeekDay } from '../../../src/plan/ui/week/WeekDays';
import { memoryServices } from '../../helpers/plan-app';

// 17/06/2026 là thứ Tư, tuần 3 của chu kỳ mẫu.
const now = () => new Date(2026, 5, 17, 9, 30);

beforeEach(() => {
  resetWeekDay();
  lang.value = 'vi';
  location.hash = '#/plan/today';
  navigate('/plan/today');
});

async function open(path: string) {
  const services = await memoryServices(now);
  await loadSampleData(services.ctx);
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  navigate(path);
  return services;
}

const GOAL = 'Mẫu: Hoàn thành dự án A';

/** Mở chi tiết của một thẻ tóm tắt (mục tiêu 12 tuần, việc tuần). */
const expand = async (name: string) =>
  userEvent.click(await screen.findByRole('button', { name: new RegExp(`^${name} Tiến độ`) }));

test('FR-ADD-01 trang chu kỳ: ＋ trên hàng mục tiêu mở form với mục tiêu chọn sẵn, tên điền sẵn', async () => {
  const user = userEvent.setup();
  const { ctx } = await open('/plan/cycle/demo-cycle');
  await expand(GOAL);
  await user.click(await screen.findByRole('button', { name: `Thêm nhiệm vụ cho ${GOAL}` }));
  const form = document.querySelector<HTMLElement>('form.tactic-form')!;
  expect(within(form).getByLabelText('Thuộc mục tiêu')).toHaveDisplayValue(GOAL);
  const name = within(form).getByLabelText('Tên nhiệm vụ');
  expect(name).toHaveValue(GOAL);
  await user.clear(name);
  await user.type(name, 'Đọc sách ABC');
  await user.click(within(form).getByRole('button', { name: 'Tạo nhiệm vụ' }));
  await waitFor(() =>
    expect(
      ctx.store
        .all<Tactic>('tactics')
        .filter((x) => x.name === 'Đọc sách ABC' && x.goalId === 'demo-goal-1'),
    ).toHaveLength(1),
  );
});

test('FR-ADD-01 đổi mục tiêu khi tên chưa sửa thì tên theo mục tiêu mới', async () => {
  const user = userEvent.setup();
  await open('/plan/cycle/demo-cycle');
  await expand(GOAL);
  await user.click(await screen.findByRole('button', { name: `Thêm nhiệm vụ cho ${GOAL}` }));
  const form = document.querySelector<HTMLElement>('form.tactic-form')!;
  const sel = within(form).getByLabelText('Thuộc mục tiêu') as HTMLSelectElement;
  const other = Array.from(sel.options).find((o) => o.textContent !== GOAL)!;
  await user.selectOptions(sel, other.value);
  expect(within(form).getByLabelText('Tên nhiệm vụ')).toHaveValue(other.textContent);
});

test('FR-ADD-02 Tuần: ＋ Thêm việc tuần tạo việc tuần ở tuần đang xem với nhiệm vụ đã chọn', async () => {
  const user = userEvent.setup();
  const { ctx } = await open('/plan/week');
  await user.click(await screen.findByRole('button', { name: 'Thêm việc tuần' }));
  const form = document.querySelector<HTMLElement>('.week-task-form')!;
  await user.selectOptions(within(form).getByLabelText('Nhiệm vụ 12 tuần'), 'demo-tactic-w1');
  expect(within(form).getByLabelText('Tên việc tuần')).toHaveValue('Mẫu: Làm việc sâu');
  await user.type(within(form).getByLabelText('Hoạt động'), 'Đọc chương 3');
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
  expect(made).toMatchObject({ week: 3, tacticId: 'demo-tactic-w1', desc: 'Đọc chương 3' });
});

test('FR-ADD-02 WeekTaskForm có trường Hoạt động và chọn sẵn nhiệm vụ mặc định', async () => {
  const services = await memoryServices(now);
  await loadSampleData(services.ctx);
  render(
    <PlanServicesContext.Provider value={{ ...services, version: signal(0) }}>
      <WeekTaskForm
        cycleId="demo-cycle"
        week={3}
        defaultTacticId="demo-tactic-w1"
        onDone={() => {}}
      />
    </PlanServicesContext.Provider>,
  );
  expect(screen.getByLabelText('Hoạt động')).toBeInTheDocument();
  expect(screen.getByLabelText('Nhiệm vụ 12 tuần')).toHaveValue('demo-tactic-w1');
  expect(screen.getByLabelText('Tên việc tuần')).toHaveValue('Mẫu: Làm việc sâu');
});

test('FR-ADD-03 thẻ việc tuần: ＋ Thêm việc ngày cho {wt} dùng ngày đang chọn trong dải 7 ngày', async () => {
  const user = userEvent.setup();
  const { ctx } = await open('/plan/week');
  // chọn thứ Năm (19/06)
  await user.click(await screen.findByRole('button', { name: /Thứ Năm/ }));
  await expand('Mẫu: Làm việc sâu');
  await user.click(
    await screen.findByRole('button', { name: 'Thêm việc ngày cho Mẫu: Làm việc sâu' }),
  );
  const form = document.querySelector<HTMLElement>(
    'li[data-testid="week-task-demo-wt-w1"] .task-form',
  )!;
  expect(within(form).getByLabelText('Việc tuần')).toHaveValue('demo-wt-w1');
  expect(within(form).getByLabelText('Tên riêng (tùy chọn)')).toHaveValue('Mẫu: Làm việc sâu');
  await user.click(within(form).getByRole('button', { name: 'Lưu' }));
  await waitFor(() =>
    expect(
      ctx.store
        .all<DayTask>('dayTasks')
        .filter((x) => x.weekTaskId === 'demo-wt-w1' && x.date === '2026-06-18'),
    ).toHaveLength(1),
  );
});

test('FR-ADD-03 không chọn ngày: mặc định hôm nay khi hôm nay thuộc tuần', async () => {
  const user = userEvent.setup();
  const { ctx } = await open('/plan/week');
  await expand('Mẫu: Làm việc sâu');
  await user.click(
    await screen.findByRole('button', { name: 'Thêm việc ngày cho Mẫu: Làm việc sâu' }),
  );
  const form = document.querySelector<HTMLElement>(
    'li[data-testid="week-task-demo-wt-w1"] .task-form',
  )!;
  await user.click(within(form).getByRole('button', { name: 'Lưu' }));
  await waitFor(() =>
    expect(
      ctx.store
        .all<DayTask>('dayTasks')
        .filter(
          (x) => x.weekTaskId === 'demo-wt-w1' && x.date === '2026-06-17' && x.start === '09:00',
        ),
    ).toHaveLength(2),
  );
});

test('FR-ADD-03 tuần không chứa hôm nay: ngày mặc định là ngày đầu tuần', async () => {
  const user = userEvent.setup();
  const { ctx } = await open('/plan/today');
  const [wt] = await saveWeekTasks(ctx, [
    { tacticId: 'demo-tactic-w1', week: 5, name: 'Tuần năm' },
  ]);
  navigate('/plan/week/demo-cycle/5');
  await expand('Tuần năm');
  await user.click(await screen.findByRole('button', { name: 'Thêm việc ngày cho Tuần năm' }));
  const form = document.querySelector<HTMLElement>(
    `li[data-testid="week-task-${wt.id}"] .task-form`,
  )!;
  await user.click(within(form).getByRole('button', { name: 'Lưu' }));
  await waitFor(() =>
    expect(ctx.store.all<DayTask>('dayTasks').filter((x) => x.weekTaskId === wt.id)).toHaveLength(
      1,
    ),
  );
  expect(ctx.store.all<DayTask>('dayTasks').find((x) => x.weekTaskId === wt.id)!.date).toBe(
    '2026-06-29',
  );
});

test('FR-ADD-04 Hôm nay: ＋ Thêm việc ngày mở TaskForm cho hôm nay', async () => {
  const user = userEvent.setup();
  const { ctx } = await open('/plan/today');
  await user.click(await screen.findByRole('button', { name: 'Thêm việc ngày' }));
  const form = document.querySelector<HTMLElement>('.task-form')!;
  await user.selectOptions(within(form).getByLabelText('Việc tuần'), 'demo-wt-s1');
  await user.click(within(form).getByRole('button', { name: 'Lưu' }));
  await waitFor(() =>
    expect(
      ctx.store
        .all<DayTask>('dayTasks')
        .filter((x) => x.weekTaskId === 'demo-wt-s1' && x.date === '2026-06-17'),
    ).toHaveLength(2),
  );
});

test('FR-ADD-05 tuần 13: không có ＋ Thêm việc tuần và ＋ Thêm việc ngày', async () => {
  await open('/plan/week/demo-cycle/13');
  const head = await screen.findByRole('heading', { level: 1 });
  expect(within(head).getByText('Tuần 13 · Tổng kết')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Thêm việc tuần' })).toBeNull();
  expect(screen.queryByRole('button', { name: /^Thêm việc ngày/ })).toBeNull();
});

test('FR-ADD-05 ngày ngoài chu kỳ: Hôm nay không có ＋ Thêm việc ngày', async () => {
  await open('/plan/today/2027-06-17');
  const head = await screen.findByRole('heading', { level: 1 });
  expect(within(head.closest('section')!).getByText(/Ngoài chu kỳ/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Thêm việc ngày' })).toBeNull();
});

test('FR-ADD-05 chu kỳ đã đóng: không có ＋ nhiệm vụ (chu kỳ, mục tiêu) và ＋ việc tuần', async () => {
  const { ctx } = await open('/plan/cycle/demo-cycle');
  const cycle = ctx.store.get<Cycle>('cycles', 'demo-cycle')!;
  // Đối chứng: trước khi đóng, chi tiết mục tiêu có nút thêm nhiệm vụ.
  await expand(GOAL);
  expect(
    await screen.findByRole('button', { name: `Thêm nhiệm vụ cho ${GOAL}` }),
  ).toBeInTheDocument();
  await ctx.store.put<Cycle>('cycles', { ...cycle, closedAt: '2026-06-16T00:00:00.000Z' });
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: `Thêm nhiệm vụ cho ${GOAL}` })).toBeNull(),
  );
  const page = await screen.findByRole('heading', { level: 1, name: cycle.name });
  expect(
    within(page.closest('section')!.parentElement!).getByRole('button', {
      name: new RegExp(`^${GOAL}`),
    }),
  ).toBeInTheDocument();
  expect(
    within(page.closest('section')!.parentElement!).queryByRole('button', {
      name: /^Thêm nhiệm vụ cho/,
    }),
  ).toBeNull();
  navigate('/plan/goal/demo-goal-1');
  await screen.findByRole('heading', { level: 1, name: GOAL });
  expect(screen.queryByRole('button', { name: /^Thêm nhiệm vụ cho/ })).toBeNull();
  navigate('/plan/week/demo-cycle/3');
  await screen.findByRole('heading', { level: 2, name: 'Việc tuần' });
  expect(screen.queryByRole('button', { name: 'Thêm việc tuần' })).toBeNull();
});

test('FR-ADD-05 chu kỳ sắp tới: vẫn có ＋ nhiệm vụ để lên kế hoạch trước', async () => {
  const { ctx } = await open('/plan/today');
  const cycle = await createCycle(ctx, { name: 'Chu kỳ tới', start: '2027-03-01' });
  const demo = ctx.store.get<Goal>('goals', 'demo-goal-1')!;
  await ctx.store.put<Goal>('goals', {
    ...demo,
    id: 'up-goal',
    cycleId: cycle.id,
    name: 'Mục tiêu tới',
  });
  navigate(`/plan/cycle/${cycle.id}`);
  await screen.findByRole('heading', { level: 1, name: 'Chu kỳ tới' });
  await expand('Mục tiêu tới');
  expect(
    await screen.findByRole('button', { name: 'Thêm nhiệm vụ cho Mục tiêu tới' }),
  ).toBeInTheDocument();
});
