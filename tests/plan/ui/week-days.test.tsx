import { render, screen, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { navigate } from '../../../src/core/ui/router';
import type { DayTask } from '../../../src/plan/model/types';
import { loadSampleData } from '../../../src/plan/service/sample';
import { resetWeekDay } from '../../../src/plan/ui/week/WeekDays';
import { memoryServices } from '../../helpers/plan-app';

// 17/6/2026 là thứ Tư; tuần 3 của chu kỳ mẫu chạy 15/6–21/6.
const now = () => new Date(2026, 5, 17, 9, 30);

beforeEach(() => {
  lang.value = 'vi';
  resetWeekDay();
  location.hash = '#/plan/today';
  navigate('/plan/today');
});

async function open(path = '/plan/week') {
  const services = await memoryServices(now);
  await loadSampleData(services.ctx);
  const thursday = services.ctx.store.get<DayTask>('dayTasks', 'demo-dt-1')!;
  await services.ctx.store.put<DayTask>('dayTasks', {
    ...thursday,
    id: 'thu-dt',
    date: '2026-06-18',
    start: '13:00',
    end: '14:00',
  });
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  navigate(path);
  await screen.findByRole('heading', { name: /^(Tuần|Week)/, level: 1 });
  return services;
}

const strip = () => screen.getByRole('group', { name: 'Điểm từng ngày trong tuần' });
const cell = (name: RegExp) => within(strip()).getByRole('button', { name });
const dayPanel = () => strip().closest('section')!.querySelector<HTMLElement>('.day-panel');
const listRegion = () => dayPanel()!;

const dayHeading = dayPanel;

test('FR-WEEK-05 dải 7 ngày: 7 ô nút, mặc định không chọn ngày nào, chưa có bảng ngày, có gợi ý', async () => {
  await open();
  const cells = within(strip()).getAllByRole('button');
  expect(cells).toHaveLength(7);
  expect(cells.filter((c) => c.getAttribute('aria-pressed') === 'true')).toHaveLength(0);
  expect(dayHeading()).toBeNull();
  expect(
    within(strip().closest('section')!).getByText('Chạm một ngày để xem việc của ngày đó.'),
  ).toBeInTheDocument();
});

test('FR-WEEK-05 chạm ô hôm nay: bảng ngày hiện ngay trong thẻ đầu tuần, gợi ý ẩn, danh sách chỉ có ngày đó', async () => {
  await open();
  await userEvent.click(cell(/^Thứ Tư/));
  expect(cell(/^Thứ Tư/)).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByText('Chạm một ngày để xem việc của ngày đó.')).toBeNull();
  const list = within(listRegion());
  expect(list.getByRole('heading', { level: 3, name: 'Thứ Tư, 17/6' })).toBeInTheDocument();
  expect(list.getByText('09:00–10:30')).toBeInTheDocument();
  expect(list.queryByText('13:00–14:00')).toBeNull();
});

test('FR-WEEK-05 chạm lại ô đang chọn thì đóng bảng và gợi ý quay lại', async () => {
  await open();
  await userEvent.click(cell(/^Thứ Năm/));
  expect(dayHeading()).not.toBeNull();
  expect(screen.queryByRole('heading', { level: 2, name: 'Theo ngày' })).toBeNull();
  await userEvent.click(cell(/^Thứ Năm/));
  expect(cell(/^Thứ Năm/)).toHaveAttribute('aria-pressed', 'false');
  expect(dayHeading()).toBeNull();
  expect(
    within(strip().closest('section')!).getByText('Chạm một ngày để xem việc của ngày đó.'),
  ).toBeInTheDocument();
});

test('FR-WEEK-05 chạm T5: danh sách chỉ còn việc thứ Năm và có liên kết mở ngày trên Hôm nay', async () => {
  await open();
  await userEvent.click(cell(/^Thứ Năm/));
  expect(cell(/^Thứ Năm/)).toHaveAttribute('aria-pressed', 'true');
  expect(cell(/^Thứ Tư/)).toHaveAttribute('aria-pressed', 'false');
  const list = within(listRegion());
  expect(list.getByRole('heading', { level: 3, name: 'Thứ Năm, 18/6' })).toBeInTheDocument();
  expect(list.getByText('13:00–14:00')).toBeInTheDocument();
  expect(list.queryByText('09:00–10:30')).toBeNull();
  expect(list.getByRole('link', { name: 'Mở ngày này ›' })).toHaveAttribute(
    'href',
    '#/plan/today/2026-06-18',
  );
});

