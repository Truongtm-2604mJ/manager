import { act, render, screen, waitFor, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { createMemoryNotifier } from '../../../src/core/notify';
import type { NotifyStatus } from '../../../src/core/notify/types';
import { navigate } from '../../../src/core/ui/router';
import type { DayTask } from '../../../src/plan/model/types';
import { loadSampleData } from '../../../src/plan/service/sample';
import { getSettings } from '../../../src/plan/store';
import { memoryServices } from '../../helpers/plan-app';

const now = () => new Date(2026, 5, 17, 9, 30);

beforeEach(() => {
  lang.value = 'vi';
  location.hash = '#/plan/settings';
  navigate('/plan/settings');
});

async function open(status: NotifyStatus = { permission: 'granted' }) {
  const notifier = createMemoryNotifier(status);
  const services = await memoryServices(now, notifier);
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { name: 'Nhắc việc' });
  await act(() => new Promise<void>((r) => setTimeout(r, 50)));
  return { ...services, notifier };
}

test('FR-NOTI-02 chọn thời gian báo trước, lưu vào cài đặt', async () => {
  const { ctx } = await open();
  await userEvent.selectOptions(screen.getByLabelText('Báo trước'), '30');
  await waitFor(() => expect(getSettings(ctx.store).reminders.leadMinutes).toBe(30));
  await userEvent.selectOptions(screen.getByLabelText('Báo trước'), '0');
  await waitFor(() => expect(getSettings(ctx.store).reminders.leadMinutes).toBe(0));
  expect(screen.getByRole('option', { name: 'Đúng giờ' })).toBeInTheDocument();
  expect(screen.getByRole('option', { name: '1 giờ' })).toBeInTheDocument();
});

test('FR-NOTI-04 bật tắt và đặt giờ từng nhắc theo nhịp, thứ của tổng kết tuần', async () => {
  const { ctx } = await open();
  await userEvent.click(screen.getByRole('switch', { name: 'Lên kế hoạch cho ngày mai' }));
  await waitFor(() => expect(getSettings(ctx.store).reminders.planTomorrow.on).toBe(false));
  const time = screen.getByLabelText('Giờ nhắc: Tổng kết ngày') as HTMLInputElement;
  await userEvent.clear(time);
  await userEvent.type(time, '22:15');
  await waitFor(() => expect(getSettings(ctx.store).reminders.dayReview.at).toBe('22:15'));
  await userEvent.selectOptions(screen.getByLabelText('Ngày nhắc tổng kết tuần'), '5');
  await waitFor(() => expect(getSettings(ctx.store).reminders.weekReview.day).toBe(5));
  // Các trường khác của cùng nhịp không bị mất khi gộp.
  expect(getSettings(ctx.store).reminders.weekReview.at).toBe('20:00');
  await userEvent.click(screen.getByRole('switch', { name: 'Tổng kết chu kỳ' }));
  await waitFor(() => expect(getSettings(ctx.store).reminders.cycleReview.on).toBe(false));
});

test('FR-NOTI-06 bật tắt theo nhóm; việc ngày chọn Theo mặc định / Bật / Tắt', async () => {
  const { ctx } = await open();
  await userEvent.click(screen.getByRole('switch', { name: 'Nhắc việc nhóm Personal' }));
  await waitFor(() =>
    expect(getSettings(ctx.store).reminders.groups).toEqual({ work: true, self: false }),
  );

  await loadSampleData(ctx);
  await act(async () => navigate('/plan/day/2026-06-18/plan'));
  await userEvent.click(await screen.findByRole('button', { name: 'Thêm việc' }));
  const form = document.querySelector('.task-form') as HTMLElement;
  const select = within(form).getByLabelText('Nhắc việc') as HTMLSelectElement;
  expect(select.value).toBe('');
  expect(within(select).getByRole('option', { name: 'Theo cài đặt' })).toBeInTheDocument();
  await userEvent.selectOptions(within(form).getByLabelText('Việc tuần'), 'demo-wt-s1');
  await userEvent.selectOptions(select, 'off');
  await userEvent.click(within(form).getByRole('button', { name: 'Lưu' }));
  await waitFor(() =>
    expect(
      ctx.store.all<DayTask>('dayTasks').filter((d) => d.date === '2026-06-18')[0]?.notify,
    ).toBe('off'),
  );
});

