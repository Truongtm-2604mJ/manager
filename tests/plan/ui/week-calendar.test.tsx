import { render, screen, waitFor, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { navigate } from '../../../src/core/ui/router';
import type { Block } from '../../../src/plan/model/types';
import { loadSampleData } from '../../../src/plan/service/sample';
import { memoryServices } from '../../helpers/plan-app';

const now = () => new Date(2026, 5, 17, 9, 30);

function mockMatchMedia(narrow: boolean) {
  window.matchMedia = ((q: string) => ({
    matches: narrow && q.includes('480'),
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  lang.value = 'vi';
  location.hash = '#/plan/today';
  navigate('/plan/today');
  mockMatchMedia(false);
});
afterEach(() => {
  // @ts-expect-error gỡ mock
  delete window.matchMedia;
});

async function open(path = '/plan/week') {
  const services = await memoryServices(now);
  await loadSampleData(services.ctx);
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  navigate(path);
  await screen.findByRole('heading', { name: /^Tuần/, level: 1 });
  return services;
}

test('FR-WEEK-04 tạo khối có màu, ngày, giờ; sao chép khối tuần trước', async () => {
  const user = userEvent.setup();
  const { ctx } = await open('/plan/week/demo-cycle/3');
  expect(screen.getByTestId('block-demo-block-1')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Thêm khối' }));
  await user.click(screen.getByRole('button', { name: 'Breakout' }));
  await user.clear(screen.getByLabelText('Từ giờ'));
  await user.type(screen.getByLabelText('Từ giờ'), '11:00');
  await user.clear(screen.getByLabelText('Đến giờ'));
  await user.type(screen.getByLabelText('Đến giờ'), '12:00');
  await user.click(screen.getByRole('button', { name: 'Lưu' }));
  await waitFor(() =>
    expect(ctx.store.all<Block>('blocks').some((b) => b.name === 'Breakout')).toBe(true),
  );
  const made = ctx.store.all<Block>('blocks').find((b) => b.name === 'Breakout')!;
  expect(await screen.findByTestId(`block-${made.id}`)).toHaveTextContent(/Breakout/);
  expect(made).toMatchObject({ color: 'orange', start: '11:00', end: '12:00', week: 3 });
  expect(made.days).toEqual([1, 2, 3, 4, 5]);

  // Lỗi: giờ kết thúc trước giờ bắt đầu.
  await user.click(screen.getByRole('button', { name: 'Thêm khối' }));
  await user.type(screen.getByLabelText('Tên khối'), 'X');
  await user.clear(screen.getByLabelText('Đến giờ'));
  await user.type(screen.getByLabelText('Đến giờ'), '08:00');
  await user.click(screen.getByRole('button', { name: 'Lưu' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(/Giờ kết thúc phải sau/);
  await user.click(screen.getByRole('button', { name: 'Hủy' }));

  // Tuần 4 trống; sao chép từ tuần 3.
  navigate('/plan/week/demo-cycle/4');
  await screen.findByText('Tuần này chưa có khối giờ.');
  await user.click(screen.getByRole('button', { name: 'Sao chép tuần trước' }));
  await screen.findByText('Đã sao chép 3 khối.');
  expect(ctx.store.all<Block>('blocks').filter((b) => b.week === 4)).toHaveLength(3);

  // Xóa có xác nhận.
  const first = screen.getAllByTestId(/^block-/)[0];
  await user.click(within(first).getByRole('button', { name: 'Xóa' }));
  await user.click(within(first).getByRole('button', { name: /^Xóa khối/ }));
  await screen.findAllByTestId(/^block-/);
  expect(ctx.store.all<Block>('blocks').filter((b) => b.week === 4)).toHaveLength(2);
});

test('FR-WEEK-05 lịch theo giờ đặt việc ngày và khối đúng giờ', async () => {
  const user = userEvent.setup();
  await open('/plan/week/demo-cycle/3');
  await user.click(screen.getByRole('button', { name: 'Lịch' }));
  expect(screen.getByRole('button', { name: 'Lịch' })).toHaveAttribute('aria-pressed', 'true');
  // 17/6/2026 (thứ tư): việc 09:00–10:30; khối Strategic 14:00–16:00 (thứ hai và thứ tư).
  const day = screen.getByTestId('cal-day-2026-06-17');
  const task = within(day).getByTestId('cal-task-demo-dt-1');
  expect(task).toHaveStyle({ top: '432px', height: '72px' });
  const block = within(day).getByTestId('cal-block-demo-block-1');
  expect(block).toHaveStyle({ top: '672px', height: '96px' });
  // Thứ sáu có khối Buffer, không có Strategic.
  const fri = screen.getByTestId('cal-day-2026-06-19');
  expect(within(fri).getByTestId('cal-block-demo-block-2')).toHaveStyle({ top: '768px' });
  expect(within(fri).queryByTestId('cal-block-demo-block-1')).toBeNull();
});

test('FR-WEEK-05 màn hẹp hiện một ngày, có nút ngày trước / sau', async () => {
  mockMatchMedia(true);
  const user = userEvent.setup();
  await open('/plan/week/demo-cycle/3');
  await user.click(screen.getByRole('button', { name: 'Lịch' }));
  expect(screen.getAllByTestId(/^cal-day-/)).toHaveLength(1);
  expect(screen.getByTestId('cal-day-2026-06-17')).toBeInTheDocument(); // hôm nay
  await user.click(screen.getByRole('button', { name: 'Ngày sau' }));
  expect(screen.getByTestId('cal-day-2026-06-18')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Ngày trước' }));
  await user.click(screen.getByRole('button', { name: 'Ngày trước' }));
  expect(screen.getByTestId('cal-day-2026-06-16')).toBeInTheDocument();
});

test('FR-WEEK-05 màn hẹp về đúng ngày khi đổi tuần', async () => {
  mockMatchMedia(true);
  const user = userEvent.setup();
  await open('/plan/week/demo-cycle/3');
  await user.click(screen.getByRole('button', { name: 'Lịch' }));
  await user.click(screen.getByRole('button', { name: 'Ngày sau' }));
  expect(screen.getByTestId('cal-day-2026-06-18')).toBeInTheDocument();
  navigate('/plan/week/demo-cycle/4');
  await screen.findByText(/Tuần 4\/12/);
  // Tuần 4 không có hôm nay: về thứ hai (22/6/2026).
  expect(screen.getAllByTestId(/^cal-day-/)).toHaveLength(1);
  expect(screen.getByTestId('cal-day-2026-06-22')).toBeInTheDocument();
});

test('FR-WEEK-05 khối 23:30–23:59 có chiều cao dương, không NaN', async () => {
  const { ctx } = await open('/plan/week/demo-cycle/3');
  const { saveBlock } = await import('../../../src/plan/service/block');
  const made = await saveBlock(ctx, {
    cycleId: 'demo-cycle',
    week: 3,
    name: 'Late',
    start: '23:30',
    end: '23:59',
    days: [3],
  });
  await userEvent.setup().click(await screen.findByRole('button', { name: 'Lịch' }));
  const el = screen.getByTestId(`cal-block-${made.id}`);
  const h = parseFloat(el.style.height);
  expect(h).toBeGreaterThan(0);
  expect(el.style.top).not.toMatch(/NaN/);
  expect(el.style.height).not.toMatch(/NaN/);
});

test('FR-WEEK-05 nút Danh sách / Lịch là biểu tượng ☰ / 📅, tên truy cập giữ chữ', async () => {
  await open('/plan/week/demo-cycle/3');
  const group = screen.getByRole('group', { name: 'Kiểu xem' });
  expect(within(group).getByRole('button', { name: 'Danh sách' }).textContent).toBe('☰');
  expect(within(group).getByRole('button', { name: 'Lịch' }).textContent).toBe('📅');
});

test('FR-WEEK-05 "Lên kế hoạch tuần" và ☰ / 📅 cùng một hàng', async () => {
  await open('/plan/week/demo-cycle/3');
  const group = screen.getByRole('group', { name: 'Kiểu xem' });
  const row = group.parentElement as HTMLElement;
  expect(row).toHaveClass('week-actions');
  expect(within(row).getByRole('button', { name: 'Lên kế hoạch tuần' })).toBeInTheDocument();
});