test('FR-WEEK-05 ngày không có việc hiện lời báo trống', async () => {
  await open();
  await userEvent.click(cell(/^Thứ Bảy/));
  expect(within(listRegion()).getByText('Chưa có việc ngày.')).toBeInTheDocument();
});

test('FR-WEEK-05 sang tuần trước vẫn giữ ngày đã chọn', async () => {
  await open();
  await userEvent.click(cell(/^Thứ Năm/));
  await userEvent.click(screen.getByRole('button', { name: 'Tuần trước' }));
  await screen.findByText(/Tuần 2\/12/);
  expect(cell(/^Thứ Năm/)).toHaveAttribute('aria-pressed', 'true');
  expect(
    within(listRegion()).getByRole('heading', { level: 3, name: 'Thứ Năm, 11/6' }),
  ).toBeInTheDocument();
});

test('FR-WEEK-05 đổi tuần khi chưa chọn ngày thì bảng vẫn đóng', async () => {
  await open();
  await userEvent.click(screen.getByRole('button', { name: 'Tuần trước' }));
  await screen.findByText(/Tuần 2\/12/);
  expect(within(strip()).getAllByRole('button')).toHaveLength(7);
  expect(dayHeading()).toBeNull();
  expect(
    within(strip().closest('section')!).getByText('Chạm một ngày để xem việc của ngày đó.'),
  ).toBeInTheDocument();
});

test('FR-CYC-01 tuần 13 vẫn có dải ngày hoạt động', async () => {
  await open('/plan/week/demo-cycle/13');
  expect(within(strip()).getAllByRole('button')).toHaveLength(7);
  await userEvent.click(cell(/^Thứ Ba/));
  expect(cell(/^Thứ Ba/)).toHaveAttribute('aria-pressed', 'true');
  expect(within(listRegion()).getByRole('link', { name: 'Mở ngày này ›' })).toHaveAttribute(
    'href',
    '#/plan/today/2026-08-25',
  );
});

test('FR-WEEK-05 tên truy cập ô ngày có điểm nhóm; ngày không làm việc làm mờ dòng Công ty', async () => {
  const { ctx } = await open();
  const base = ctx.store.get<DayTask>('dayTasks', 'demo-dt-1')!;
  await ctx.store.put<DayTask>('dayTasks', { ...base, id: 'sat-dt', date: '2026-06-20' });
  const t3 = cell(/^Thứ Ba/);
  expect(t3.getAttribute('aria-label')).toMatch(/^Thứ Ba, 16\/6: Công ty 100%, Đạt/);
  expect(cell(/^Thứ Tư/).getAttribute('aria-label')).not.toMatch(/Đạt|Chưa đạt/);
  expect(t3.querySelector('.pg-band.g-work')).not.toHaveClass('pg-muted');
  const sat = await screen.findByRole('button', { name: /^Thứ Bảy, 20\/6: Công ty/ });
  expect(sat.querySelector('.pg-band.g-work')).toHaveClass('pg-muted');
});

test('FR-WEEK-05 sơ đồ tuần nằm trong details đóng, tóm tắt "Sơ đồ tuần"', async () => {
  await open();
  const summary = screen.getByText('Sơ đồ tuần', { selector: 'summary' });
  const fold = summary.closest('details')!;
  expect(fold).not.toHaveAttribute('open');
  expect(within(fold).queryByRole('heading', { name: 'Sơ đồ tuần' })).toBeNull();
});

test('FR-WEEK-05 tiếng Anh: liên kết Open this day ›', async () => {
  lang.value = 'en';
  await open();
  const pg = screen.getByRole('group', { name: 'Score for each day of the week' });
  expect(
    within(pg.closest('section')!).getByText('Tap a day to see its tasks.'),
  ).toBeInTheDocument();
  await userEvent.click(within(pg).getByRole('button', { name: /^Wednesday/ }));
  expect(screen.getByRole('link', { name: 'Open this day ›' })).toHaveAttribute(
    'href',
    '#/plan/today/2026-06-17',
  );
});
