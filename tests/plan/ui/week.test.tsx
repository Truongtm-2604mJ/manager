import { useWeekRef } from '../../../src/plan/ui/week/use-week';
import { PlanServicesContext } from '../../../src/plan/ui/plan-context';
import { signal } from '@preact/signals';
import { render, screen, waitFor, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { resetWeekDay } from '../../../src/plan/ui/week/WeekDays';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { navigate } from '../../../src/core/ui/router';
import type { Cycle, DayTask, Goal, Tactic, WeekTask } from '../../../src/plan/model/types';
import { loadSampleData } from '../../../src/plan/service/sample';
import { chipDetail, chipShort } from '../../helpers/chips';
import { memoryServices } from '../../helpers/plan-app';

const now = () => new Date(2026, 5, 17, 9, 30);

beforeEach(() => {
  resetWeekDay();
  lang.value = 'vi';
  location.hash = '#/plan/today';
  navigate('/plan/today');
});

async function open(path = '/plan/week', sample = true) {
  const services = await memoryServices(now);
  if (sample) await loadSampleData(services.ctx);
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  navigate(path);
  await screen.findByRole('heading', { name: /^Tuần/, level: 1 });
  return services;
}

const item = (id: string) => screen.findByTestId(`week-task-${id}`);

test('FR-WEEK-05 danh sách theo ngày có việc ngày và việc tuần; điểm tuần theo nhóm có đạt / chưa đạt', async () => {
  await open();
  expect(screen.getByText(/Tuần 3\/12/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: /^Thứ Tư/ }));
  const list = screen.getByRole('group', { name: 'Điểm từng ngày trong tuần' }).closest('section')!;
  const today = within(list)
    .getByRole('heading', { level: 3, name: 'Thứ Tư, 17/6' })
    .closest('.day-panel')!;
  expect(within(today as HTMLElement).getByText('09:00–10:30')).toBeInTheDocument();
  expect(within(today as HTMLElement).getByText('19:00–19:30')).toBeInTheDocument();
  const score = screen.getByRole('group', { name: 'Điểm tuần' });
  const chips = within(score).getAllByRole('listitem');
  expect(chips).toHaveLength(2);
  expect(chipDetail(chips[0]!)).toMatch(/Đạt|Chưa đạt/);
  expect(chipShort(chips[0]!)).toMatch(/^.+ \d+(,\d)?% [✓✗]$/);
  expect(await item('demo-wt-w1')).toBeInTheDocument();
});

// UI cũ đọc tiền tố [x]; dữ liệu mẫu giờ dùng bảng Bước. Viết lại cùng giao diện bước ở task UI.
test.skip('FR-WEEK-03 đánh dấu bước xong, thêm và xóa bước', async () => {
  const user = userEvent.setup();
  const { ctx } = await open();
  const li = await item('demo-wt-w1');
  expect(within(li).getByText('1/3 bước')).toBeInTheDocument();
  await user.click(within(li).getByRole('checkbox', { name: 'Làm không gián đoạn' }));
  await waitFor(() =>
    expect(ctx.store.get<WeekTask>('weekTasks', 'demo-wt-w1')!.steps[1]).toBe(
      '[x] Làm không gián đoạn',
    ),
  );
  expect(within(li).queryByRole('textbox', { name: /Bước mới/ })).toBeNull();
  await user.click(within(li).getByRole('button', { name: 'Sửa bước' }));
  await user.type(within(li).getByRole('textbox', { name: /Bước mới/ }), 'Bước thêm');
  await user.click(within(li).getByRole('button', { name: 'Thêm bước' }));
  await waitFor(() =>
    expect(ctx.store.get<WeekTask>('weekTasks', 'demo-wt-w1')!.steps).toHaveLength(4),
  );
  await user.click(within(li).getByRole('button', { name: 'Xóa bước Ghi lại kết quả' }));
  await waitFor(() =>
    expect(ctx.store.get<WeekTask>('weekTasks', 'demo-wt-w1')!.steps).toEqual([
      '[x] Chọn việc quan trọng nhất',
      '[x] Làm không gián đoạn',
      'Bước thêm',
    ]),
  );
  await user.click(within(li).getByRole('button', { name: 'Sửa bước Bước thêm' }));
  const box = within(li).getByRole('textbox', { name: 'Sửa bước Bước thêm' });
  await user.clear(box);
  await user.type(box, 'Đã đổi');
  await user.click(within(li).getByRole('button', { name: 'Lưu bước' }));
  await waitFor(() =>
    expect(ctx.store.get<WeekTask>('weekTasks', 'demo-wt-w1')!.steps[2]).toBe('Đã đổi'),
  );
});

