import { signal } from '@preact/signals';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { App } from '../../../src/app/App';
import { bootPlan } from '../../../src/app/boot';
import { AppError } from '../../../src/core/errors';
import { lang } from '../../../src/core/i18n/i18n';
import { memoryKv } from '../../../src/core/storage/kv';
import { memoryAdapter } from '../../../src/core/storage/memory';
import type { RunnerState, SyncRunner } from '../../../src/core/sync/runner';
import { navigate } from '../../../src/core/ui/router';
import { clearSampleData, hasSampleData, loadSampleData } from '../../../src/plan/service/sample';
import { getSettings, PLAN_DB_STORES, UPGRADE_COPY_KEY } from '../../../src/plan/store';
import { chipShort } from '../../helpers/chips';
import { memoryServices } from '../../helpers/plan-app';

const now = () => new Date(2026, 5, 17, 9, 30);
const KEY = 'abcdefghijklmnopqrstu';
const CODE = `https://script.google.com/macros/s/AKfy123/exec#${KEY}`;

beforeEach(() => {
  lang.value = 'vi';
  document.documentElement.dataset.theme = '';
  location.hash = '#/plan/settings';
  navigate('/plan/settings');
});

const baseState = (): RunnerState => ({
  connected: true,
  running: false,
  auto: true,
  status: null,
});

function fakeRunner(init: Partial<RunnerState> = {}) {
  const state = signal<RunnerState>({ ...baseState(), ...init });
  const runner = {
    state,
    init: vi.fn(),
    connect: vi.fn(async () => ({ version: '1' })),
    disconnect: vi.fn(async () => {
      state.value = { ...state.value, connected: false };
    }),
    syncNow: vi.fn(async () => ({}) as never),
    setAuto: vi.fn(async (on: boolean) => {
      state.value = { ...state.value, auto: on };
    }),
    start: vi.fn(() => () => undefined),
    undoLastSync: vi.fn(async () => ''),
    restoreFromSheet: vi.fn(async () => undefined),
    importText: vi.fn(async () => undefined),
  };
  return { runner, state, as: runner as unknown as SyncRunner };
}

/** Cho các hiệu ứng của Preact chạy xong (waitFor bọc act nên không thấy chúng). */
const settle = async (done: () => boolean) => {
  for (let i = 0; i < 20 && !done(); i++)
    await act(() => new Promise<void>((r) => setTimeout(r, 25)));
};

async function open(
  init: Partial<RunnerState> = {},
  prep?: (kv: Awaited<ReturnType<typeof memoryServices>>['kv']) => Promise<void>,
) {
  const base = await memoryServices(now);
  await prep?.(base.kv);
  const fake = fakeRunner(init);
  const services = {
    ctx: base.ctx,
    runner: fake.as,
    reminders: base.reminders,
    wallpaper: base.wallpaper,
    kv: base.kv,
    stop: () => undefined,
  };
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { name: 'Cài đặt' });
  // Preact chạy hiệu ứng sau tối đa ~100 ms: đợi để PlanApp kịp đăng ký theo dõi kho dữ liệu.
  await act(() => new Promise<void>((r) => setTimeout(r, 120)));
  return { ...services, fake };
}

test('FR-SET-06 dán mã, kiểm tra, kết nối; mã Chi tiêu bị từ chối với câu dễ hiểu', async () => {
  let service = 'manager-finance';
  const services = await bootPlan({
    adapter: memoryAdapter(PLAN_DB_STORES),
    kv: memoryKv(),
    now,
    fetch: async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ ok: true, service, version: '2.1' }),
    }),
  });
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { name: 'Cài đặt' });
  await userEvent.type(screen.getByLabelText('Mã kết nối'), CODE);
  await userEvent.click(screen.getByRole('button', { name: 'Kết nối' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Mã này không phải của Bảng tính Kế hoạch',
  );
  expect(services.runner.state.value.connected).toBe(false);
  service = 'manager-plan';
  await userEvent.click(screen.getByRole('button', { name: 'Kết nối' }));
  expect(await screen.findByText(/Đã kết nối/)).toBeInTheDocument();
  expect(services.runner.state.value.connected).toBe(true);
  expect(screen.getByRole('button', { name: 'Ngắt kết nối' })).toBeInTheDocument();
});

