import { signal } from '@preact/signals';
import { act, render, screen, waitFor } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { App } from '../../src/app/App';
import { bootPlan } from '../../src/app/boot';
import { lang } from '../../src/core/i18n/i18n';
import { memoryKv } from '../../src/core/storage/kv';
import { memoryAdapter } from '../../src/core/storage/memory';
import { navigate } from '../../src/core/ui/router';
import { PLAN_DB_STORES } from '../../src/plan/store';

beforeEach(() => {
  localStorage.clear();
  lang.value = 'vi';
  location.hash = '#/plan/today';
});

const services = () =>
  bootPlan({ adapter: memoryAdapter(PLAN_DB_STORES), kv: memoryKv(), fetch: async () => fail() });
const fail = (): never => {
  throw new Error('không được gọi mạng');
};

test('FR-NAV-02 chuyển giữa Kế hoạch và Chi tiêu bằng một chạm', async () => {
  render(<App services={services()} />);
  expect(await screen.findByRole('tab', { name: 'Kế hoạch' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await userEvent.click(screen.getByRole('tab', { name: 'Chi tiêu' }));
  expect(screen.getByRole('tab', { name: 'Chi tiêu' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('heading', { name: 'Chi tiêu' })).toBeInTheDocument();
  expect(location.hash).toBe('#/finance');
  await userEvent.click(screen.getByRole('tab', { name: 'Kế hoạch' }));
  expect(location.hash).toBe('#/plan/today');
});
test('Khung hiện nhãn phiên bản', async () => {
  render(<App services={services()} />);
  expect(await screen.findByText(/^v2\.0\./)).toBeInTheDocument();
});
test('4a-khung Kế hoạch có thanh dưới Hôm nay và Cài đặt', async () => {
  render(<App services={services()} />);
  expect(await screen.findByRole('heading', { name: 'Hôm nay' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('link', { name: 'Cài đặt' }));
  expect(location.hash).toBe('#/plan/settings');
  expect(await screen.findByRole('heading', { name: 'Cài đặt' })).toBeInTheDocument();
});
test('4a-khóa tab: tab chờ hiện "Manager đang mở ở tab khác"', async () => {
  render(<App services={new Promise(() => undefined)} waiting={signal(true)} />);
  expect(screen.getByText('Manager đang mở ở tab khác')).toBeInTheDocument();
});
test('FR-SET-04 đổi ngôn ngữ cập nhật giao diện ngay, không tải lại', async () => {
  render(<App services={services()} />);
  await userEvent.click(await screen.findByRole('button', { name: 'English' }));
  expect(screen.getByRole('tab', { name: 'Plan' })).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'Finance' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Tiếng Việt' })).toHaveAttribute('lang', 'vi');
  expect(localStorage.getItem('manager.lang')).toBe('en');
});
test('4a-định tuyến chuyển route thì khung đổi theo', async () => {
  render(<App services={services()} />);
  await screen.findByRole('heading', { name: 'Hôm nay' });
  await act(async () => navigate('/finance'));
  await waitFor(() =>
    expect(screen.getByRole('heading', { name: 'Chi tiêu' })).toBeInTheDocument(),
  );
});
