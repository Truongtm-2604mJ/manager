import { act, render, screen, waitFor, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { navigate } from '../../../src/core/ui/router';
import { saveDayTask, rateDayTask } from '../../../src/plan/service/day';
import { loadSampleData } from '../../../src/plan/service/sample';
import { memoryServices } from '../../helpers/plan-app';

// 17/06/2026 là thứ Tư, tuần 3 của chu kỳ mẫu.
const at = () => new Date(2026, 5, 17, 9, 30);

beforeEach(() => {
  lang.value = 'vi';
  location.hash = '#/plan/today';
  navigate('/plan/today');
});

/** Đợi PlanApp đăng ký xong kho (useEffect chạy sau lần vẽ đầu); ghi quá sớm thì `version` chưa kịp đổi. */
const settled = () => act(() => new Promise<void>((r) => setTimeout(r, 300)));

async function open(sample = true) {
  const services = await memoryServices(at);
  if (sample) await loadSampleData(services.ctx);
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  return services;
}

const dayCard = () =>
  screen.getByText('Sơ đồ ngày', { selector: 'summary' }).closest('section') as HTMLElement;

test('FR-DAY-05 Sơ đồ ngày: ban đầu thu gọn (details đóng, tóm tắt "Sơ đồ ngày")', async () => {
  await open();
  const fold = screen.getByText('Sơ đồ ngày', { selector: 'summary' }).closest('details')!;
  expect(fold).not.toHaveAttribute('open');
  expect(within(dayCard()).queryByRole('heading', { name: 'Sơ đồ ngày' })).toBeNull();
});

test('FR-DAY-05 Sơ đồ ngày: mỗi việc và mỗi khối một hàng, nhãn kèm giờ, vạch bây giờ', async () => {
  await open();
  const card = dayCard();
  expect(card).toHaveClass('card');
  const bar = within(card).getByRole('button', { name: 'Mẫu: Làm việc sâu, 09:00–10:30' });
  expect(bar).toHaveClass('tl-bar', 'work');
  expect(within(card).getByRole('button', { name: 'Mẫu: Tập thể dục, 19:00–19:30' })).toHaveClass(
    'self',
  );
  const block = within(card).getByText('Strategic').closest('.tl-row') as HTMLElement;
  expect(within(block).getByText('14:00–16:00')).toBeInTheDocument();
  expect(block.querySelector('.tl-bar')).toHaveClass('block', 'block-purple');
  expect(within(block).queryByRole('button')).toBeNull();
  expect(card.querySelectorAll('.tl-row')).toHaveLength(3);
  expect(card.querySelector('.tl-now')).not.toBeNull();
  expect(within(card).getByText('Khối thời gian')).toBeInTheDocument();
  expect(within(card).queryByText('Viền đỏ: trùng giờ')).toBeNull();
});

test('FR-DAY-05 Sơ đồ ngày: ngày khác không có vạch bây giờ, ngày trống hiện lời báo', async () => {
  await open();
  await userEvent.click(screen.getByRole('button', { name: 'Ngày sau' }));
  const card = await waitFor(() => {
    const c = dayCard();
    expect(within(c).getByText('Ngày này chưa có việc hay khối thời gian nào.')).toBeTruthy();
    return c;
  });
  expect(card.querySelector('.tl-now')).toBeNull();
});

test('FR-DAY-04 FR-REV-01 Sơ đồ ngày: việc 100% có lớp done, việc trùng giờ có lớp clash và chú thích', async () => {
  const { ctx } = await open();
  await settled();
  await rateDayTask(ctx, 'demo-dt-1', 100);
  await saveDayTask(ctx, {
    weekTaskId: 'demo-wt-w1',
    date: '2026-06-17',
    start: '10:00',
    end: '11:00',
  });
  await act(async () => undefined);
  const card = dayCard();
  await waitFor(() => expect(dayCard().querySelectorAll('.tl-bar.clash')).toHaveLength(2));
  expect(within(card).getByRole('button', { name: 'Mẫu: Làm việc sâu, 09:00–10:30' })).toHaveClass(
    'done',
  );
  expect(within(card).getByText('Viền đỏ: trùng giờ')).toBeInTheDocument();
});

test('FR-DAY-05 Sơ đồ ngày: chạm thanh việc mở TaskSheet', async () => {
  await open();
  await userEvent.click(
    within(dayCard()).getByRole('button', { name: 'Mẫu: Làm việc sâu, 09:00–10:30' }),
  );
  expect(await screen.findByRole('dialog')).toBeInTheDocument();
});

test('FR-DAY-05 Sơ đồ ngày: ngoài mọi chu kỳ thì không hiện', async () => {
  await open(false);
  expect(screen.queryByText('Sơ đồ ngày', { selector: 'summary' })).toBeNull();
});

test('FR-DAY-05 Sơ đồ ngày: tên nhóm theo Cài đặt trong chú thích; tiếng Anh có tiêu đề riêng', async () => {
  lang.value = 'en';
  await open();
  const card = screen.getByText('Day timeline', { selector: 'summary' }).closest('section')!;
  expect(within(card).getByText('Time blocks')).toBeInTheDocument();
  expect(card.querySelector('.tl-legend')).not.toBeNull();
});

const weekCard = () =>
  screen.getByText('Sơ đồ tuần', { selector: 'summary' }).closest('details') as HTMLElement;

async function openWeek(path: string) {
  const s = await open();
  navigate(path);
  await screen.findByRole('heading', { name: /^Tuần/, level: 1 });
  return s;
}

test('FR-WEEK-05 Sơ đồ tuần: 7 cột, cột hôm nay, hàng nhiệm vụ tuần và khối', async () => {
  await openWeek('/plan/week');
  const card = weekCard();
  const head = card.querySelector('.tl-axis')!;
  expect(head.querySelectorAll('.tl-wk > span')).toHaveLength(7);
  expect(within(head as HTMLElement).getByText('T2')).toBeInTheDocument();
  expect(within(head as HTMLElement).getByText('CN')).toBeInTheDocument();
  expect(head.querySelectorAll('.tl-today')).toHaveLength(1);
  expect(head.querySelector('.tl-today')).toHaveTextContent('T4');
  const strategic = within(card).getByText('Strategic').closest('.tl-row') as HTMLElement;
  expect(strategic.querySelectorAll('.tl-bar.block-purple')).toHaveLength(2);
  const task = within(card).getAllByRole('button', { name: 'Mẫu: Làm việc sâu, 09:00–10:30' })[0];
  expect(task).toHaveClass('tl-bar');
  await userEvent.click(task);
  expect(await screen.findByRole('dialog')).toBeInTheDocument();
});

test('FR-WEEK-05 Sơ đồ tuần: hiện cả ở dạng lịch', async () => {
  await openWeek('/plan/week');
  await userEvent.click(screen.getByRole('button', { name: 'Lịch' }));
  expect(weekCard()).toBeInTheDocument();
});

test('FR-CYC-01 Sơ đồ tuần: tuần 13 không có nhiệm vụ thì hiện lời báo trống', async () => {
  await openWeek('/plan/week/demo-cycle/13');
  expect(
    within(weekCard()).getByText('Tuần này chưa có nhiệm vụ hay khối thời gian nào.'),
  ).toBeInTheDocument();
});

test('FR-DAY-05 Sơ đồ ngày: thanh sát mép phải (23:30–23:59) vẫn nằm trong khung 0–100%', async () => {
  const { ctx } = await open();
  await settled();
  await saveDayTask(ctx, {
    weekTaskId: 'demo-wt-w1',
    date: '2026-06-17',
    start: '23:30',
    end: '23:59',
  });
  const bar = await within(dayCard()).findByRole('button', { name: /23:30–23:59/ });
  const l = Number(bar.style.getPropertyValue('--l'));
  const w = Number(bar.style.getPropertyValue('--w'));
  expect(l).toBeGreaterThan(90);
  expect(l + w).toBeLessThanOrEqual(100);
  // Nút lùi trái bằng CSS (min(..., 100% - 44px)); ở đây chỉ chắc phần trăm thô không vượt khung.
  expect(parseFloat(bar.style.left)).toBeCloseTo(l, 3);
});
