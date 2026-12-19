import { AppError } from '../../../src/core/errors';
import { act, render, screen, waitFor, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { navigate } from '../../../src/core/ui/router';
import type { Cycle, DayTask } from '../../../src/plan/model/types';
import { loadSampleData } from '../../../src/plan/service/sample';
import { completeDayReview } from '../../../src/plan/service/review';
import { saveDayTask } from '../../../src/plan/service/day';
import { saveSettings } from '../../../src/plan/store';
import { dateLabel } from '../../../src/plan/ui/DateHeader';
import { chipDetail, chipShort } from '../../helpers/chips';
import { memoryServices } from '../../helpers/plan-app';

const at =
  (h: number, m = 0) =>
  () =>
    new Date(2026, 5, 17, h, m);

beforeEach(() => {
  lang.value = 'vi';
  location.hash = '#/plan/today';
  navigate('/plan/today');
});
afterEach(() => vi.useRealTimers());

async function open(now = at(9, 30), sample = true) {
  const services = await memoryServices(now);
  if (sample) await loadSampleData(services.ctx);
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  return services;
}

test('FR-DAY-05 Hôm nay liệt kê việc theo giờ, làm nổi bật việc đang đến giờ, hiện điểm ngày theo nhóm bằng tên trong Cài đặt', async () => {
  const services = await memoryServices(at(9, 30));
  const { ctx } = services;
  await loadSampleData(ctx);
  await saveSettings(ctx.store, { groupNames: { work: 'Nghề', self: 'Mình' } });
  render(<App services={Promise.resolve(services)} />);
  const items = await screen.findAllByRole('listitem');
  const rows = items.filter((i) => i.classList.contains('task-row'));
  expect(rows).toHaveLength(2);
  expect(rows[0]).toHaveTextContent('09:00');
  expect(rows[1]).toHaveTextContent('19:00');
  expect(rows[0]).toHaveClass('is-now');
  expect(rows[1]).not.toHaveClass('is-now');
  const score = screen.getByRole('group', { name: 'Điểm ngày' });
  const chips = within(score).getAllByRole('listitem');
  expect(chipShort(chips[0]!)).toMatch(/^Nghề /);
  expect(chipShort(chips[1]!)).toMatch(/^Mình /);
  expect(screen.getByText(/Tuần 3/)).toBeInTheDocument();
});

test('FR-DAY-05 việc xếp trong một khung mỗi nhóm, Công ty trước Cá nhân, mỗi khung theo giờ', async () => {
  const services = await memoryServices(at(9, 30));
  await loadSampleData(services.ctx);
  render(<App services={Promise.resolve(services)} />);
  const work = await screen.findByRole('region', { name: 'Công ty' });
  const self = screen.getByRole('region', { name: 'Cá nhân' });
  expect(work).toHaveClass('frame', 'g-work');
  expect(self).toHaveClass('frame', 'g-self');
  expect(work.compareDocumentPosition(self) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(within(work).getByRole('heading', { name: 'Công ty' })).toBeInTheDocument();
  expect(within(work).getByText('09:00–10:30')).toBeInTheDocument();
  expect(within(self).getByText('19:00–19:30')).toBeInTheDocument();
  expect(within(self).queryByText('09:00–10:30')).toBeNull();
});

test('NFR-USE-02 đánh giá một việc từ Hôm nay bằng 2 chạm', async () => {
  const { ctx } = await open();
  const click = vi.spyOn(userEvent, 'click');
  await userEvent.click(screen.getAllByRole('button', { name: /Đánh giá/ })[0]);
  await userEvent.click(screen.getByRole('button', { name: '75%' }));
  expect(click).toHaveBeenCalledTimes(2);
  const t = ctx.store.get<DayTask>('dayTasks', 'demo-dt-1');
  expect(t?.percent).toBe(75);
});

test('FR-REV-01 chỉ việc 100% tính là xong; nhóm không có việc hiện —', async () => {
  const { ctx } = await open();
  const score = screen.getByRole('group', { name: 'Điểm ngày' });
  // Nhóm Công việc có 1 việc, Bản thân có 1 việc; chưa việc nào xong.
  const detail = (i: number) => chipDetail(within(score).getAllByRole('listitem')[i]!);
  expect(within(score).getAllByRole('listitem')).toHaveLength(2);
  expect(detail(0)).toMatch(/0\/1/);
  expect(detail(1)).toMatch(/0\/1/);
  await userEvent.click(screen.getAllByRole('button', { name: /Đánh giá/ })[0]);
  await userEvent.click(screen.getByRole('button', { name: '75%' }));
  expect(detail(0)).toMatch(/0\/1/);
  expect(detail(1)).toMatch(/0\/1/);
  await userEvent.click(screen.getAllByRole('button', { name: /Đánh giá/ })[0]);
  await userEvent.click(screen.getByRole('button', { name: '100%' }));
  expect(detail(0)).toMatch(/1\/1/);
  expect(chipShort(within(score).getAllByRole('listitem')[0]!)).toMatch(/100% ✓$/);
  expect(within(score).getAllByRole('listitem')[0]).not.toHaveAttribute('aria-label');
  await ctx.store.trash('dayTasks', 'demo-dt-2');
  await act(async () => undefined);
  // Nhóm không có việc: «Tên —», không bao giờ «0% ✗».
  const none = within(score).getAllByRole('listitem')[1]!;
  expect(chipShort(none)).toMatch(/ —$/);
  expect(chipShort(none)).not.toMatch(/%|✗/);
});

test('FR-DAY-04 hai việc trùng giờ cùng có dấu cảnh báo', async () => {
  const { ctx } = await open();
  await saveDayTask(ctx, {
    weekTaskId: 'demo-wt-w1',
    date: '2026-06-17',
    start: '10:00',
    end: '11:00',
  });
  await waitFor(() =>
    expect(
      screen.getAllByRole('listitem').filter((i) => i.classList.contains('task-row')),
    ).toHaveLength(3),
  );
  const rows = screen.getAllByRole('listitem').filter((i) => i.classList.contains('task-row'));
  const marked = rows.filter((r) => within(r).queryByLabelText('Trùng giờ'));
  expect(marked).toHaveLength(2);
  expect(within(rows[2]).queryByLabelText('Trùng giờ')).toBeNull();
});

test('FR-DAY-03 dời việc sang ngày khác; việc 100% không có nút Dời', async () => {
  const { ctx } = await open();
  await userEvent.click(screen.getByRole('button', { name: 'Mẫu: Làm việc sâu' }));
  const sheet = screen.getByRole('dialog');
  await userEvent.clear(within(sheet).getByLabelText('Dời sang ngày'));
  await userEvent.type(within(sheet).getByLabelText('Dời sang ngày'), '2026-06-18');
  await userEvent.click(within(sheet).getByRole('button', { name: 'Dời' }));
  expect(ctx.store.get<DayTask>('dayTasks', 'demo-dt-1')?.date).toBe('2026-06-18');
  await act(async () => undefined);
  // Việc còn lại: đánh giá 100% rồi mở chi tiết.
  await userEvent.click(screen.getAllByRole('button', { name: /Đánh giá/ })[0]);
  await userEvent.click(screen.getByRole('button', { name: '100%' }));
  await userEvent.click(screen.getByRole('button', { name: 'Mẫu: Tập thể dục' }));
  expect(within(screen.getByRole('dialog')).queryByRole('button', { name: 'Dời' })).toBeNull();
});

test('NFR-USE-04 xóa việc hỏi xác nhận rồi mới xóa', async () => {
  const { ctx } = await open();
  await userEvent.click(screen.getByRole('button', { name: 'Mẫu: Làm việc sâu' }));
  const sheet = screen.getByRole('dialog');
  await userEvent.click(within(sheet).getByRole('button', { name: 'Xóa' }));
  expect(ctx.store.get('dayTasks', 'demo-dt-1')).toBeDefined();
  await userEvent.click(within(sheet).getByRole('button', { name: 'Hủy' }));
  expect(ctx.store.get('dayTasks', 'demo-dt-1')).toBeDefined();
  await userEvent.click(within(sheet).getByRole('button', { name: 'Xóa' }));
  await userEvent.click(within(sheet).getByRole('button', { name: 'Xóa việc này' }));
  expect(ctx.store.get('dayTasks', 'demo-dt-1')).toBeUndefined();
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('FR-DAY-05 có lối vào Lên kế hoạch ngày mai và Tổng kết ngày; đã tổng kết thì hiện Đã tổng kết', async () => {
  const { ctx } = await open();
  expect(screen.getByRole('link', { name: 'Lên kế hoạch ngày mai' })).toHaveAttribute(
    'href',
    '#/plan/day/2026-06-18/plan',
  );
  expect(screen.getByRole('link', { name: 'Tổng kết ngày' })).toHaveAttribute(
    'href',
    '#/plan/day/2026-06-17/review',
  );
  expect(screen.queryByText('Đã tổng kết')).toBeNull();
  await completeDayReview(ctx, '2026-06-17');
  expect(await screen.findByText('Đã tổng kết')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Tổng kết ngày' })).toBeNull();
});

test('FR-DAY-05 không có chu kỳ đang chạy thì giải thích và chỉ sang thẻ Chu kỳ', async () => {
  await open(at(9, 30), false);
  expect(screen.getByText(/chưa có chu kỳ đang chạy/i)).toBeInTheDocument();
  expect(screen.getByText(/thẻ Chu kỳ/i)).toBeInTheDocument();
});

test('FR-DAY-05 qua nửa đêm thì Hôm nay chuyển sang ngày mới', async () => {
  const services = await memoryServices();
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout'] });
  vi.setSystemTime(new Date(2026, 5, 17, 23, 59, 40));
  render(<App services={Promise.resolve(services)} />);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(screen.getByRole('link', { name: 'Tổng kết ngày' })).toHaveAttribute(
    'href',
    '#/plan/day/2026-06-17/review',
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(60_000);
  });
  expect(screen.getByRole('link', { name: 'Tổng kết ngày' })).toHaveAttribute(
    'href',
    '#/plan/day/2026-06-18/review',
  );
});

test('FR-DAY-05 việc ngày mất cha vẫn hiện, không lỗi', async () => {
  const { ctx } = await open();
  await ctx.store.put<DayTask>('dayTasks', {
    id: 'orphan',
    weekTaskId: 'khong-co',
    date: '2026-06-17',
    start: '12:00',
    end: '12:30',
    name: 'Việc mồ côi',
    desc: '',
    priority: 'low',
    percent: null,
    feedback: '',
  } as never);
  await act(async () => undefined);
  await userEvent.click(await screen.findByRole('button', { name: 'Việc mồ côi' }));
  expect(within(screen.getByRole('dialog')).getByText('Việc mồ côi')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).toBeNull();
});

test('NFR-USE-02 đánh giá lỗi thì hiện thông báo trong vùng cảnh báo, không lỗi chưa xử lý', async () => {
  const { ctx } = await open();
  vi.spyOn(ctx.store, 'put').mockRejectedValue(new AppError('storage.aborted'));
  await userEvent.click(screen.getAllByRole('button', { name: /Đánh giá/ })[0]);
  await userEvent.click(screen.getByRole('button', { name: '75%' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Không lưu được dữ liệu trên máy');
});

test('FR-DAY-05 Hôm nay ghi Tuần 13 · Tổng kết', async () => {
  let clock = at(9, 30);
  const services = await memoryServices(() => clock());
  await loadSampleData(services.ctx);
  clock = () => new Date(2026, 7, 26, 9, 30);
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  expect(await screen.findByText(/Tuần 13 · Tổng kết/)).toBeInTheDocument();
  expect(screen.queryByText(/Tuần 13\/12/)).toBeNull();
});

const h1 = () => screen.getByRole('heading', { level: 1 });

test('FR-DAY-05 đầu Hôm nay: h1 là thứ + ngày, dòng phụ ghi Hôm nay và tuần của chu kỳ', async () => {
  await open();
  expect(h1()).toHaveTextContent(dateLabel('2026-06-17', 'vi'));
  expect(h1()).toHaveTextContent('Thứ Tư, 17/06/2026');
  const sub = h1().parentElement!.querySelector('p')!;
  expect(sub).toHaveTextContent('Hôm nay · Tuần 3/12');
});

test('FR-DAY-05 bấm Ngày sau xem ngày mai (việc, điểm), có nút Về hôm nay để quay lại', async () => {
  const user = userEvent.setup();
  await open();
  await user.click(screen.getByRole('button', { name: 'Ngày sau' }));
  expect(h1()).toHaveTextContent(dateLabel('2026-06-18', 'vi'));
  expect(screen.getByRole('group', { name: 'Điểm ngày' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Lên kế hoạch ngày mai' })).toHaveAttribute(
    'href',
    '#/plan/day/2026-06-19/plan',
  );
  await user.click(screen.getByRole('button', { name: 'Về hôm nay' }));
  expect(h1()).toHaveTextContent(dateLabel('2026-06-17', 'vi'));
  expect(screen.queryByRole('button', { name: 'Về hôm nay' })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Ngày trước' }));
  expect(h1()).toHaveTextContent(dateLabel('2026-06-16', 'vi'));
});

test('Hôm nay mở theo ngày trong đường dẫn; ‹ › và Về hôm nay thay mục lịch sử', async () => {
  const user = userEvent.setup();
  location.hash = '#/plan/today/2026-06-16';
  navigate('/plan/today/2026-06-16');
  await open();
  expect(h1()).toHaveTextContent(dateLabel('2026-06-16', 'vi'));
  const nav = screen.getByRole('navigation', { name: 'Kế hoạch' });
  expect(within(nav).getByRole('link', { name: 'Hôm nay' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  const len = history.length;
  await user.click(screen.getByRole('button', { name: 'Ngày trước' }));
  expect(location.hash).toBe('#/plan/today/2026-06-15');
  expect(h1()).toHaveTextContent(dateLabel('2026-06-15', 'vi'));
  expect(history.length).toBe(len);
  await user.click(screen.getByRole('button', { name: 'Về hôm nay' }));
  expect(location.hash).toBe('#/plan/today');
  expect(h1()).toHaveTextContent(dateLabel('2026-06-17', 'vi'));
  expect(history.length).toBe(len);
});

test.each(['2026-02-30', 'abc'])('đường dẫn Hôm nay có ngày sai %s thì mở hôm nay', async (bad) => {
  location.hash = '#/plan/today/' + bad;
  navigate('/plan/today/' + bad);
  await open();
  expect(h1()).toHaveTextContent(dateLabel('2026-06-17', 'vi'));
});

test('FR-DAY-05 ngày ngoài mọi chu kỳ hoặc chưa có chu kỳ: đầu vẫn chạy, ghi Ngoài chu kỳ', async () => {
  const user = userEvent.setup();
  await open(at(9, 30), false);
  const sub = () => h1().parentElement!.querySelector('p')!;
  expect(sub()).toHaveTextContent('Hôm nay · Ngoài chu kỳ');
  await user.click(screen.getByRole('button', { name: 'Ngày sau' }));
  expect(sub()).toHaveTextContent('Về hôm nay · Ngoài chu kỳ');
});

test('FR-DAY-05 qua nửa đêm: đang xem hôm nay thì màn theo sang ngày mới', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  let clock = at(23, 59);
  const services = await memoryServices(() => clock());
  await loadSampleData(services.ctx);
  render(<App services={Promise.resolve(services)} />);
  await waitFor(() => expect(h1()).toHaveTextContent('17/06/2026'));
  clock = () => new Date(2026, 5, 18, 0, 1);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(31_000);
  });
  await waitFor(() => expect(h1()).toHaveTextContent('18/06/2026'));
  expect(h1().parentElement!.querySelector('p')).toHaveTextContent('Hôm nay');
});

test('FR-DAY-05 qua nửa đêm: đã chuyển sang ngày khác thì giữ nguyên ngày đó', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  let clock = at(23, 59);
  const services = await memoryServices(() => clock());
  await loadSampleData(services.ctx);
  render(<App services={Promise.resolve(services)} />);
  await waitFor(() => expect(h1()).toHaveTextContent('17/06/2026'));
  await act(async () => {
    screen.getByRole('button', { name: 'Ngày sau' }).click();
  });
  expect(h1()).toHaveTextContent('18/06/2026');
  clock = () => new Date(2026, 5, 19, 0, 1);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(31_000);
  });
  expect(h1()).toHaveTextContent('18/06/2026');
  expect(screen.getByRole('button', { name: 'Về hôm nay' })).toBeInTheDocument();
});

test('FR-CYC-05 hai chu kỳ chạy song song: Hôm nay ghi tên và tuần của từng chu kỳ', async () => {
  const services = await memoryServices(at(9, 30));
  const { ctx } = services;
  await loadSampleData(ctx);
  const demo = ctx.store.get<Cycle>('cycles', 'demo-cycle')!;
  await ctx.store.put<Cycle>('cycles', { ...demo, id: 'c2', name: 'Chu kỳ hai' });
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  const sub = h1().parentElement!.querySelector('p')!;
  expect(sub).toHaveTextContent(`Hôm nay · ${demo.name}: Tuần 3/12 · Chu kỳ hai: Tuần 3/12`);
});

test('Hôm nay: tên việc và nút đánh giá cùng một hàng (.task-main)', async () => {
  await open();
  const row = screen.getAllByRole('listitem').find((i) => i.classList.contains('task-row'))!;
  const name = within(row).getByRole('button', { name: /^Mẫu: / });
  const rate = within(row).getByRole('button', { name: /Đánh giá/ });
  expect(name.parentElement).toHaveClass('task-main');
  expect(rate.parentElement).toBe(name.parentElement);
});
