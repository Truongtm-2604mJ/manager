import { signal } from '@preact/signals';
import { readFileSync } from 'node:fs';
import { act, render, screen, waitFor, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { App } from '../../src/app/App';
import { bootPlan } from '../../src/app/boot';
import { bootFinance } from '../../src/app/boot-finance';
import { FINANCE_STORES } from '../../src/finance/store';
import { lang } from '../../src/core/i18n/i18n';
import { memoryKv } from '../../src/core/storage/kv';
import { memoryAdapter } from '../../src/core/storage/memory';
import { navigate } from '../../src/core/ui/router';
import type { RunnerState, SyncRunner } from '../../src/core/sync/runner';
import { PLAN_DB_STORES } from '../../src/plan/store';
import { memoryServices } from '../helpers/plan-app';

beforeEach(() => {
  localStorage.clear();
  lang.value = 'vi';
  navigate('/plan/today');
});

const services = () =>
  bootPlan({ adapter: memoryAdapter(PLAN_DB_STORES), kv: memoryKv(), fetch: async () => fail() });
const fail = (): never => {
  throw new Error('không được gọi mạng');
};

test('FR-NAV-02 chuyển Chi tiêu / Kế hoạch một chạm; ⚙ mở Cài đặt', async () => {
  render(
    <App
      services={services()}
      finance={bootFinance({ adapter: memoryAdapter(FINANCE_STORES), kv: memoryKv(), fetch: fail })}
    />,
  );
  const bar = await screen.findByRole('navigation', { name: 'Module' });
  expect(
    within(bar)
      .getAllByRole('link')
      .map((a) => a.textContent),
  ).toEqual(['💰Chi tiêu', '🎯Kế hoạch']);
  expect(within(bar).getByRole('link', { name: /Kế hoạch/ })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await userEvent.click(within(bar).getByRole('link', { name: /Chi tiêu/ }));
  expect(within(bar).getByRole('link', { name: /Chi tiêu/ })).toHaveAttribute(
    'aria-current',
    'page',
  );
  const tabs = await screen.findByRole('navigation', { name: 'Chi tiêu' });
  expect(
    within(tabs)
      .getAllByRole('link')
      .map((a) => a.textContent),
  ).toEqual(['✎Nhập', '◔Số dư', '▤Thống kê', '◷Đầu tháng', '◈Quỹ']);
  expect(screen.getByRole('heading', { name: 'Nhập' })).toBeInTheDocument();
  expect(location.hash).toBe('#/finance');
  await userEvent.click(within(tabs).getByRole('link', { name: 'Số dư' }));
  expect(location.hash).toBe('#/finance/balance');
  expect(screen.getByRole('heading', { name: 'Số dư' })).toBeInTheDocument();
  await userEvent.click(within(bar).getByRole('link', { name: /Kế hoạch/ }));
  expect(location.hash).toBe('#/plan/today');
  const gear = await screen.findByRole('button', { name: 'Cài đặt' });
  await userEvent.click(gear);
  expect(location.hash).toBe('#/plan/settings');
  expect(await screen.findByRole('heading', { name: 'Cài đặt' })).toBeInTheDocument();
  const pills = screen.getByRole('navigation', { name: 'Kế hoạch' });
  expect(within(pills).queryByRole('link', { name: 'Cài đặt' })).toBeNull();
  expect(within(pills).queryByRole('link', { current: 'page' })).toBeNull();
});
test('FR-NAV-02 thẻ con: Hôm nay · Tuần · 12 tuần · Cuộc sống · Nhật ký; đường dẫn sâu vẫn tới được', async () => {
  navigate('/plan/week/demo-cycle/13');
  render(<App services={services()} />);
  const pills = await screen.findByRole('navigation', { name: 'Kế hoạch' });
  expect(
    within(pills)
      .getAllByRole('link')
      .map((a) => a.textContent),
  ).toEqual(['Hôm nay', 'Tuần', '12 tuần', 'Cuộc sống', 'Nhật ký']);
  expect(within(pills).getByRole('link', { name: 'Tuần' })).toHaveAttribute('aria-current', 'page');
  await userEvent.click(within(pills).getByRole('link', { name: '12 tuần' }));
  expect(location.hash).toBe('#/plan/cycles');
});
test('Đầu trang hiện "Quản lý · Kế hoạch" và chỉ báo đồng bộ bằng chữ', async () => {
  const base = await memoryServices(() => new Date(2026, 5, 17, 9, 30));
  const state = signal<RunnerState>({ connected: true, running: false, auto: true, status: null });
  const runner = { ...base.runner, state } as unknown as SyncRunner;
  render(<App services={Promise.resolve({ ...base, runner })} />);
  const top = (await screen.findByRole('banner')) as HTMLElement;
  expect(top).toHaveTextContent('Quản lý · Kế hoạch');
  expect(within(top).getByTestId('sync-indicator')).toHaveTextContent('Đồng bộ: sẵn sàng');
  expect(within(top).getByTestId('sync-indicator')).toHaveClass('pill', 'on');
  await act(async () => {
    state.value = { ...state.value, running: true };
  });
  expect(within(top).getByTestId('sync-indicator')).toHaveTextContent('Đang đồng bộ');
});
test('FR-DATA-05 viên đồng bộ luôn hiện bằng chữ: chưa kết nối, rảnh, đang chạy, lỗi', async () => {
  const base = await memoryServices(() => new Date(2026, 5, 17, 9, 30));
  const state = signal<RunnerState>({ connected: false, running: false, auto: true, status: null });
  const runner = { ...base.runner, state } as unknown as SyncRunner;
  render(<App services={Promise.resolve({ ...base, runner })} />);
  const pill = async () => within(await screen.findByRole('banner')).getByTestId('sync-indicator');
  const set = (v: Partial<RunnerState>) =>
    act(async () => {
      state.value = { ...state.value, ...v };
    });
  expect(await pill()).toHaveTextContent('Chỉ lưu trong máy');
  expect(await pill()).not.toHaveClass('on', 'off');
  await set({ connected: true });
  expect(await pill()).toHaveTextContent('Đồng bộ: sẵn sàng');
  expect(await pill()).toHaveClass('on');
  await set({ running: true });
  expect(await pill()).toHaveTextContent('Đang đồng bộ');
  expect(await pill()).toHaveClass('on');
  await set({ running: false, status: { dirty: true, lastError: { at: 'x', message: 'm' } } });
  expect(await pill()).toHaveTextContent('Lỗi đồng bộ');
  expect(await pill()).toHaveClass('off');
});
test('NFR-USE-02 năm thẻ con chia đều cột ở 320 px, trang không tràn', () => {
  const css = readFileSync('src/styles.css', 'utf8');
  const block = (sel: string) =>
    [...css.matchAll(new RegExp(`(?:^|\\n)${sel}\\s*\\{([^}]*)\\}`, 'g'))]
      .map((m) => m[1])
      .join('\n');
  expect(block('\\.subtabs')).toMatch(/grid-template-columns:\s*repeat\(5,\s*minmax\(0,\s*1fr\)\)/);
  expect(block('\\.subtab')).toMatch(/min-height:\s*44px/);
  expect(block('\\.app')).toMatch(/overflow-x:\s*hidden|max-width:\s*100%/);
  expect(block('\\.content')).toMatch(/padding:\s*16px 16px 80px/);
  expect(block('\\.bottom-bar')).toMatch(/position:\s*fixed/);
});
test('Khung hiện nhãn phiên bản', async () => {
  render(<App services={services()} />);
  expect(await screen.findByText(/^v2\.0\./)).toBeInTheDocument();
});
test('4a-khung Kế hoạch mở Cài đặt bằng nút ⚙', async () => {
  render(<App services={services()} />);
  expect(
    await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ }),
  ).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Cài đặt' }));
  expect(location.hash).toBe('#/plan/settings');
  expect(await screen.findByRole('heading', { name: 'Cài đặt' })).toBeInTheDocument();
});
test('4a-khóa tab: tab chờ hiện "Manager đang mở ở tab khác"', async () => {
  render(<App services={new Promise(() => undefined)} waiting={signal(true)} />);
  expect(screen.getByText('Manager đang mở ở tab khác')).toBeInTheDocument();
});
test('4a-định tuyến chuyển route thì khung đổi theo', async () => {
  render(
    <App
      services={services()}
      finance={bootFinance({ adapter: memoryAdapter(FINANCE_STORES), kv: memoryKv(), fetch: fail })}
    />,
  );
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  await act(async () => navigate('/finance'));
  await waitFor(() =>
    expect(screen.getByRole('navigation', { name: 'Chi tiêu' })).toBeInTheDocument(),
  );
});
