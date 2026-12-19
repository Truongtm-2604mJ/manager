import { render, screen } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { DateHeader, dateLabel } from '../../../src/plan/ui/DateHeader';

const base = { prevLabel: 'Trước', nextLabel: 'Sau' };

test('FR-DAY-05 DateHeader hiện tiêu đề, nút ‹ › có nhãn và gọi hàm khi bấm', async () => {
  const onPrev = vi.fn();
  const onNext = vi.fn();
  render(<DateHeader {...base} title="Tiêu đề" sub="phụ" onPrev={onPrev} onNext={onNext} />);
  expect(screen.getByRole('heading', { level: 1, name: 'Tiêu đề' })).toBeInTheDocument();
  expect(screen.getByText('phụ')).toHaveClass('muted');
  await userEvent.click(screen.getByRole('button', { name: 'Trước' }));
  await userEvent.click(screen.getByRole('button', { name: 'Sau' }));
  expect(onPrev).toHaveBeenCalledTimes(1);
  expect(onNext).toHaveBeenCalledTimes(1);
});

test('FR-DAY-05 DateHeader: nút bị khóa không gọi hàm; level đổi cấp tiêu đề', async () => {
  const onPrev = vi.fn();
  const onNext = vi.fn();
  render(
    <DateHeader
      {...base}
      title="X"
      level={3}
      prevDisabled
      nextDisabled
      onPrev={onPrev}
      onNext={onNext}
    />,
  );
  expect(screen.getByRole('heading', { level: 3 })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Trước' }));
  await userEvent.click(screen.getByRole('button', { name: 'Sau' }));
  expect(onPrev).not.toHaveBeenCalled();
  expect(onNext).not.toHaveBeenCalled();
});

test('FR-DAY-05 dateLabel ghi thứ và dd/mm/yyyy', () => {
  expect(dateLabel('2026-12-18', 'vi')).toBe('Thứ Sáu, 18/12/2026');
  expect(dateLabel('2026-12-18', 'en')).toBe('Friday, 18/12/2026');
  expect(dateLabel('2026-01-05', 'vi')).toBe('Thứ Hai, 05/01/2026');
});
