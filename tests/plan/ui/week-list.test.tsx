import { render, screen, within } from '@testing-library/preact';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { navigate } from '../../../src/core/ui/router';
import type { Cycle, DayTask, Goal, Step, Tactic, WeekTask } from '../../../src/plan/model/types';
import { loadSampleData } from '../../../src/plan/service/sample';
import { chipDetail, chipShort } from '../../helpers/chips';
import { memoryServices } from '../../helpers/plan-app';

const now = () => new Date(2026, 5, 17, 9, 30); // thứ Tư; chu kỳ mẫu bắt đầu 2026-06-01, đang tuần 3

beforeEach(() => {
  lang.value = 'vi';
  location.hash = '#/plan/today';
  navigate('/plan/today');
});

async function open(
  tweak?: (ctx: Awaited<ReturnType<typeof memoryServices>>['ctx']) => Promise<void>,
) {
  const services = await memoryServices(now);
  await loadSampleData(services.ctx);
  await tweak?.(services.ctx);
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  navigate('/plan/cycles');
  await screen.findByRole('heading', { level: 1, name: 'Các chu kỳ 12 tuần' });
}

const card = (name: string) => screen.getByRole('region', { name });
const rowsOf = (c: HTMLElement) => [
  ...within(c)
    .getByRole('list', { name: 'Tóm tắt từng tuần' })
    .querySelectorAll<HTMLElement>(':scope > .week-row'),
];

test('FR-CYC-01 tab 12 tuần: thẻ chu kỳ đang chạy có lưới tuần và đúng 13 hàng tóm tắt', async () => {
  await open();
  const c = card('Mẫu: Chu kỳ 12 tuần');
  expect(within(c).getByRole('link', { name: /^Tuần 3\b/ })).toHaveAttribute(
    'href',
    '#/plan/week/demo-cycle/3',
  );
  expect(rowsOf(c)).toHaveLength(13);
});

test('FR-CYC-01 hàng tuần 3: ngày, nhãn điểm, việc tuần theo nhóm, liên kết mở tuần, đánh dấu tuần hiện tại', async () => {
  await open();
  const row = rowsOf(card('Mẫu: Chu kỳ 12 tuần'))[2]!;
  expect(row).toHaveAttribute('aria-current', 'date');
  expect(row.textContent).toMatch(/Tuần 3/);
  expect(row.textContent).toMatch(/15\/6.*21\/6/);
  const chips = [...row.querySelectorAll<HTMLElement>('.score-chips > li')];
  expect(chips).toHaveLength(2);
  expect(chipShort(chips[0]!)).toMatch(/^Công ty /);
  expect(chipDetail(chips[0]!)).toMatch(/Công ty/);
  const work = within(row).getByRole('region', { name: 'Công ty' });
  expect(within(work).getByText('Mẫu: Làm việc sâu')).toBeInTheDocument();
  expect(within(row).getByRole('region', { name: 'Cá nhân' })).toBeInTheDocument();
  expect(within(row).getByRole('link', { name: /Mở tuần/ })).toHaveAttribute(
    'href',
    '#/plan/week/demo-cycle/3',
  );
  // chỉ hàng tuần hiện tại được đánh dấu
  expect(
    rowsOf(card('Mẫu: Chu kỳ 12 tuần')).filter((r) => r.hasAttribute('aria-current')),
  ).toHaveLength(1);
});

test('FR-CYC-01 tuần chưa có việc tuần ghi «Chưa có việc tuần.»; tuần 13 chỉ có ngày và liên kết, không nhãn điểm', async () => {
  await open();
  const rows = rowsOf(card('Mẫu: Chu kỳ 12 tuần'));
  expect(within(rows[1]!).getByText(/Chưa có việc tuần\./)).toBeInTheDocument();
  expect(rows[1]!.querySelectorAll('.score-chips')).toHaveLength(0);
  expect(rows[1]!).toHaveClass('compact');
  expect(within(rows[1]!).queryByRole('region')).toBeNull();
  const last = rows[12]!;
  expect(last.textContent).toMatch(/Tuần 13/);
  expect(last.querySelectorAll('.score-chips')).toHaveLength(0);
  expect(within(last).queryByText(/Chưa có việc tuần/)).toBeNull();
  expect(within(last).getByRole('link', { name: /Mở tuần/ })).toHaveAttribute(
    'href',
    '#/plan/week/demo-cycle/13',
  );
});

test('FR-CYC-05 hai chu kỳ đang chạy: mỗi thẻ chỉ liệt kê việc tuần của chính nó', async () => {
  await open(async (ctx) => {
    const demo = ctx.store.get<Cycle>('cycles', 'demo-cycle')!;
    const goal = ctx.store.get<Goal>('goals', 'demo-goal-1')!;
    const tactic = ctx.store.get<Tactic>('tactics', 'demo-tactic-w1')!;
    const wt = ctx.store.get<WeekTask>('weekTasks', 'demo-wt-w1')!;
    await ctx.store.put<Cycle>('cycles', { ...demo, id: 'c2', name: 'Chu kỳ hai' });
    await ctx.store.put<Goal>('goals', {
      ...goal,
      id: 'c2-g',
      cycleId: 'c2',
      name: 'Mục tiêu hai',
    });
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
      percent: 100,
    });
  });
  const one = card('Mẫu: Chu kỳ 12 tuần');
  const two = card('Chu kỳ hai');
  expect(rowsOf(one)).toHaveLength(13);
  expect(rowsOf(two)).toHaveLength(13);
  expect(within(rowsOf(two)[2]!).getByText('Việc tuần hai')).toBeInTheDocument();
  expect(within(one).queryByText('Việc tuần hai')).toBeNull();
  expect(within(two).queryByText('Mẫu: Làm việc sâu')).toBeNull();
  expect(within(rowsOf(two)[2]!).getByRole('link', { name: /Mở tuần/ })).toHaveAttribute(
    'href',
    '#/plan/week/c2/3',
  );
});