test('FR-NOTI-07 gửi thử gọi bộ gửi; bị chặn thì nói rõ lý do', async () => {
  const { notifier } = await open();
  expect(screen.getByText(/Quyền thông báo: đã cho phép/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Gửi thử' }));
  expect(await screen.findByText('Đã gửi thông báo thử.')).toBeInTheDocument();
  expect(notifier.calls.test).toHaveLength(1);
});

test('FR-NOTI-07 quyền bị chặn: nói cách bật, không gửi', async () => {
  const { notifier } = await open({ permission: 'denied' });
  expect(screen.getByText(/Thông báo để bật/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Gửi thử' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Mở Cài đặt điện thoại → Ứng dụng → Manager → Thông báo để bật.',
  );
  expect(notifier.calls.test).toHaveLength(0);
});

test('FR-NOTI-07 chưa cấp quyền thì có nút Cho phép thông báo', async () => {
  const { notifier } = await open({ permission: 'prompt' });
  await userEvent.click(screen.getByRole('button', { name: 'Cho phép thông báo' }));
  await waitFor(() => expect(notifier.calls.request).toBe(1));
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Cho phép thông báo' })).not.toBeInTheDocument(),
  );
});

test('FR-NOTI-07 báo thức chính xác bị chặn: có lý do và nút mở cài đặt', async () => {
  const notifier = createMemoryNotifier({ permission: 'granted', exact: 'denied' });
  const openExact = vi.fn(async () => undefined);
  notifier.openExactAlarmSettings = openExact;
  const services = await memoryServices(now, notifier);
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { name: 'Nhắc việc' });
  await userEvent.click(
    await screen.findByRole('button', { name: 'Mở cài đặt báo thức chính xác' }),
  );
  expect(openExact).toHaveBeenCalled();
  expect(screen.getByText(/Báo thức chính xác đang bị chặn/)).toBeInTheDocument();
});

test('FR-NOTI-03 công tắc sáng màn hình lưu được, có hướng dẫn', async () => {
  const { ctx } = await open();
  const sw = screen.getByRole('switch', { name: 'Sáng màn hình' });
  expect(sw).toHaveAccessibleDescription(/Màn hình khóa/);
  expect(getSettings(ctx.store).reminders.wake).toBe(false);
  await userEvent.click(sw);
  await waitFor(() => expect(getSettings(ctx.store).reminders.wake).toBe(true));
});

test('FR-NOTI-03 cài đặt cũ chưa có wake vẫn đọc ra false', async () => {
  const { ctx } = await open();
  await ctx.store.put('settings', { id: 'settings', reminders: { leadMinutes: 5 } } as never);
  expect(getSettings(ctx.store).reminders.wake).toBe(false);
  expect(getSettings(ctx.store).reminders.leadMinutes).toBe(5);
});

test('FR-NOTI-04 xóa trống ô giờ thì không lưu, giữ giờ cũ', async () => {
  const { ctx } = await open();
  const time = screen.getByLabelText('Giờ nhắc: Tổng kết ngày') as HTMLInputElement;
  await userEvent.clear(time);
  await act(() => new Promise<void>((r) => setTimeout(r, 50)));
  expect(getSettings(ctx.store).reminders.dayReview.at).toBe('21:30');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

const replaceCount = (n: { calls: { replaceAll: unknown[] } }) => n.calls.replaceAll.length;

test('FR-NOTI-05 cấp quyền xong thì hẹn lại ngay', async () => {
  const { notifier } = await open({ permission: 'prompt' });
  const before = replaceCount(notifier);
  await userEvent.click(screen.getByRole('button', { name: 'Cho phép thông báo' }));
  await waitFor(() => expect(replaceCount(notifier)).toBeGreaterThan(before));
});

test('FR-NOTI-05 gửi thử thành công thì hẹn lại', async () => {
  const { notifier } = await open({ permission: 'prompt' });
  const before = replaceCount(notifier);
  await userEvent.click(screen.getByRole('button', { name: 'Gửi thử' }));
  expect(await screen.findByText('Đã gửi thông báo thử.')).toBeInTheDocument();
  expect(replaceCount(notifier)).toBeGreaterThan(before);
});

test('FR-NOTI-05 mở cài đặt báo thức chính xác xong thì hẹn lại', async () => {
  const notifier = createMemoryNotifier({ permission: 'granted', exact: 'denied' });
  notifier.openExactAlarmSettings = vi.fn(async () => undefined);
  const services = await memoryServices(now, notifier);
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { name: 'Nhắc việc' });
  await act(() => new Promise<void>((r) => setTimeout(r, 50)));
  const before = replaceCount(notifier);
  await userEvent.click(
    await screen.findByRole('button', { name: 'Mở cài đặt báo thức chính xác' }),
  );
  await waitFor(() => expect(replaceCount(notifier)).toBeGreaterThan(before));
});

test('FR-NOTI-07 dòng bị chặn đọc được bằng trình đọc màn hình', async () => {
  await open({ permission: 'denied' });
  const line = screen.getByText(/Thông báo để bật/);
  expect(line).toHaveAttribute('role', 'status');
});

test('FR-NOTI-07 hết giờ chờ quyền: báo chưa có trả lời, không phải bị chặn; cấp muộn thì nạp lại và hẹn lại', async () => {
  const { notifier } = await open({ permission: 'prompt' });
  let grant!: (cb: ((granted: boolean) => void) | undefined) => void;
  let status: NotifyStatus = { permission: 'prompt' };
  notifier.status = async () => status;
  notifier.request = async (onLate) => {
    grant = (cb) => {
      status = { permission: 'granted' };
      (cb ?? onLate)?.(true);
    };
    return 'timeout';
  };
  const before = replaceCount(notifier);
  await userEvent.click(screen.getByRole('button', { name: 'Cho phép thông báo' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Chưa có trả lời');
  expect(screen.queryByText(/đang bị chặn/)).not.toBeInTheDocument();
  expect(replaceCount(notifier)).toBe(before);
  await act(async () => grant(undefined));
  await waitFor(() => expect(replaceCount(notifier)).toBeGreaterThan(before));
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Cho phép thông báo' })).not.toBeInTheDocument(),
  );
});

test('FR-NOTI-07 gửi thử gặp hết giờ chờ quyền: báo chưa có trả lời', async () => {
  const { notifier } = await open({ permission: 'prompt' });
  notifier.request = async () => 'timeout';
  await userEvent.click(screen.getByRole('button', { name: 'Gửi thử' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Chưa có trả lời');
  expect(notifier.calls.test).toHaveLength(0);
});
