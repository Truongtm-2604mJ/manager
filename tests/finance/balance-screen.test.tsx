import { render, screen, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { lang } from '../../src/core/i18n/i18n';
import { navigate } from '../../src/core/ui/router';
import { addEntry, addTransfer, savePeriod } from '../../src/finance/service';
import { FinanceApp } from '../../src/finance/ui/FinanceApp';
import { finCtx } from '../helpers/finance';

beforeEach(() => {
  lang.value = 'vi';
  navigate('/finance/balance');
});

const jar = (name: string) => screen.getByText(name).closest('li')!;

test('FIN-BAL-UI lọ, thanh còn lại, nhãn Âm, số dư tài khoản', async () => {
  const ctx = await finCtx();
  await addEntry(ctx, { kind: 'income', amount: 10000, date: '2026-12-01' });
  await addEntry(ctx, { kind: 'spend', cat: 'Ăn trưa', amount: 50, date: '2026-12-08' });
  await addEntry(ctx, { kind: 'spend', cat: 'TD', amount: 200, date: '2026-12-09' });
  await addEntry(ctx, { kind: 'spend', cat: 'GD', amount: 1200, date: '2026-12-09' });
  await addTransfer(ctx, { from: 'VTM', to: 'VCB', amount: 1000, date: '2026-12-09' });
  await savePeriod(ctx, { id: '2026-12', alloc: { '1': 3000, '2': 1000, '3': 1000, '4': 2000 } });
  render(<FinanceApp services={{ ctx }} />);
  expect(screen.getByText('Kỳ 2026-12 · 7/12 – 3/1 · Tuần 2/4')).toBeInTheDocument();
  expect(within(jar('Lọ 1 Cần thiết')).getByText(/^2\.950/)).toBeInTheDocument();
  expect(within(jar('Lọ 1 Cần thiết')).getByRole('meter')).toHaveAttribute(
    'aria-valuetext',
    'còn 2.950 / 3.000',
  );
  expect(within(jar('Lọ 2 Tự do')).getByText(/^800/)).toHaveTextContent('800 · còn 80%');
  const warn = screen.getByText(/Lọ 3 Giáo dục đã hết hoặc âm/).closest('div')!;
  expect(warn).toHaveTextContent('⚠ Lọ 3 Giáo dục đã hết hoặc âm');
  expect(warn).not.toHaveTextContent('Lọ 1');
  expect(within(jar('Lọ 3 Giáo dục')).getByText('Âm')).toBeInTheDocument();
  expect(within(jar('Lọ 3 Giáo dục')).getByText('−200')).toBeInTheDocument();
  expect(screen.getByText('2.000')).toBeInTheDocument();

  const user = userEvent.setup();
  expect(screen.getByRole('button', { name: 'Đặt số dư VTM' })).toHaveTextContent('Chưa đặt');
  await user.click(screen.getByRole('button', { name: 'Đặt số dư VCB' }));
  await user.type(screen.getByRole('textbox', { name: 'Số dư mới (nghìn đồng)' }), '1000');
  await user.click(screen.getByRole('button', { name: 'Lưu' }));
  expect(screen.getByRole('button', { name: 'Đặt số dư VCB' })).toHaveTextContent('1.000');
  expect(screen.getByText(/^Đặt lúc .*\d{2}\/\d{2}\/\d{4}$/)).toBeInTheDocument();
  const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
  expect(headings).toEqual(['Tài khoản', 'Lọ', 'Chi kỳ này']);
  await user.click(screen.getByRole('button', { name: 'Đặt số dư VTM' }));
  await user.type(screen.getByRole('textbox', { name: 'Số dư mới (nghìn đồng)' }), 'abc');
  await user.click(screen.getByRole('button', { name: 'Lưu' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Số dư phải là một số.');
});

test('FIN-BAL-UI kỳ chưa phân bổ, chưa chi thì không vẽ thanh', async () => {
  const ctx = await finCtx();
  render(<FinanceApp services={{ ctx }} />);
  expect(await screen.findByText(/Kỳ 2026-12/)).toBeInTheDocument();
  expect(screen.queryAllByRole('meter')).toHaveLength(0);
  expect(within(jar('Lọ 1 Cần thiết')).getByText('0')).toBeInTheDocument();
  expect(screen.queryByText('Âm')).toBeNull();
});

test('FIN-BAL-UI lọ dưới 20% có cảnh báo "chỉ còn"', async () => {
  const ctx = await finCtx();
  await addEntry(ctx, { kind: 'spend', cat: 'TD', amount: 900, date: '2026-12-09' });
  await savePeriod(ctx, { id: '2026-12', alloc: { '2': 1000 } });
  render(<FinanceApp services={{ ctx }} />);
  expect(screen.getByText('⚠ Lọ 2 Tự do chỉ còn 10%')).toBeInTheDocument();
  expect(within(jar('Lọ 2 Tự do')).getByText('Sắp hết')).toBeInTheDocument();
});