test('FR-CYC-01 chu kỳ sắp tới và đã đóng giữ hàng liên kết cũ, không có danh sách tuần', async () => {
  await open(async (ctx) => {
    const demo = ctx.store.get<Cycle>('cycles', 'demo-cycle')!;
    await ctx.store.put<Cycle>('cycles', {
      ...demo,
      id: 'up',
      name: 'Sắp tới',
      start: '2026-09-07',
    });
    await ctx.store.put<Cycle>('cycles', {
      ...demo,
      id: 'old',
      name: 'Đã đóng',
      start: '2025-01-06',
      closedAt: '2025-05-01T00:00:00.000Z',
    });
  });
  expect(screen.getByRole('link', { name: /Sắp tới/ })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Đã đóng/ })).toBeInTheDocument();
  expect(screen.getAllByRole('list', { name: 'Tóm tắt từng tuần' })).toHaveLength(1);
});

test('FR-CYC-01 tuần có điểm mà không có việc tuần: có nhãn điểm, không có chữ «Chưa có việc tuần.»', async () => {
  await open(async (ctx) => {
    const dt = ctx.store.get<DayTask>('dayTasks', 'demo-dt-1')!;
    await ctx.store.put<DayTask>('dayTasks', {
      ...dt,
      id: 'early',
      date: '2026-06-09',
      percent: 100,
    });
  });
  const row = rowsOf(card('Mẫu: Chu kỳ 12 tuần'))[1]!;
  expect(row.querySelectorAll('.score-chips > li')).toHaveLength(2);
  expect(within(row).queryByText(/Chưa có việc tuần/)).toBeNull();
});

test('FR-CYC-01 tuần có việc tuần mà chưa có điểm: có việc, không có nhãn điểm', async () => {
  await open(async (ctx) => {
    const wt = ctx.store.get<WeekTask>('weekTasks', 'demo-wt-w1')!;
    await ctx.store.put<WeekTask>('weekTasks', {
      ...wt,
      id: 'wt5',
      week: 5,
      name: 'Việc tuần năm',
      steps: [],
    });
  });
  const row = rowsOf(card('Mẫu: Chu kỳ 12 tuần'))[4]!;
  expect(within(row).getByText('Việc tuần năm')).toBeInTheDocument();
  expect(row.querySelectorAll('.score-chips')).toHaveLength(0);
  expect(within(row).queryByText(/Chưa có việc tuần/)).toBeNull();
});

test('FR-WEEK-03 việc tuần có bước: chỉ «xong» khi mọi bước xong, dù các việc ngày đã 100%', async () => {
  const rowText = () => {
    const row = rowsOf(card('Mẫu: Chu kỳ 12 tuần'))[2]!;
    const work = within(row).getByRole('region', { name: 'Công ty' });
    return within(work).getByText('Mẫu: Làm việc sâu').closest('li')!.textContent ?? '';
  };
  await open(async (ctx) => {
    const wt = ctx.store.all<WeekTask>('weekTasks').find((w) => w.name === 'Mẫu: Làm việc sâu')!;
    for (const d of ctx.store.all<DayTask>('dayTasks').filter((x) => x.weekTaskId === wt.id))
      await ctx.store.put<DayTask>('dayTasks', { ...d, percent: 100 });
  });
  expect(rowText()).toMatch(/chưa xong/);
});

test('FR-WEEK-03 việc tuần có bước: mọi bước xong thì «xong»', async () => {
  await open(async (ctx) => {
    const wt = ctx.store.all<WeekTask>('weekTasks').find((w) => w.name === 'Mẫu: Làm việc sâu')!;
    for (const st of ctx.store.all<Step>('steps').filter((x) => x.tacticId === wt.tacticId))
      await ctx.store.put<Step>('steps', { ...st, done: true });
  });
  const row = rowsOf(card('Mẫu: Chu kỳ 12 tuần'))[2]!;
  const work = within(row).getByRole('region', { name: 'Công ty' });
  const li = within(work).getByText('Mẫu: Làm việc sâu').closest('li')!;
  expect(li.textContent).toMatch(/xong/);
  expect(li.textContent).not.toMatch(/chưa xong/);
});

test('FR-CYC-01 liên kết mở tuần chỉ là biểu tượng ›, tên đầy đủ «Mở tuần n» cho trình đọc màn hình', async () => {
  await open();
  const row = rowsOf(card('Mẫu: Chu kỳ 12 tuần'))[1]!;
  const link = within(row).getByRole('link', { name: 'Mở tuần 2' });
  expect(link.textContent).toBe('›');
  expect(link).toHaveAttribute('href', '#/plan/week/demo-cycle/2');
});
