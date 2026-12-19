import { render, screen, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { lang } from '../../../src/core/i18n/i18n';
import { RatingControl } from '../../../src/plan/ui/RatingControl';

beforeEach(() => {
  lang.value = 'vi';
});

test('NFR-USE-02 nút đánh giá gọn: chưa đánh giá hiện ○, tên truy cập chứa tên việc', () => {
  render(<RatingControl value={null} label="Làm việc sâu" onRate={() => undefined} />);
  const btn = screen.getByRole('button', { name: /Làm việc sâu/ });
  expect(btn.textContent).toBe('○');
  expect(btn).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByText('Chưa đánh giá')).toBeNull();
});

test('NFR-USE-02 nút đánh giá gọn: đã đánh giá hiện %; bàn phím mở bộ chọn và chọn mức', async () => {
  const onRate = vi.fn();
  render(<RatingControl value={75} label="Làm việc sâu" onRate={onRate} />);
  const btn = screen.getByRole('button', { name: /Làm việc sâu/ });
  expect(btn.textContent).toBe('75%');
  btn.focus();
  await userEvent.keyboard('{Enter}');
  const group = screen.getByRole('group', { name: 'Mức hoàn thành' });
  await userEvent.click(within(group).getByRole('button', { name: '100%' }));
  expect(onRate).toHaveBeenCalledWith(100);
});
