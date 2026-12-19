import { render, screen } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { Seg } from '../../../src/plan/ui/Seg';

const options = [
  { value: 'a', label: 'Một' },
  { value: 'b', label: 'Hai' },
  { value: 'c', label: 'Ba' },
];

test('Seg hiện radiogroup có nhãn và các lựa chọn', () => {
  render(<Seg label="Chọn" value="b" options={options} onChange={() => {}} />);
  const group = screen.getByRole('radiogroup', { name: 'Chọn' });
  expect(group.querySelectorAll('[role=radio]')).toHaveLength(3);
  expect(screen.getByRole('radio', { name: 'Hai' }).getAttribute('aria-checked')).toBe('true');
  expect(screen.getByRole('radio', { name: 'Một' }).getAttribute('aria-checked')).toBe('false');
});

test('Seg bấm một lựa chọn gọi onChange', async () => {
  const onChange = vi.fn();
  render(<Seg label="Chọn" value="a" options={options} onChange={onChange} />);
  await userEvent.click(screen.getByRole('radio', { name: 'Ba' }));
  expect(onChange).toHaveBeenCalledWith('c');
});

test('Seg mũi tên phải từ cuối quay về đầu, trái từ đầu về cuối', async () => {
  const onChange = vi.fn();
  render(<Seg label="Chọn" value="c" options={options} onChange={onChange} />);
  screen.getByRole('radio', { name: 'Ba' }).focus();
  await userEvent.keyboard('{ArrowRight}');
  expect(onChange).toHaveBeenLastCalledWith('a');
  await userEvent.keyboard('{ArrowLeft}');
  expect(onChange).toHaveBeenLastCalledWith('c');
});

test('Seg chỉ lựa chọn đang chọn có tabIndex 0', () => {
  render(<Seg label="Chọn" value="b" options={options} onChange={() => {}} />);
  expect(screen.getByRole('radio', { name: 'Hai' }).tabIndex).toBe(0);
  expect(screen.getByRole('radio', { name: 'Một' }).tabIndex).toBe(-1);
  expect(screen.getByRole('radio', { name: 'Ba' }).tabIndex).toBe(-1);
});

test('Seg disabled khóa mọi lựa chọn và hiện gợi ý', () => {
  render(
    <Seg label="Chọn" value="a" options={options} onChange={() => {}} disabled hint="Đã khóa" />,
  );
  for (const r of screen.getAllByRole('radio'))
    expect((r as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByText('Đã khóa')).toBeTruthy();
});
