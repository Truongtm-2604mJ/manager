import { render, screen } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { App } from '../../src/app/App';

test('FR-NAV-02 chuyển giữa Kế hoạch và Chi tiêu bằng một chạm', async () => {
  render(<App />);
  expect(screen.getByRole('tab', { name: 'Kế hoạch' })).toHaveAttribute('aria-selected', 'true');
  await userEvent.click(screen.getByRole('tab', { name: 'Chi tiêu' }));
  expect(screen.getByRole('tab', { name: 'Chi tiêu' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('heading', { name: 'Chi tiêu' })).toBeInTheDocument();
  expect(localStorage.getItem('manager.module')).toBe('finance');
});
test('Khung hiện nhãn phiên bản', () => {
  render(<App />);
  expect(screen.getByText(/^v2\.0\./)).toBeInTheDocument();
});
test('Mở lại thì nhớ phân hệ đã chọn', () => {
  localStorage.setItem('manager.module', 'finance');
  render(<App />);
  expect(screen.getByRole('tab', { name: 'Chi tiêu' })).toHaveAttribute('aria-selected', 'true');
});
test('Giá trị lạ trong localStorage thì mở Kế hoạch', () => {
  localStorage.setItem('manager.module', 'xyz');
  render(<App />);
  expect(screen.getByRole('tab', { name: 'Kế hoạch' })).toHaveAttribute('aria-selected', 'true');
});
