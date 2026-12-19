import { render, screen, waitFor, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { canGoBack, navigate } from '../../../src/core/ui/router';
import { loadSampleData } from '../../../src/plan/service/sample';
import { BackBar } from '../../../src/plan/ui/BackBar';
import { memoryServices } from '../../helpers/plan-app';

const now = () => new Date(2026, 5, 17, 9, 30, 0, 0); // thứ Tư 2026-06-17

beforeEach(() => {
  lang.value = 'vi';
  vi.restoreAllMocks();
  // Đưa độ sâu điều hướng về 0 (mô phỏng Back của trình duyệt: hashchange không do navigate).
  while (canGoBack()) window.dispatchEvent(new HashChangeEvent('hashchange'));
});

test('BackBar hiện tiêu đề h1 và nút ‹ (tên Quay lại)', () => {
  render(<BackBar title="Chu kỳ A" parent="/plan/cycles" />);
  expect(screen.getByRole('heading', { level: 1, name: 'Chu kỳ A' })).toBeTruthy();
  const btn = screen.getByRole('button', { name: 'Quay lại' });
  expect(btn).toHaveTextContent('‹');
  expect(btn.textContent).toBe('‹');
});

test('BackBar chưa điều hướng trong ứng dụng thì bấm đi tới mục cha', async () => {
  location.hash = '#/plan/today';
  navigate('/plan/today');
  await waitFor(() => expect(location.hash).toBe('#/plan/today'));
  const back = vi.spyOn(history, 'back').mockImplementation(() => undefined);
  render(<BackBar title="Chu kỳ A" parent="/plan/cycles" />);
  expect(canGoBack()).toBe(false);
  await userEvent.click(screen.getByRole('button', { name: 'Quay lại' }));
  expect(back).not.toHaveBeenCalled();
  expect(location.hash).toBe('#/plan/cycles');
});

test('BackBar sau khi đã điều hướng trong ứng dụng thì bấm gọi history.back', async () => {
  navigate('/plan/life');
  navigate('/plan/diary');
  await waitFor(() => expect(canGoBack()).toBe(true));
  const back = vi.spyOn(history, 'back').mockImplementation(() => undefined);
  render(<BackBar title="Chu kỳ A" parent="/plan/cycles" />);
  await userEvent.click(screen.getByRole('button', { name: 'Quay lại' }));
  expect(back).toHaveBeenCalledTimes(1);
  expect(location.hash).toBe('#/plan/diary');
});

const SCREENS: [string, string, string | RegExp, string][] = [
  ['chu kỳ', '/plan/cycle/demo-cycle', 'Mẫu: Chu kỳ 12 tuần', '/plan/cycles'],
  ['tổng kết chu kỳ', '/plan/cycle/demo-cycle/review', 'Tổng kết chu kỳ', '/plan/cycle/demo-cycle'],
  ['mục tiêu', '/plan/goal/demo-goal-1', /Mẫu/, '/plan/cycle/demo-cycle'],
  ['chiến thuật', '/plan/tactic/demo-tactic-w1', 'Mẫu: Làm việc sâu', '/plan/goal/demo-goal-1'],
  ['mục tiêu dài hạn', '/plan/longgoal/demo-lg-work', /Mẫu/, '/plan/life'],
  ['nhật ký', '/plan/diary/2026-06-17', /^Nhật ký ngày/, '/plan/diary'],
  ['lập kế hoạch ngày', '/plan/day/2026-06-17/plan', 'Lên kế hoạch', '/plan/today'],
  ['tổng kết ngày', '/plan/day/2026-06-17/review', 'Tổng kết ngày', '/plan/today'],
  ['tổng kết tuần', '/plan/week/demo-cycle/2/review', 'Tổng kết tuần', '/plan/week/demo-cycle/2'],
];

test.each(SCREENS)(
  '%s: có BackBar, h1 duy nhất, quay về đúng mục cha',
  async (_n, path, title, parent) => {
    const services = await memoryServices(now);
    await loadSampleData(services.ctx);
    location.hash = '#/plan/today';
    render(<App services={Promise.resolve(services)} />);
    await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
    location.hash = '#' + path; // đổi hash trực tiếp: không tính là điều hướng trong ứng dụng
    await waitFor(() => expect(canGoBack()).toBe(false));
    const h1 = await screen.findByRole('heading', { level: 1, name: title });
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    const bar = h1.closest('.backbar') as HTMLElement;
    expect(bar).toBeTruthy();
    vi.spyOn(history, 'back').mockImplementation(() => undefined);
    await userEvent.click(within(bar).getByRole('button', { name: 'Quay lại' }));
    expect(location.hash).toBe('#' + parent);
  },
);