test('FR-CYC-05 hai chu kỳ chạy song song: Tuần gộp việc, ghi rõ chu kỳ, điểm riêng', async () => {
  const user = userEvent.setup();
  const services = await memoryServices(now);
  const { ctx } = services;
  await loadSampleData(ctx);
  const demo = ctx.store.get<Cycle>('cycles', 'demo-cycle')!;
  const goal = ctx.store.get<Goal>('goals', 'demo-goal-1')!;
  const tactic = ctx.store.get<Tactic>('tactics', 'demo-tactic-w1')!;
  const wt = ctx.store.get<WeekTask>('weekTasks', 'demo-wt-w1')!;
  await ctx.store.put<Cycle>('cycles', { ...demo, id: 'c2', name: 'Chu kỳ hai' });
  await ctx.store.put<Goal>('goals', { ...goal, id: 'c2-g', cycleId: 'c2', name: 'Mục tiêu hai' });
  await ctx.store.put<Tactic>('tactics', {
    ...tactic,
    id: 'c2-t',
    goalId: 'c2-g',
    name: 'Nhiệm vụ hai',
  });
  await ctx.store.put<WeekTask>('weekTasks', {
    ...wt,
    id: 'c2-wt',
    tacticId: 'c2-t',
    name: 'Việc tuần hai',
    steps: [],
  });
  const dt = ctx.store.get<DayTask>('dayTasks', 'demo-dt-1')!;
  await ctx.store.put<DayTask>('dayTasks', {
    ...dt,
    id: 'c2-dt',
    weekTaskId: 'c2-wt',
    start: '14:00',
    end: '15:00',
    percent: 100,
  });
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  navigate('/plan/week');
  const first = await item('demo-wt-w1');
  const second = await item('c2-wt');
  expect(within(first).getByText(/Mẫu: Chu kỳ 12 tuần/)).toBeInTheDocument();
  expect(within(second).getByText(/Chu kỳ hai/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: /^Thứ Tư/ }));
  expect(screen.getByText('14:00–15:00').closest('li')).toHaveTextContent('Chu kỳ hai');
  const select = screen.getByRole('combobox', { name: 'Chu kỳ' });
  const before = screen.getByRole('group', { name: 'Điểm tuần' }).textContent;
  await user.selectOptions(select, 'c2');
  await waitFor(() => expect(location.hash).toBe('#/plan/week/c2/3'));
  await waitFor(() =>
    expect(screen.getByRole('group', { name: 'Điểm tuần' }).textContent).not.toBe(before),
  );
});

test('FR-WEEK-02 xóa việc tuần báo số việc ngày và hoàn tác được', async () => {
  const user = userEvent.setup();
  const { ctx } = await open();
  const li = await item('demo-wt-w1');
  await user.click(within(li).getByRole('button', { name: 'Mẫu: Làm việc sâu' }));
  await user.click(within(li).getByRole('button', { name: 'Xóa' }));
  await user.click(within(li).getByRole('button', { name: /Xóa cùng \d+ việc ngày/ }));
  const status = await screen.findByText(/Đã xóa «.*» và \d+ việc ngày\./);
  const count = Number(/và (\d+) việc/.exec(status.textContent ?? '')![1]);
  expect(count).toBeGreaterThan(0);
  expect(ctx.store.get<WeekTask>('weekTasks', 'demo-wt-w1')).toBeUndefined();
  await user.click(screen.getByRole('button', { name: 'Hoàn tác' }));
  expect(await item('demo-wt-w1')).toBeInTheDocument();
  expect(ctx.store.get<DayTask>('dayTasks', 'demo-dt-1')).toBeDefined();
});

