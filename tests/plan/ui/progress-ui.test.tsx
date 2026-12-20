import { render, screen, within } from '@testing-library/preact';
import type { WeekTask } from '../../../src/plan/model/types';
import userEvent from '@testing-library/user-event';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { navigate } from '../../../src/core/ui/router';
import { loadSampleData } from '../../../src/plan/service/sample';
import { formatProgress, progressIndex } from '../../../src/plan/service/progress';
import { memoryServices } from '../../helpers/plan-app';
import { resetWeekDay } from '../../../src/plan/ui/week/WeekDays';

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

const tag = (el: HTMLElement) => el.querySelector<HTMLElement>('.progress-tag')!;

test('FR-PROG-10 thẻ việc tuần có nhãn tiến độ khớp progressIndex', async () => {
  const { ctx } = await open('/plan/week');
  const li = await screen.findByTestId('week-task-demo-wt-w1');
  const t = tag(li);
  expect(t).toHaveClass('progress-tag');
  const p = progressIndex(ctx).of('weekTasks', 'demo-wt-w1');
  expect(t).toHaveAttribute('aria-label', `Tiến độ ${Math.round(p.value)}%`);
  expect(t).toHaveTextContent(formatProgress(p));
  expect(t.querySelector('.progress-bar')).toHaveAttribute('aria-hidden', 'true');
});

test('FR-PROG-11 hàng mục tiêu (chu kỳ), nhiệm vụ (mục tiêu) và Cây mục tiêu có nhãn tiến độ', async () => {
  const { ctx } = await open('/plan/cycle/demo-cycle');
  const link = await screen.findByRole('button', { name: /^Mẫu: Hoàn thành dự án A/ });
  const goalP = progressIndex(ctx).of('goals', 'demo-goal-1');
  expect(tag(link.closest('li')!)).toHaveAttribute(
    'aria-label',
    `Tiến độ ${Math.round(goalP.value)}%`,
  );

  navigate('/plan/goal/demo-goal-1');
  const tacticList = (
    await screen.findByRole('heading', { level: 2, name: 'Nhiệm vụ 12 tuần' })
  ).closest('section')!;
  const tl = within(tacticList).getByRole('link', { name: 'Mẫu: Làm việc sâu' });
  const tp = progressIndex(ctx).of('tactics', 'demo-tactic-w1');
  expect(tag(tl.closest('li')!)).toHaveAttribute('aria-label', `Tiến độ ${Math.round(tp.value)}%`);

  navigate('/plan/life');
  const lg = await screen.findByRole('link', { name: 'Mẫu: Trở thành trưởng nhóm' });
  const lp = progressIndex(ctx).of('longGoals', 'demo-lg-work');
  expect(within(lg.closest('li')!).getAllByRole('meter', { name: 'Tiến độ' })[0]).toHaveAttribute(
    'aria-valuetext',
    `${Math.round(lp.value)}%`,
  );
});

test('FR-PROG-11 trang nhiệm vụ, mục tiêu và mục tiêu dài hạn có nhãn tiến độ ở đầu trang', async () => {
  const { ctx } = await open('/plan/tactic/demo-tactic-w1');
  const idx = progressIndex(ctx);
  const head = async (name: RegExp, table: 'tactics' | 'goals', id: string) => {
    const card = (await screen.findByRole('heading', { level: 1, name })).closest('section')!;
    const first = card.querySelector<HTMLElement>('.card .progress-tag')!;
    expect(first).toHaveAttribute('aria-label', `Tiến độ ${Math.round(idx.of(table, id).value)}%`);
  };
  await head(/Mẫu: Làm việc sâu/, 'tactics', 'demo-tactic-w1');
  navigate('/plan/goal/demo-goal-1');
  await head(/Mẫu: Hoàn thành dự án A/, 'goals', 'demo-goal-1');
  navigate('/plan/longgoal/demo-lg-work');
  await screen.findByRole('heading', { level: 1, name: /Mẫu: Trở thành trưởng nhóm/ });
  expect(screen.getByRole('meter', { name: 'Tiến độ' })).toHaveAttribute(
    'aria-valuetext',
    `${Math.round(idx.of('longGoals', 'demo-lg-work').value)}%`,
  );
});

test('FR-PROG-12 khi xong chữ là "✓ 100%"', async () => {
  const services = await memoryServices(now);
  await loadSampleData(services.ctx);
  const base = services.ctx.store.get<WeekTask>('weekTasks', 'demo-wt-w1')!;
  await services.ctx.store.put('weekTasks', {
    ...base,
    id: 'wt-xong',
    name: 'Việc đã xong hết',
    steps: ['một', 'hai'],
  } as never);
  for (const [i, name] of ['một', 'hai'].entries()) {
    await services.ctx.store.put('steps', {
      id: `st-xong-${i}`,
      tacticId: base.tacticId,
      name,
      order: i + 1,
      done: true,
    } as never);
  }
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  navigate('/plan/week');
  const li = await screen.findByTestId('week-task-wt-xong');
  expect(tag(li)).toHaveTextContent('✓ 100%');
  expect(tag(li)).toHaveAttribute('aria-label', 'Tiến độ 100%');
});

test('FR-PROG-13 nhãn ô mô tả của form việc ngày là "Hoạt động" (en: Activity)', async () => {
  await open('/plan/day/2026-06-18/plan');
  await userEvent.click(await screen.findByRole('button', { name: 'Thêm việc' }));
  const form = (await screen.findByLabelText('Hoạt động')).closest<HTMLElement>('.task-form')!;
  expect(within(form).getByLabelText('Hoạt động')).toBeInTheDocument();
  lang.value = 'en';
  expect(await within(form).findByLabelText('Activity')).toBeInTheDocument();
});

test('FR-PROG-13 nhãn ô mô tả của form nhiệm vụ là "Hoạt động"', async () => {
  await open('/plan/goal/demo-goal-1');
  await userEvent.click(await screen.findByRole('button', { name: /Thêm nhiệm vụ/ }));
  const form = (await screen.findByLabelText('Hoạt động')).closest('form')!;
  lang.value = 'en';
  expect(await within(form).findByLabelText('Activity')).toBeInTheDocument();
});

test('FR-PROG-14 trang mục tiêu: đúng một nhãn "Tiến độ" (thẻ) và thước đo tên "Chỉ số mục tiêu"', async () => {
  await open('/plan/goal/demo-goal-1');
  const goal = (
    await screen.findByRole('heading', { level: 1, name: /Mẫu: Hoàn thành dự án A/ })
  ).closest('.goal') as HTMLElement;
  const card = goal.querySelector<HTMLElement>('.card')!;
  expect(within(card).getAllByLabelText(/^Tiến độ/)).toHaveLength(1);
  expect(within(card).getByLabelText(/^Tiến độ/)).toHaveClass('progress-tag');
  expect(within(card).getByRole('meter', { name: 'Chỉ số mục tiêu' })).toBeInTheDocument();
});

test('FR-PROG-14 dòng điểm tuần ghi điểm riêng, nhãn tiến độ là phần tử khác', async () => {
  await open('/plan/week');
  const item = await screen.findByTestId('week-task-demo-wt-w1');
  expect(within(item).getAllByLabelText(/^Tiến độ /)).toHaveLength(1);
  const scores = screen
    .getByRole('group', { name: 'Điểm từng ngày trong tuần' })
    .closest('section')!;
  expect(scores.querySelector('.progress-tag')).toBeNull();
  expect(within(scores).getAllByText(/ngưỡng 85%/)).toHaveLength(2);
  expect(item.contains(scores)).toBe(false);
});