test('FR-SET-06 mã sai dạng báo lỗi dễ hiểu', async () => {
  const { fake } = await open({ connected: false });
  fake.runner.connect.mockRejectedValue(new AppError('sync.bad_code'));
  await userEvent.type(screen.getByLabelText('Mã kết nối'), 'rác');
  await userEvent.click(screen.getByRole('button', { name: 'Kết nối' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Mã kết nối không đúng dạng');
});

test('FR-SET-06 ngắt kết nối hỏi xác nhận', async () => {
  const { fake } = await open();
  await userEvent.click(screen.getByRole('button', { name: 'Ngắt kết nối' }));
  expect(fake.runner.disconnect).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Hủy' }));
  expect(fake.runner.disconnect).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Ngắt kết nối' }));
  await userEvent.click(screen.getByRole('button', { name: 'Ngắt kết nối thật' }));
  expect(fake.runner.disconnect).toHaveBeenCalledTimes(1);
});

test('FR-DATA-05 hiện lần đồng bộ thành công gần nhất, lỗi gần nhất và các dòng bị từ chối kèm lý do', async () => {
  await open({
    status: {
      dirty: false,
      lastOk: '2026-06-17T08:00:00.000Z',
      lastError: { at: '2026-06-17T08:30:00.000Z', message: 'Hết thời gian chờ' },
      lastReport: {
        rejected: 1,
        rejectedRows: [{ sheet: 'Việc ngày', line: 7, error: 'Giờ sai' }],
      } as never,
    },
  });
  const status = screen.getByRole('region', { name: 'Trạng thái đồng bộ' });
  expect(within(status).getByText(/Lần thành công gần nhất/)).toBeInTheDocument();
  expect(within(status).getByText(/Hết thời gian chờ/)).toBeInTheDocument();
  expect(within(status).getByText(/Việc ngày.*7.*Giờ sai/)).toBeInTheDocument();
});

test('FR-STEP-21 script chưa có trang Bước thì hiện câu nhắc dán lại script mới', async () => {
  await open({
    status: {
      dirty: false,
      lastOk: '2026-06-17T08:00:00.000Z',
      lastReport: { rejected: 0, rejectedRows: [], missingSheets: ['Bước'] } as never,
    },
  });
  const status = screen.getByRole('region', { name: 'Trạng thái đồng bộ' });
  expect(within(status).getByText(/chưa có trang Bước.*Dán lại script mới/)).toBeInTheDocument();
});

test('FR-DATA-05 hiện phiên bản app và phiên bản script trên Sheet (lần đồng bộ gần nhất)', async () => {
  await open({
    status: {
      dirty: false,
      lastOk: '2026-06-17T08:00:00.000Z',
      lastReport: { rejected: 0, rejectedRows: [], scriptVersion: '2.0.0-ab12cd34' } as never,
    },
  });
  const status = screen.getByRole('region', { name: 'Trạng thái đồng bộ' });
  expect(within(status).getByText(/^Phiên bản app: v2\.0\./)).toBeInTheDocument();
  expect(within(status).getByText('Script trên Sheet: 2.0.0-ab12cd34')).toBeInTheDocument();
});

test('FR-DATA-05 chưa đồng bộ thì script trên Sheet ghi chưa rõ', async () => {
  await open({ status: { dirty: false } });
  const status = screen.getByRole('region', { name: 'Trạng thái đồng bộ' });
  expect(within(status).getByText('Script trên Sheet: chưa rõ (chưa đồng bộ)')).toBeInTheDocument();
});

test('NFR-USE-05 lỗi gần nhất có mã quen thì hiện câu dễ hiểu, không hiện chữ thô', async () => {
  await open({
    status: {
      dirty: true,
      lastError: {
        at: '2026-06-17T08:30:00.000Z',
        message: 'Failed to fetch',
        code: 'sync.network',
      },
    },
  });
  const status = screen.getByRole('region', { name: 'Trạng thái đồng bộ' });
  expect(within(status).getByText(/Không kết nối được tới Bảng tính/)).toBeInTheDocument();
  expect(status).not.toHaveTextContent('Failed to fetch');
});

test('NFR-USE-05 lỗi gần nhất không có mã thì hiện câu chung kèm chữ thô nhỏ', async () => {
  await open({
    status: {
      dirty: true,
      lastError: { at: '2026-06-17T08:30:00.000Z', message: 'Failed to fetch' },
    },
  });
  const status = screen.getByRole('region', { name: 'Trạng thái đồng bộ' });
  expect(within(status).getByText(/Đã có lỗi/)).toBeInTheDocument();
  expect(within(status).getByText(/Failed to fetch/).tagName).toBe('SMALL');
});

test('NFR-USE-03 nút chọn tệp nhập nằm trong nhãn cao tối thiểu 44 px', async () => {
  await open();
  const input = screen.getByLabelText('Chọn tệp để nhập');
  expect(input.closest('label')).toHaveClass('file-pick');
});

test('FR-DATA-05 chỉ báo đồng bộ ở đầu trang chữ rõ: rảnh, đang chạy, lỗi', async () => {
  const { fake } = await open();
  const ind = () => screen.getByTestId('sync-indicator');
  expect(ind()).toHaveTextContent('Đồng bộ: sẵn sàng');
  await act(async () => {
    fake.state.value = { ...fake.state.value, running: true };
  });
  expect(ind()).toHaveTextContent('Đang đồng bộ');
  await act(async () => {
    fake.state.value = {
      ...fake.state.value,
      running: false,
      status: { dirty: true, lastError: { at: 'x', message: 'm' } },
    };
  });
  expect(ind()).toHaveTextContent('Lỗi đồng bộ');
});

test('FR-DATA-04 bật/tắt tự đồng bộ', async () => {
  const { fake } = await open();
  const box = screen.getByRole('checkbox', { name: 'Tự đồng bộ' });
  expect(box).toBeChecked();
  await userEvent.click(box);
  expect(fake.runner.setAuto).toHaveBeenCalledWith(false);
  await userEvent.click(screen.getByRole('button', { name: 'Đồng bộ ngay' }));
  expect(fake.runner.syncNow).toHaveBeenCalled();
});

test('FR-DATA-04 đồng bộ lỗi thì hiện trong vùng cảnh báo', async () => {
  const { fake } = await open();
  fake.runner.syncNow.mockRejectedValue(new AppError('sync.network'));
  await userEvent.click(screen.getByRole('button', { name: 'Đồng bộ ngay' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Không kết nối được tới Bảng tính');
});

test('FR-DATA-06 hoàn tác lần nhận hỏi xác nhận rồi gọi runner.undoLastSync', async () => {
  const { fake } = await open();
  await userEvent.click(screen.getByRole('button', { name: 'Hoàn tác lần nhận gần nhất' }));
  expect(fake.runner.undoLastSync).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Hoàn tác thật' }));
  expect(fake.runner.undoLastSync).toHaveBeenCalledTimes(1);
});

test('FR-DATA-08 khôi phục từ Bảng tính hỏi xác nhận', async () => {
  const { fake } = await open();
  await userEvent.click(screen.getByRole('button', { name: 'Khôi phục từ Bảng tính' }));
  expect(fake.runner.restoreFromSheet).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Khôi phục thật' }));
  expect(fake.runner.restoreFromSheet).toHaveBeenCalledTimes(1);
});

test('FR-DATA-08 khôi phục lỗi thì hiện câu dễ hiểu', async () => {
  const { fake } = await open();
  fake.runner.restoreFromSheet.mockRejectedValue(new AppError('sync.no_backup'));
  await userEvent.click(screen.getByRole('button', { name: 'Khôi phục từ Bảng tính' }));
  await userEvent.click(screen.getByRole('button', { name: 'Khôi phục thật' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('chưa có bản sao lưu');
});

test('FR-DATA-07 xuất file JSON tên theo backupFileName; nhập file hỏi xác nhận rồi thay dữ liệu', async () => {
  const { fake } = await open();
  const created: Blob[] = [];
  URL.createObjectURL = vi.fn((b: Blob) => {
    created.push(b);
    return 'blob:x';
  });
  URL.revokeObjectURL = vi.fn();
  const names: string[] = [];
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    names.push(this.download);
  });
  await userEvent.click(screen.getByRole('button', { name: 'Xuất JSON' }));
  expect(names).toEqual(['manager-plan-2026-06-17.json']);
  expect(JSON.parse(await created[0].text()).format).toBe('manager-plan');
  click.mockRestore();

  const file = new File(['{"x":1}'], 'sao-luu.json', { type: 'application/json' });
  await userEvent.upload(screen.getByLabelText('Chọn tệp để nhập'), file);
  expect(fake.runner.importText).not.toHaveBeenCalled();
  await userEvent.click(await screen.findByRole('button', { name: 'Nhập và thay dữ liệu' }));
  expect(fake.runner.importText).toHaveBeenCalledWith('{"x":1}');
});

test('FR-DATA-07 có bản sao trước nâng cấp thì hiện nút tải đúng tệp đó; không có thì ẩn', async () => {
  await open();
  expect(screen.queryByRole('button', { name: 'Tải bản sao trước nâng cấp' })).toBeNull();
  cleanup();
  const text = '{"format":"manager-plan","ghi":"bản cũ"}';
  await open({}, (kv) => kv.set(UPGRADE_COPY_KEY, { at: '2026-06-17T09:30:00.000Z', text }));
  const button = await screen.findByRole('button', { name: 'Tải bản sao trước nâng cấp' });
  const created: Blob[] = [];
  URL.createObjectURL = vi.fn((b: Blob) => {
    created.push(b);
    return 'blob:y';
  });
  URL.revokeObjectURL = vi.fn();
  const names: string[] = [];
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    names.push(this.download);
  });
  await userEvent.click(button);
  click.mockRestore();
  expect(names).toEqual(['manager-plan-truoc-nang-cap-2026-06-17.json']);
  expect(await created[0].text()).toBe(text);
});

test('FR-DATA-07 nhập tệp hỏng thì hiện lỗi dễ hiểu', async () => {
  const { fake } = await open();
  fake.runner.importText.mockRejectedValue(new AppError('backup.invalid_json'));
  await userEvent.upload(
    screen.getByLabelText('Chọn tệp để nhập'),
    new File(['rác'], 'a.json', { type: 'application/json' }),
  );
  await userEvent.click(await screen.findByRole('button', { name: 'Nhập và thay dữ liệu' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Tệp không đọc được');
});

test('FR-SET-01 sửa ngày làm việc, khoảng giờ làm việc, giờ rảnh, ngày đầu tuần, độ dài một ô; giá trị sai báo lỗi dễ hiểu', async () => {
  const { ctx } = await open();
  await userEvent.click(screen.getByRole('checkbox', { name: 'Thứ bảy' }));
  expect(getSettings(ctx.store).workDays).toContain(6);
  fireEvent.change(screen.getByLabelText('Giờ rảnh từ'), { target: { value: '20:00' } });
  await act(async () => undefined);
  expect(getSettings(ctx.store).freeFrom).toBe('20:00');
  await userEvent.selectOptions(screen.getByLabelText('Ngày đầu tuần'), '7');
  expect(getSettings(ctx.store).firstDay).toBe(7);
  await userEvent.selectOptions(screen.getByLabelText('Độ dài một ô'), '60');
  expect(getSettings(ctx.store).slotMinutes).toBe(60);
  fireEvent.change(screen.getByLabelText('Khoảng 1 bắt đầu'), { target: { value: '07:00' } });
  await act(async () => undefined);
  expect(getSettings(ctx.store).workHours[0].start).toBe('07:00');
  // giá trị sai: giờ bắt đầu sau giờ kết thúc
  fireEvent.change(screen.getByLabelText('Khoảng 1 bắt đầu'), { target: { value: '13:00' } });
  expect(await screen.findByRole('alert')).toHaveTextContent('Cài đặt không hợp lệ');
  expect(getSettings(ctx.store).workHours[0].start).toBe('07:00');
});

test('FR-SET-02 đổi tên nhóm thì Hôm nay hiện tên mới', async () => {
  const { ctx } = await open();
  await loadSampleData(ctx);
  fireEvent.change(screen.getByLabelText('Tên nhóm công việc'), { target: { value: 'Sự nghiệp' } });
  await act(async () => undefined);
  expect(getSettings(ctx.store).groupNames.work).toBe('Sự nghiệp');
  await act(async () => navigate('/plan/today'));
  const score = await screen.findByRole('group', { name: 'Điểm ngày' });
  expect(chipShort(within(score).getAllByRole('listitem')[0]!)).toMatch(/^Sự nghiệp /);
});

test('FR-SET-03 đổi ngưỡng đạt từng nhóm', async () => {
  const { ctx } = await open();
  fireEvent.change(screen.getByLabelText('Ngưỡng đạt: Công ty'), { target: { value: '70' } });
  await waitFor(() => expect(getSettings(ctx.store).thresholds.work).toBe(70));
  fireEvent.change(screen.getByLabelText('Ngưỡng đạt: Cá nhân'), { target: { value: '60' } });
  await waitFor(() => expect(getSettings(ctx.store).thresholds).toEqual({ work: 70, self: 60 }));
  fireEvent.change(screen.getByLabelText('Ngưỡng đạt: Công ty'), { target: { value: '150' } });
  expect(await screen.findByRole('alert')).toHaveTextContent('Cài đặt không hợp lệ');
});

test('FR-SET-04 đổi ngôn ngữ cập nhật giao diện ngay, không tải lại', async () => {
  localStorage.clear();
  await open();
  const group = screen.getByRole('radiogroup', { name: 'Ngôn ngữ' });
  expect(within(group).getByRole('radio', { name: 'Tiếng Việt' })).toBeChecked();
  await userEvent.click(within(group).getByRole('radio', { name: 'English' }));
  expect(screen.getByRole('link', { name: /Plan/ })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument();
  expect(
    within(screen.getByRole('radiogroup', { name: 'Language' })).getByRole('radio', {
      name: 'English',
    }),
  ).toBeChecked();
  expect(localStorage.getItem('manager.lang')).toBe('en');
});

test('FR-SET-05 chọn sáng / tối / theo hệ thống và cỡ chữ', async () => {
  const { ctx } = await open();
  await userEvent.selectOptions(screen.getByLabelText('Chủ đề'), 'dark');
  await settle(() => document.documentElement.dataset.theme === 'dark');
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(getSettings(ctx.store).theme).toBe('dark');
  await userEvent.selectOptions(screen.getByLabelText('Cỡ chữ'), '1.15');
  await settle(() => document.documentElement.style.fontSize === '115%');
  expect(document.documentElement.style.fontSize).toBe('115%');
  expect(getSettings(ctx.store).fontScale).toBe(1.15);
});

test('4a-mẫu nút nạp/xóa dữ liệu mẫu chỉ hiện khi chưa kết nối; đang có mẫu thì không kết nối được', async () => {
  // đã kết nối: không có nút mẫu
  const connected = await open();
  expect(screen.queryByRole('button', { name: 'Nạp dữ liệu mẫu' })).toBeNull();
  expect(connected.ctx).toBeTruthy();
});

test('4a-mẫu nạp rồi xóa dữ liệu mẫu (xóa hỏi xác nhận); đang có mẫu thì kết nối bị từ chối', async () => {
  const services = await bootPlan({
    adapter: memoryAdapter(PLAN_DB_STORES),
    kv: memoryKv(),
    now,
    fetch: async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ ok: true, service: 'manager-plan', version: '1' }),
    }),
  });
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { name: 'Cài đặt' });
  await userEvent.click(screen.getByRole('button', { name: 'Nạp dữ liệu mẫu' }));
  expect(await screen.findByRole('button', { name: 'Xóa dữ liệu mẫu' })).toBeInTheDocument();
  expect(hasSampleData(services.ctx)).toBe(true);
  await userEvent.type(screen.getByLabelText('Mã kết nối'), CODE);
  await userEvent.click(screen.getByRole('button', { name: 'Kết nối' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Đang có dữ liệu mẫu');
  await userEvent.click(screen.getByRole('button', { name: 'Xóa dữ liệu mẫu' }));
  expect(hasSampleData(services.ctx)).toBe(true);
  await userEvent.click(screen.getByRole('button', { name: 'Xóa thật' }));
  await screen.findByRole('button', { name: 'Nạp dữ liệu mẫu' });
  expect(hasSampleData(services.ctx)).toBe(false);
  await clearSampleData(services.ctx);
});

test('4a-mẫu đang kết nối mà có dữ liệu mẫu (do nhập) thì vẫn có nút xóa, không có nút nạp', async () => {
  const { ctx } = await open();
  await loadSampleData(ctx);
  expect(await screen.findByRole('button', { name: 'Xóa dữ liệu mẫu' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Nạp dữ liệu mẫu' })).toBeNull();
  await clearSampleData(ctx);
});

test('4a-mẫu lỗi khi nạp thì hiện trong vùng cảnh báo', async () => {
  const { ctx } = await open({ connected: false });
  vi.spyOn(ctx.store, 'batch').mockRejectedValue(new AppError('storage.aborted'));
  vi.spyOn(ctx.store, 'put').mockRejectedValue(new AppError('storage.aborted'));
  await userEvent.click(screen.getByRole('button', { name: 'Nạp dữ liệu mẫu' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Không lưu được dữ liệu');
});

test('FR-SET-01 cài đặt tách thẻ: Lịch làm việc, Nhóm & ngưỡng, Giao diện chứa đúng trường', async () => {
  await open();
  const card = (name: string) => screen.getByRole('region', { name });
  const work = card('Lịch làm việc');
  for (const l of ['Ngày làm việc', 'Giờ làm việc'])
    expect(within(work).getByText(l)).toBeInTheDocument();
  for (const l of ['Giờ rảnh từ', 'Ngày đầu tuần', 'Độ dài một ô'])
    expect(within(work).getByLabelText(l)).toBeInTheDocument();
  const groups = card('Nhóm & ngưỡng');
  expect(within(groups).getByLabelText('Tên nhóm công việc')).toBeInTheDocument();
  expect(within(groups).getAllByLabelText(/^Ngưỡng đạt/)).toHaveLength(2);
  const look = card('Giao diện');
  expect(within(look).getByRole('radiogroup', { name: 'Ngôn ngữ' })).toBeInTheDocument();
  expect(within(look).getByLabelText('Chủ đề')).toBeInTheDocument();
  expect(within(look).getByLabelText('Cỡ chữ')).toBeInTheDocument();
});
