import { render, screen, waitFor, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { navigate } from '../../../src/core/ui/router';
import type { Cycle, DayTask, Goal } from '../../../src/plan/model/types';
import { loadSampleData } from '../../../src/plan/service/sample';
import { weekTable } from '../../../src/plan/service/score';
import { memoryServices } from '../../helpers/plan-app';

let tick = 0;
const now = () => new Date(2026, 5, 17, 9, 30, 0, tick++ % 900); // thứ Tư 2026-06-17

beforeEach(() => {
  lang.value = 'vi';
  location.hash = '#/plan/today';
  navigate('/plan/today');
});

async function open(path: string, sample = true) {
  const services = await memoryServices(now);
  if (sample) await loadSampleData(services.ctx);
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  navigate(path);
  return services;
}

/** Mở biểu mẫu sửa chu kỳ (mặc định gập lại, mở bằng nút Sửa chu kỳ). */
async function openEdit() {
  await userEvent.click(await screen.findByRole('button', { name: 'Sửa chu kỳ' }));
}

const cycles = (ctx: Awaited<ReturnType<typeof open>>['ctx']) => ctx.store.all<Cycle>('cycles');

test('FR-CYC-01 tạo chu kỳ với ngày gợi ý, sửa được', async () => {
  const { ctx } = await open('/plan/cycles');
  await screen.findByRole('heading', { name: 'Đang chạy' });
  await userEvent.click(screen.getByRole('button', { name: 'Thêm chu kỳ' }));
  const start = screen.getByLabelText('Ngày bắt đầu') as HTMLInputElement;
  expect(start.value).toBe('2026-08-31'); // ngay sau chu kỳ mẫu, đúng đầu tuần
  await userEvent.type(screen.getByLabelText('Tên chu kỳ'), 'Quý 4');
  await userEvent.click(screen.getByRole('button', { name: 'Tạo chu kỳ' }));
  await screen.findByRole('heading', { name: 'Quý 4', level: 1 });
  const made = cycles(ctx).find((c) => c.name === 'Quý 4');
  expect(made).toMatchObject({ start: '2026-08-31', thresholdWork: null });
  expect(location.hash).toBe(`#/plan/cycle/${made!.id}`);

  // sửa tên, tầm nhìn, ngưỡng
  await userEvent.click(screen.getByRole('button', { name: 'Sửa chu kỳ' }));
  const name = screen.getByLabelText('Tên chu kỳ');
  await userEvent.clear(name);
  await userEvent.type(name, 'Quý 4 mới');
  await userEvent.type(screen.getByLabelText('Tầm nhìn'), 'Khỏe hơn');
  await userEvent.type(screen.getByLabelText(/Ngưỡng đạt .*Công ty.*/), '80');
  await userEvent.click(screen.getByRole('button', { name: 'Lưu' }));
  await waitFor(() =>
    expect(ctx.store.get<Cycle>('cycles', made!.id)).toMatchObject({
      name: 'Quý 4 mới',
      vision: 'Khỏe hơn',
      thresholdWork: 80,
    }),
  );
  // tên trùng báo lỗi dễ hiểu (lưu xong đã gập lại, mở lại để sửa)
  await openEdit();
  await userEvent.clear(screen.getByLabelText('Tên chu kỳ'));
  await userEvent.type(screen.getByLabelText('Tên chu kỳ'), 'Mẫu: Chu kỳ 12 tuần');
  await userEvent.click(screen.getByRole('button', { name: 'Lưu' }));
  expect((await screen.findByRole('alert')).textContent).toMatch(/trùng tên/);
});

test('FR-CYC-02 ngày không phải đầu tuần thì hỏi giữ hay lùi', async () => {
  const { ctx } = await open('/plan/cycles', false);
  await userEvent.click(await screen.findByRole('button', { name: 'Thêm chu kỳ' }));
  expect((screen.getByLabelText('Ngày bắt đầu') as HTMLInputElement).value).toBe('2026-06-17');
  await userEvent.type(screen.getByLabelText('Tên chu kỳ'), 'A');
  await userEvent.click(screen.getByRole('button', { name: 'Tạo chu kỳ' }));
  expect(await screen.findByRole('button', { name: 'Giữ ngày này' })).toBeTruthy();
  expect(cycles(ctx)).toHaveLength(0);
  await userEvent.click(screen.getByRole('button', { name: 'Lùi về đầu tuần' }));
  await waitFor(() => expect(cycles(ctx)).toHaveLength(1));
  expect(cycles(ctx)[0].start).toBe('2026-06-15');

  navigate('/plan/cycles');
  await userEvent.click(await screen.findByRole('button', { name: 'Thêm chu kỳ' }));
  const startInput = screen.getByLabelText('Ngày bắt đầu');
  await userEvent.clear(startInput);
  await userEvent.type(startInput, '2026-12-23');
  await userEvent.type(screen.getByLabelText('Tên chu kỳ'), 'B');
  await userEvent.click(screen.getByRole('button', { name: 'Tạo chu kỳ' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Giữ ngày này' }));
  await waitFor(() => expect(cycles(ctx)).toHaveLength(2));
  expect(cycles(ctx).find((c) => c.name === 'B')?.start).toBe('2026-12-23');
});

test('FR-CYC-03 đổi ngày bắt đầu báo số việc ngày bị ảnh hưởng và hỏi', async () => {
  const { ctx } = await open('/plan/cycle/demo-cycle');
  await screen.findByRole('heading', { name: /Mẫu/, level: 1 });
  await openEdit();
  const before = ctx.store.all<DayTask>('dayTasks').map((d) => [d.id, d.date] as const);
  expect(before.length).toBeGreaterThan(0);
  const input = document.querySelector('.start-change input[type="date"]') as HTMLInputElement;
  await userEvent.clear(input);
  await userEvent.type(input, '2026-06-08');
  await userEvent.click(screen.getByRole('button', { name: 'Đổi ngày bắt đầu' }));
  expect(screen.getByText(`Đổi ngày bắt đầu sẽ dời ${before.length} việc ngày theo.`)).toBeTruthy();
  expect(ctx.store.get<Cycle>('cycles', 'demo-cycle')?.start).toBe('2026-06-01'); // chưa đổi
  await userEvent.click(screen.getByRole('button', { name: 'Đổi ngày và dời việc' }));
  await waitFor(() =>
    expect(ctx.store.get<Cycle>('cycles', 'demo-cycle')?.start).toBe('2026-06-08'),
  );
  const [id, date] = before[0];
  const moved = ctx.store.get<DayTask>('dayTasks', id)!.date;
  expect(moved > date).toBe(true);
});

test('FR-CYC-04 xóa hai bước, hiện số mục, hoàn tác được', async () => {
  const { ctx } = await open('/plan/cycle/demo-cycle');
  expect(screen.queryByRole('button', { name: 'Xóa chu kỳ' })).toBeNull(); // chỉ có trong form sửa
  await openEdit();
  await userEvent.click(await screen.findByRole('button', { name: 'Xóa chu kỳ' }));
  const ask = screen.getByRole('group', { name: 'Xóa chu kỳ' });
  expect(ask.textContent).toMatch(/\d+ mục tiêu/);
  expect(ask.textContent).toMatch(/\d+ việc ngày/);
  expect(ctx.store.get<Cycle>('cycles', 'demo-cycle')).toBeTruthy(); // bước một chưa xóa
  await userEvent.click(within(ask).getByRole('button', { name: 'Hủy' }));
  expect(screen.queryByRole('group', { name: 'Xóa chu kỳ' })).toBeNull();
  expect(ctx.store.get<Cycle>('cycles', 'demo-cycle')).toBeTruthy(); // Hủy không xóa
  await userEvent.click(screen.getByRole('button', { name: 'Xóa chu kỳ' }));
  await userEvent.click(
    within(screen.getByRole('group', { name: 'Xóa chu kỳ' })).getByRole('button', {
      name: 'Xóa hẳn chu kỳ',
    }),
  );
  await waitFor(() => expect(ctx.store.get<Cycle>('cycles', 'demo-cycle')).toBeUndefined());
  expect(ctx.store.all<DayTask>('dayTasks')).toHaveLength(0);
  await userEvent.click(await screen.findByRole('button', { name: 'Hoàn tác' }));
  await waitFor(() => expect(ctx.store.get<Cycle>('cycles', 'demo-cycle')).toBeTruthy());
  expect(ctx.store.all<DayTask>('dayTasks').length).toBeGreaterThan(0);
  await screen.findByRole('button', { name: 'Kết thúc chu kỳ' });
});

test('FR-CYC-06 chu kỳ đã kết thúc chỉ xem; mở lại thì sửa được', async () => {
  const { ctx } = await open('/plan/cycle/demo-cycle');
  await userEvent.click(await screen.findByRole('button', { name: 'Kết thúc chu kỳ' }));
  await screen.findByText(/chỉ xem được/);
  expect(ctx.store.get<Cycle>('cycles', 'demo-cycle')?.closedAt).toBeTruthy();
  expect(document.querySelectorAll('input, textarea')).toHaveLength(0);
  for (const name of ['Lưu', 'Sửa chu kỳ', 'Đổi ngày bắt đầu', 'Xóa chu kỳ', 'Kết thúc chu kỳ'])
    expect(screen.queryByRole('button', { name })).toBeNull();
  expect(screen.getAllByText('Đã kết thúc', { exact: false }).length).toBeGreaterThan(0);
  await userEvent.click(screen.getByRole('button', { name: 'Mở lại' }));
  await openEdit();
  await screen.findByLabelText('Tên chu kỳ');
  expect(ctx.store.get<Cycle>('cycles', 'demo-cycle')?.closedAt).toBeUndefined();
  expect(screen.getByRole('button', { name: 'Lưu' })).toBeTruthy();
});

test('FR-STAT-02 trang chu kỳ chỉ còn lưới điểm: không có bảng, sơ đồ 12 tuần gập lại', async () => {
  const { ctx } = await open('/plan/cycle/demo-cycle');
  const grid = await screen.findByRole('group', { name: 'Điểm từng tuần theo nhóm' });
  expect(document.querySelector('table')).toBeNull();
  const cells = within(grid).getAllByRole('link');
  expect(cells).toHaveLength(13);
  const data = weekTable(ctx, 'demo-cycle');
  let measured = 0;
  data.forEach((row, i) => {
    const expected = (['work', 'self'] as const).filter((g) => row[g].value !== null);
    expect(cells[i].querySelectorAll('[role="meter"]')).toHaveLength(expected.length);
    expected.forEach((g) => {
      measured++;
      const meter = cells[i].querySelector(`.pg-band.g-${g}[role="meter"]`) as HTMLElement;
      expect(meter.getAttribute('aria-valuenow')).toBe(String(Math.round(row[g].value!)));
      expect((meter.querySelector('.cap-tick') as HTMLElement).style.left).toBe(
        `${row[g].threshold}%`,
      );
    });
  });
  expect(measured).toBeGreaterThan(0);
  const summary = screen.getByText('Sơ đồ 12 tuần', { selector: 'summary' });
  const fold = summary.parentElement as HTMLDetailsElement;
  expect(fold.tagName).toBe('DETAILS');
  expect(fold.open).toBe(false);
  expect(fold.querySelector('.timeline-card')).toBeTruthy();
});

test('FR-CYC-02 đổi ngày bắt đầu sang ngày giữa tuần thì hỏi giữ hay lùi, rồi mới hỏi số việc', async () => {
  const { ctx } = await open('/plan/cycle/demo-cycle');
  await openEdit();
  const input =
    (await screen.findByRole('heading', { level: 1 })) &&
    (document.querySelector('.start-change input[type="date"]') as HTMLInputElement);
  await userEvent.clear(input);
  await userEvent.type(input, '2026-06-10'); // thứ Tư
  await userEvent.click(screen.getByRole('button', { name: 'Đổi ngày bắt đầu' }));
  expect(screen.queryByText(/sẽ dời/)).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Lùi về đầu tuần' }));
  expect(screen.getByText(/sẽ dời \d+ việc ngày/)).toBeTruthy();
  await userEvent.click(screen.getByRole('button', { name: 'Đổi ngày và dời việc' }));
  await waitFor(() =>
    expect(ctx.store.get<Cycle>('cycles', 'demo-cycle')?.start).toBe('2026-06-08'),
  );
});

test('FR-CYC-02 đổi ngày bắt đầu: giữ ngày giữa tuần được; hủy ở bước xác nhận không đổi gì', async () => {
  const { ctx } = await open('/plan/cycle/demo-cycle');
  await openEdit();
  const before = JSON.stringify(ctx.store.all<DayTask>('dayTasks'));
  const input =
    (await screen.findAllByRole('heading')) &&
    (document.querySelector('.start-change input[type="date"]') as HTMLInputElement);
  await userEvent.clear(input);
  await userEvent.type(input, '2026-06-10');
  await userEvent.click(screen.getByRole('button', { name: 'Đổi ngày bắt đầu' }));
  await userEvent.click(screen.getByRole('button', { name: 'Giữ ngày này' }));
  await userEvent.click(screen.getByRole('button', { name: 'Hủy' }));
  expect(ctx.store.get<Cycle>('cycles', 'demo-cycle')?.start).toBe('2026-06-01');
  expect(JSON.stringify(ctx.store.all<DayTask>('dayTasks'))).toBe(before);
});

test('FR-CYC-01 ngưỡng sai không lưu; trống đặt lại về mặc định', async () => {
  const { ctx } = await open('/plan/cycle/demo-cycle');
  await openEdit();
  const field = await screen.findByLabelText(/Ngưỡng đạt .*Công ty/);
  for (const bad of ['abc', '150', '0x10', '1e1', '-5']) {
    await userEvent.clear(field);
    await userEvent.type(field, bad);
    await userEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/từ 0 đến 100/);
    expect(ctx.store.get<Cycle>('cycles', 'demo-cycle')?.thresholdWork).toBeNull();
  }
  await userEvent.clear(field);
  await userEvent.type(field, '75,5');
  await userEvent.click(screen.getByRole('button', { name: 'Lưu' }));
  await waitFor(() =>
    expect(ctx.store.get<Cycle>('cycles', 'demo-cycle')?.thresholdWork).toBe(75.5),
  );
  await openEdit();
  await userEvent.clear(screen.getByLabelText(/Ngưỡng đạt .*Công ty/));
  await userEvent.click(screen.getByRole('button', { name: 'Lưu' }));
  await waitFor(() =>
    expect(ctx.store.get<Cycle>('cycles', 'demo-cycle')?.thresholdWork).toBeNull(),
  );
});

test('đầu trang chu kỳ gọn: không dòng ngưỡng, biểu mẫu mở bằng Sửa chu kỳ, lưu thì gập lại', async () => {
  const { ctx } = await open('/plan/cycle/demo-cycle');
  const edit = await screen.findByRole('button', { name: 'Sửa chu kỳ' });
  expect(edit.getAttribute('aria-expanded')).toBe('false');
  expect(screen.queryByLabelText('Tên chu kỳ')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Đổi ngày bắt đầu' })).toBeNull();
  const section = document.querySelector('section.cycle') as HTMLElement;
  expect(within(section).queryByText(/^Ngưỡng đạt: /)).toBeNull();
  await userEvent.click(edit);
  expect(edit.getAttribute('aria-expanded')).toBe('true');
  const name = screen.getByLabelText('Tên chu kỳ');
  expect(screen.getByRole('button', { name: 'Đổi ngày bắt đầu' })).toBeTruthy();
  await userEvent.clear(screen.getByLabelText('Tầm nhìn'));
  await userEvent.type(screen.getByLabelText('Tầm nhìn'), 'Khỏe hơn');
  await userEvent.click(screen.getByRole('button', { name: 'Lưu' }));
  await waitFor(() =>
    expect(ctx.store.get<Cycle>('cycles', 'demo-cycle')?.vision).toBe('Khỏe hơn'),
  );
  await waitFor(() => expect(screen.queryByLabelText('Tên chu kỳ')).toBeNull());
  expect(name.isConnected).toBe(false);
  expect(within(section).getByText('Khỏe hơn')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Sửa chu kỳ' }).getAttribute('aria-expanded')).toBe(
    'false',
  );
});

test('chu kỳ đã đóng không có nút Sửa chu kỳ và không có dòng ngưỡng', async () => {
  await open('/plan/cycle/demo-cycle');
  await userEvent.click(await screen.findByRole('button', { name: 'Kết thúc chu kỳ' }));
  await screen.findByText(/chỉ xem được/);
  expect(screen.queryByRole('button', { name: 'Sửa chu kỳ' })).toBeNull();
  const section = document.querySelector('section.cycle') as HTMLElement;
  expect(within(section).queryByText(/^Ngưỡng đạt: /)).toBeNull();
});

test('FR-CYC-01 nút thêm chu kỳ là dấu ＋ gọn, cùng hàng với tiêu đề, ẩn khi đang mở biểu mẫu', async () => {
  await open('/plan/cycles');
  const h1 = await screen.findByRole('heading', { level: 1, name: 'Các chu kỳ 12 tuần' });
  const head = h1.parentElement!;
  expect(head).toHaveClass('screen-head');
  const add = within(head).getByRole('button', { name: 'Thêm chu kỳ' });
  expect(add.textContent).toBe('＋');
  await userEvent.click(add);
  expect(within(head).queryByRole('button', { name: 'Thêm chu kỳ' })).toBeNull();
  expect(screen.getByLabelText('Tên chu kỳ')).toBeInTheDocument();
});

test('trang chu kỳ gọn: ✏️ cùng hàng tên, ＋ theo nhóm mở form đúng nhóm, không còn nút chữ cũ', async () => {
  const { ctx } = await open('/plan/cycle/demo-cycle');
  const edit = await screen.findByRole('button', { name: 'Sửa chu kỳ' });
  expect(edit.textContent).toBe('✏️');
  const head = screen.getByRole('heading', { level: 1 }).parentElement as HTMLElement;
  expect(within(head).getByRole('button', { name: 'Sửa chu kỳ' })).toBe(edit);
  expect(screen.queryByRole('button', { name: 'Thêm mục tiêu' })).toBeNull();
  const self = screen.getByRole('region', { name: 'Cá nhân' });
  const add = within(self).getByRole('button', { name: 'Thêm mục tiêu Cá nhân' });
  expect(add.textContent).toBe('＋');
  expect(
    within(screen.getByRole('region', { name: 'Công ty' })).getByRole('button', {
      name: 'Thêm mục tiêu Công ty',
    }),
  ).toBeTruthy();
  await userEvent.click(add);
  await userEvent.type(screen.getByLabelText('Tên mục tiêu'), 'Mục tiêu cá nhân mới');
  await userEvent.click(screen.getByRole('button', { name: 'Tạo mục tiêu' }));
  await screen.findByRole('heading', { name: 'Mục tiêu cá nhân mới', level: 1 });
  const made = ctx.store.all<Goal>('goals').find((g) => g.name === 'Mục tiêu cá nhân mới');
  expect(made?.group).toBe('self');
});