test('FR-WEEK-05 không có chu kỳ đang chạy hoặc chu kỳ lạ: giải thích, không lỗi', async () => {
  await open('/plan/week', false);
  expect(screen.getByText('Hiện chưa có chu kỳ đang chạy.')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Đến Chu kỳ' })).toHaveAttribute('href', '#/plan/cycles');
  navigate('/plan/week/khong-co/4');
  expect(await screen.findByRole('alert')).toHaveTextContent('Không tìm thấy chu kỳ này.');
});

test('FR-CYC-05 chu kỳ bắt đầu giữa tuần vẫn hiện việc ngày và việc tuần của tuần chạm vào', async () => {
  const services = await memoryServices(now);
  const { ctx } = services;
  await loadSampleData(ctx);
  const demo = ctx.store.get<Cycle>('cycles', 'demo-cycle')!;
  const goal = ctx.store.get<Goal>('goals', 'demo-goal-1')!;
  const tactic = ctx.store.get<Tactic>('tactics', 'demo-tactic-w1')!;
  const wt = ctx.store.get<WeekTask>('weekTasks', 'demo-wt-w1')!;
  const dt = ctx.store.get<DayTask>('dayTasks', 'demo-dt-1')!;
  await ctx.store.put<Cycle>('cycles', {
    ...demo,
    id: 'cb',
    name: 'Chu kỳ B',
    start: '2026-06-17',
  });
  await ctx.store.put<Goal>('goals', { ...goal, id: 'cb-g', cycleId: 'cb' });
  await ctx.store.put<Tactic>('tactics', { ...tactic, id: 'cb-t', goalId: 'cb-g' });
  await ctx.store.put<WeekTask>('weekTasks', {
    ...wt,
    id: 'cb-wt',
    tacticId: 'cb-t',
    week: 1,
    name: 'Việc tuần B',
    steps: [],
  });
  await ctx.store.put<DayTask>('dayTasks', {
    ...dt,
    id: 'cb-dt',
    weekTaskId: 'cb-wt',
    date: '2026-06-19',
    start: '16:00',
    end: '17:00',
  });
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  navigate('/plan/week/demo-cycle/3');
  const li = await item('cb-wt');
  expect(li).toHaveTextContent('Chu kỳ B');
  expect(li).toHaveTextContent('Tuần 1/12');
  await userEvent.click(screen.getByRole('button', { name: /^Thứ Sáu/ }));
  const list = screen.getByRole('group', { name: 'Điểm từng ngày trong tuần' }).closest('section')!;
  expect(within(list).getByText('16:00–17:00').closest('li')).toHaveTextContent('Chu kỳ B');
  expect(screen.getByRole('combobox', { name: 'Chu kỳ' })).toHaveTextContent('Chu kỳ B');
});

test('FR-WEEK-05 tuần ngoài 1–13 là chu kỳ không tìm thấy, không lỗi', async () => {
  const services = await memoryServices(now);
  await loadSampleData(services.ctx);
  function Probe() {
    const r = useWeekRef('/plan/week/demo-cycle/14');
    return <p>{r.missing ? 'missing' : 'ok'}</p>;
  }
  render(
    <PlanServicesContext.Provider value={{ ...services, version: signal(0) }}>
      <Probe />
    </PlanServicesContext.Provider>,
  );
  expect(screen.getByText('missing')).toBeInTheDocument();
});

test('FR-WEEK-05 tuần 13 hiện "Tuần 13 · Tổng kết", không có đề xuất, có lối vào tổng kết chu kỳ', async () => {
  const services = await open('/plan/week/demo-cycle/13');
  expect(screen.getAllByText('Tuần 13 · Tổng kết').length).toBeGreaterThan(0);
  expect(screen.queryByText(/Tuần 13\/12/)).toBeNull();
  expect(screen.queryByRole('link', { name: 'Tổng kết tuần' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Tuần sau' })).toBeDisabled();
  const link = screen.getByRole('link', { name: 'Tổng kết chu kỳ' });
  expect(link).toHaveAttribute('href', '#/plan/cycle/demo-cycle/review');
  await userEvent.click(link);
  expect(location.hash).toBe('#/plan/cycle/demo-cycle/review');
  expect(services.ctx).toBeTruthy();
});

test('FR-WEEK-02 tuần 13 vẫn mở bảng kế hoạch, thêm tay việc tuần và lưu; không có phần đề xuất', async () => {
  const user = userEvent.setup();
  const { ctx } = await open('/plan/week/demo-cycle/13');
  await user.click(screen.getByRole('button', { name: 'Lên kế hoạch tuần' }));
  const panel = await screen.findByRole('region', { name: 'Lên kế hoạch tuần 13' });
  expect(within(panel).queryByText(/đề xuất/i)).toBeNull();
  const t0 = ctx.store.all<Tactic>('tactics')[0];
  await user.selectOptions(
    within(panel).getByRole('combobox', { name: 'Nhiệm vụ 12 tuần' }),
    t0.id,
  );
  await user.click(within(panel).getByRole('button', { name: 'Thêm vào danh sách' }));
  await user.click(within(panel).getByRole('button', { name: 'Lưu' }));
  await waitFor(() =>
    expect(ctx.store.all<WeekTask>('weekTasks').filter((w) => w.week === 13)).toHaveLength(1),
  );
});

test('FR-WEEK-05 từ tuần 12 bấm Tuần sau sang tuần 13', async () => {
  await open('/plan/week/demo-cycle/12');
  await userEvent.click(screen.getByRole('button', { name: 'Tuần sau' }));
  await waitFor(() => expect(location.hash).toBe('#/plan/week/demo-cycle/13'));
});

test('FR-WEEK-05 đầu tuần: h1 Tuần 3/12, dòng phụ có khoảng ngày và tên chu kỳ, ‹ › có nhãn', async () => {
  await open('/plan/week/demo-cycle/3');
  const h = screen.getByRole('heading', { level: 1 });
  expect(h).toHaveTextContent('Tuần 3/12');
  expect(h.parentElement!.querySelector('p')).toHaveTextContent(/^\d+\/\d+ – \d+\/\d+/);
  expect(screen.getByRole('button', { name: 'Tuần trước' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Tuần sau' })).toBeEnabled();
});

test('FR-WEEK-05 tuần 1 khóa nút Tuần trước', async () => {
  await open('/plan/week/demo-cycle/1');
  expect(screen.getByRole('button', { name: 'Tuần trước' })).toBeDisabled();
});

test('FR-WEEK-05 tuần 13: h1 ghi Tuần 13 · Tổng kết, khóa nút Tuần sau', async () => {
  await open('/plan/week/demo-cycle/13');
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Tuần 13 · Tổng kết');
  expect(screen.getByRole('button', { name: 'Tuần sau' })).toBeDisabled();
});

test('Việc tuần theo nhóm: khung Công ty trước Cá nhân, thẻ gọn, tên mở sửa, bước vẫn đánh dấu được', async () => {
  const user = userEvent.setup();
  await open('/plan/week/demo-cycle/3');
  const li = await item('demo-wt-w1');
  const card = li.closest('section.card')!;
  const frames = card.querySelectorAll<HTMLElement>('section.frame');
  expect(frames).toHaveLength(2);
  expect(frames[0]!.className).toContain('g-work');
  expect(frames[1]!.className).toContain('g-self');
  expect(
    within(frames[0]!)
      .getAllByRole('listitem')
      .filter((x) => x.dataset.testid),
  ).toHaveLength(2);
  expect(
    within(frames[1]!)
      .getAllByRole('listitem')
      .filter((x) => x.dataset.testid),
  ).toHaveLength(2);
  expect(within(li).queryByRole('button', { name: 'Sửa' })).toBeNull();
  expect(within(li).queryByRole('button', { name: 'Xóa' })).toBeNull();
  expect(within(li).getAllByRole('button', { name: 'Sửa bước' })).toHaveLength(1);
  // Bước vẫn hiện và đánh dấu được.
  await user.click(within(li).getByRole('checkbox', { name: 'Làm không gián đoạn' }));
  await waitFor(() =>
    expect(within(li).getByRole('checkbox', { name: 'Làm không gián đoạn' })).toBeChecked(),
  );
  // Tên là nút (bàn phím mở được) → form sửa có Xóa.
  const name = within(li).getByRole('button', { name: 'Mẫu: Làm việc sâu' });
  name.focus();
  await user.keyboard('{Enter}');
  expect(within(li).getByRole('button', { name: 'Xóa' })).toBeInTheDocument();
});

test('Thẻ việc tuần: tên và ☑ cùng một hàng (.task-head), các bước nằm dưới', async () => {
  await open('/plan/week/demo-cycle/3');
  const li = await item('demo-wt-w1');
  const name = within(li).getByRole('button', { name: 'Mẫu: Làm việc sâu' });
  const steps = within(li).getByRole('button', { name: 'Sửa bước' });
  expect(name.closest('.task-head')).not.toBeNull();
  expect(name.closest('.task-head')).toBe(steps.closest('.task-head'));
  expect(li.querySelector('.task-head')!.nextElementSibling).not.toBe(steps.parentElement);
});
