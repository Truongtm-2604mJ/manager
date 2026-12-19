import { render, screen, waitFor, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { navigate } from '../../../src/core/ui/router';
import type { DayTask, WeekTask } from '../../../src/plan/model/types';
import { saveDayTask } from '../../../src/plan/service/day';
import { loadSampleData } from '../../../src/plan/service/sample';
import { memoryServices } from '../../helpers/plan-app';

const now = () => new Date(2026, 5, 17, 9, 30); // thứ Tư 2026-06-17
const TOMORROW = '2026-06-18'; // thứ Năm

beforeEach(() => {
  lang.value = 'vi';
  location.hash = '#/plan/today';
  navigate('/plan/today');
});

async function open(path = '/plan/today') {
  const services = await memoryServices(now);
  await loadSampleData(services.ctx);
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  if (path !== '/plan/today') navigate(path);
  return services;
}

const dayTasks = (ctx: Awaited<ReturnType<typeof open>>['ctx'], date: string) =>
  ctx.store.all<DayTask>('dayTasks').filter((d) => d.date === date);

test('NFR-USE-01 lên kế hoạch 5 việc từ đề xuất trong ≤ 10 chạm', async () => {
  const { ctx } = await open();
  // Thêm một việc tuần để đủ 5 đề xuất vào thứ Năm.
  await ctx.store.put<WeekTask>('weekTasks', {
    id: 'demo-wt-extra',
    tacticId: 'demo-tactic-s2',
    week: 3,
    name: 'Mẫu: Việc thêm',
    desc: '',
    priority: 'low',
    steps: [],
    days: [4],
  });
  const click = vi.spyOn(userEvent, 'click');
  await userEvent.click(screen.getByRole('link', { name: 'Lên kế hoạch ngày mai' }));
  await screen.findByRole('heading', { name: 'Đề xuất' });
  expect(screen.getAllByRole('checkbox')).toHaveLength(5);
  await userEvent.click(screen.getByRole('button', { name: 'Lưu' }));
  expect(click.mock.calls.length).toBeLessThanOrEqual(10);
  expect(dayTasks(ctx, TOMORROW)).toHaveLength(5);
});

test('FR-DAY-02 đề xuất mặc định được chọn hết; bỏ chọn thì không lưu việc đó', async () => {
  const { ctx } = await open('/plan/day/2026-06-18/plan');
  const boxes = await screen.findAllByRole('checkbox');
  expect(boxes.every((b) => (b as HTMLInputElement).checked)).toBe(true);
  expect(boxes).toHaveLength(4);
  await userEvent.click(boxes[0]);
  await userEvent.click(screen.getByRole('button', { name: 'Lưu' }));
  expect(dayTasks(ctx, TOMORROW)).toHaveLength(3);
  // Việc đã lưu rời danh sách đề xuất; việc bỏ chọn còn lại.
  expect(screen.getAllByRole('checkbox')).toHaveLength(1);
});

test('FR-DAY-02 bấm Lưu hai lần không tạo việc trùng', async () => {
  const { ctx } = await open('/plan/day/2026-06-18/plan');
  await screen.findAllByRole('checkbox');
  await userEvent.dblClick(screen.getByRole('button', { name: 'Lưu' }));
  await waitFor(() => expect(dayTasks(ctx, TOMORROW)).toHaveLength(4));
  await new Promise((r) => setTimeout(r, 20));
  expect(dayTasks(ctx, TOMORROW)).toHaveLength(4);
});

async function fillForm(opts: { weekTask?: string; start?: string; end?: string }) {
  await userEvent.click(await screen.findByRole('button', { name: 'Thêm việc' }));
  if (opts.weekTask) {
    await userEvent.selectOptions(screen.getByLabelText('Việc tuần'), opts.weekTask);
  }
  for (const [label, v] of [
    ['Bắt đầu', opts.start],
    ['Kết thúc', opts.end],
  ] as const) {
    if (!v) continue;
    const el = screen.getByLabelText(label) as HTMLInputElement;
    await userEvent.clear(el);
    await userEvent.type(el, v);
  }
}

test('FR-DAY-01 thêm tay bắt buộc chọn nhiệm vụ tuần; giờ kết thúc trước giờ bắt đầu thì báo lỗi dễ hiểu', async () => {
  const { ctx } = await open('/plan/day/2026-06-18/plan');
  await fillForm({});
  const form = document.querySelector('.task-form') as HTMLElement;
  await userEvent.click(within(form).getByRole('button', { name: 'Lưu' }));
  expect(await within(form).findByRole('alert')).toHaveTextContent('Hãy chọn việc tuần');
  expect(dayTasks(ctx, TOMORROW)).toHaveLength(0);

  await userEvent.selectOptions(within(form).getByLabelText('Việc tuần'), 'demo-wt-s1');
  const end = within(form).getByLabelText('Kết thúc');
  await userEvent.clear(end);
  await userEvent.type(end, '08:00');
  await userEvent.click(within(form).getByRole('button', { name: 'Lưu' }));
  expect(await within(form).findByRole('alert')).toHaveTextContent('Giờ kết thúc phải sau');
  expect(dayTasks(ctx, TOMORROW)).toHaveLength(0);
});

test('FR-DAY-01 việc Công việc vào ngày không làm việc hoặc ngoài tuần thì hỏi xác nhận, đồng ý thì lưu', async () => {
  // 2026-06-20 là thứ Bảy: ngày không làm việc.
  const { ctx } = await open('/plan/day/2026-06-20/plan');
  await fillForm({ weekTask: 'demo-wt-w1' });
  await userEvent.click(
    within(document.querySelector('.task-form') as HTMLElement).getByRole('button', {
      name: 'Lưu',
    }),
  );
  expect(await screen.findByText(/ngày không làm việc/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Giữ' }));
  expect(dayTasks(ctx, '2026-06-20')).toHaveLength(1);

  // Hoàn tác thì việc bị bỏ.
  await fillForm({ weekTask: 'demo-wt-w1', start: '14:00', end: '15:00' });
  const forms = document.querySelectorAll('.task-form');
  await userEvent.click(
    within(forms[forms.length - 1] as HTMLElement).getByRole('button', { name: 'Lưu' }),
  );
  expect(dayTasks(ctx, '2026-06-20')).toHaveLength(2);
  await userEvent.click(await screen.findByRole('button', { name: 'Hoàn tác' }));
  expect(dayTasks(ctx, '2026-06-20')).toHaveLength(1);
});

test('FR-DAY-01 chuyển Hôm nay / Ngày mai; ngày khác qua ô ngày', async () => {
  await open('/plan/day/2026-06-18/plan');
  const tomorrow = await screen.findByRole('button', { name: 'Ngày mai' });
  expect(tomorrow).toHaveAttribute('aria-pressed', 'true');
  await userEvent.click(screen.getByRole('button', { name: 'Hôm nay' }));
  expect(location.hash).toBe('#/plan/day/2026-06-17/plan');
  expect(screen.getByRole('button', { name: 'Hôm nay' })).toHaveAttribute('aria-pressed', 'true');
  const date = screen.getByLabelText('Ngày khác') as HTMLInputElement;
  await userEvent.clear(date);
  await userEvent.type(date, '2026-06-19');
  await userEvent.tab();
  await waitFor(() => expect(location.hash).toBe('#/plan/day/2026-06-19/plan'));
});

test('FR-DAY-01 việc đã có của ngày đó hiện dưới đề xuất, sửa và xóa được', async () => {
  const { ctx } = await open('/plan/day/2026-06-17/plan');
  await screen.findByRole('heading', { name: 'Đã lên kế hoạch' });
  const list = screen.getByRole('list', { name: 'Đã lên kế hoạch' });
  expect(within(list).getAllByRole('listitem')).toHaveLength(2);

  expect(within(list).queryByRole('button', { name: 'Sửa' })).toBeNull();
  expect(within(list).queryByRole('button', { name: 'Xóa' })).toBeNull();
  await userEvent.click(within(list).getAllByRole('button', { name: /^Mẫu: / })[0]);
  const end = within(list).getByLabelText('Kết thúc');
  await userEvent.clear(end);
  await userEvent.type(end, '11:00');
  await userEvent.click(within(list).getByRole('button', { name: 'Lưu' }));
  await waitFor(() => expect(ctx.store.get<DayTask>('dayTasks', 'demo-dt-1')?.end).toBe('11:00'));

  await userEvent.click(within(list).getAllByRole('button', { name: /^Mẫu: / })[0]);
  await userEvent.click(within(list).getByRole('button', { name: 'Xóa' }));
  expect(ctx.store.get('dayTasks', 'demo-dt-1')).toBeDefined();
  await userEvent.click(within(list).getByRole('button', { name: 'Xóa việc này' }));
  await waitFor(() => expect(ctx.store.get('dayTasks', 'demo-dt-1')).toBeUndefined());
  void saveDayTask;
});

test('NFR-USE-03 vùng chạm: cả dòng đề xuất là nhãn, ô chọn việc tuần và ưu tiên nằm trong .field (min-height 44px ở CSS)', async () => {
  await open('/plan/day/2026-06-18/plan');
  const box = (await screen.findAllByRole('checkbox'))[0];
  expect(box.closest('label')).toHaveClass('suggestion');
  expect(box.closest('ul')).toHaveClass('suggestions');
  await userEvent.click(screen.getByRole('button', { name: 'Thêm việc' }));
  for (const name of ['Việc tuần', 'Ưu tiên']) {
    expect(screen.getByLabelText(name).closest('label')).toHaveClass('field');
  }
  const css = (await import('node:fs')).readFileSync('src/styles.css', 'utf8');
  expect(css).toMatch(/\.field select,[\s\S]*?min-height: 44px/);
  expect(css).toMatch(/\.suggestion \{[^}]*min-height: 44px/);
});

test('NFR-USE-03 nút rộng tối thiểu 44px (nút "Lưu" ngắn bị 41px trên Firefox)', async () => {
  const css = (await import('node:fs')).readFileSync('src/styles.css', 'utf8');
  expect(css).toMatch(/button,\s*\.bar-item \{[^}]*min-width: 44px/);
});
