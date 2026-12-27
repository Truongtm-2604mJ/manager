import { render, screen, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { lang } from '../../src/core/i18n/i18n';
import { navigate, route } from '../../src/core/ui/router';
import { addEntry, addTransfer, savePeriod } from '../../src/finance/service';
import { calendar, dayEntries, entryStatus } from '../../src/finance/service/calendar';
import { FinanceApp } from '../../src/finance/ui/FinanceApp';
import { finCtx } from '../helpers/finance';

beforeEach(() => {
  lang.value = 'vi';
});

// Hôm nay 15/12/2026 (giờ VN). Kỳ 2026-12 bắt đầu Thứ Hai 07/12.
async function seeded() {
  const ctx = await finCtx();
  await savePeriod(ctx, { id: '2026-12', start: '2026-12-07' });
  const spend = (cat: string, amount: number, date: string, note = '') =>
    addEntry(ctx, { kind: 'spend', cat, amount, date, note });
  for (const d of ['07', '08', '09', '11', '12', '13', '14'])
    await spend('Ăn sáng', 30, `2026-12-${d}`);
  await spend('Ăn trưa', 45, '2026-12-09', 'cơm');
  await spend('Cầu lông', 65, '2026-12-09', 'tiền sân');
  await addEntry(ctx, {
    kind: 'spend',
    cat: 'Linh tinh',
    amount: 20,
    date: '2026-12-11',
    note: 'hoàn',
  });
  // Thu và chuyển khoản không tính là đã nhập chi.
  await addEntry(ctx, { kind: 'income', amount: 15000, date: '2026-12-10' });
  await addTransfer(ctx, { from: 'VTM', to: 'VCB', amount: 100, date: '2026-12-10', note: '' });
  return ctx;
}

test('FIN-CAL tổng chi từng ngày, ngày trống, hôm nay, ngày chưa tới', async () => {
  const ctx = await seeded();
  const days = calendar(ctx, '2026-12-07', '2026-12-20', '2026-12-15');
  const at = (d: string) => days.find((x) => x.date === `2026-12-${d}`)!;
  expect(at('09')).toMatchObject({ spent: 140, n: 3, state: 'done' });
  expect(at('10').state).toBe('miss');
  expect(at('15').state).toBe('today');
  expect(at('16').state).toBe('future');
  expect(days).toHaveLength(14);
  const an = calendar(ctx, '2026-12-07', '2026-12-20', '2026-12-15', 'Ăn');
  expect(an.find((x) => x.date === '2026-12-09')!.spent).toBe(75);
  expect(entryStatus(ctx, '2026-12-15')).toEqual({ last: '2026-12-14', missing: ['2026-12-10'] });
});

test('FIN-CAL chi tiết ngày nhóm bữa ăn thành Ăn, nhóm nhiều tiền trước', async () => {
  const ctx = await seeded();
  const g = dayEntries(ctx, '2026-12-09');
  expect(g.map((x) => [x.group, x.total])).toEqual([
    ['Ăn', 75],
    ['Cầu lông', 65],
  ]);
  expect(g[0].items.map((e) => e.cat)).toEqual(['Ăn sáng', 'Ăn trưa']);
});

test('FIN-CAL chưa có khoản chi nào', async () => {
  const ctx = await finCtx();
  expect(entryStatus(ctx, '2026-12-15')).toEqual({ last: null, missing: [] });
});

test('FIN-CAL-UI lịch ở Thống kê: chạm ngày, lọc mục, thêm khoản cho ngày', async () => {
  const user = userEvent.setup();
  navigate('/finance/stats');
  render(<FinanceApp services={{ ctx: await seeded() }} />);
  const card = screen.getByRole('heading', { name: 'Lịch chi' }).closest('section')!;
  expect(card).toHaveTextContent('Đã nhập đến 14/12 · trống 1 ngày');
  expect(within(card).getByRole('button', { name: 'Ngày 10/12: chưa nhập' })).toHaveClass('miss');
  expect(within(card).getByRole('button', { name: 'Ngày 16/12: chưa tới' })).toBeDisabled();
  await user.click(within(card).getByRole('button', { name: 'Ngày 9/12: 140' }));
  expect(card).toHaveTextContent('Thứ Tư 9/12');
  expect(within(card).getByRole('button', { name: /Ăn trưa · cơm/ })).toHaveTextContent('45');
  expect(within(card).getByRole('button', { name: /tiền sân/ })).toBeInTheDocument();
  await user.click(within(card).getByRole('button', { name: 'Cầu lông' }));
  expect(within(card).getByRole('button', { name: 'Ngày 9/12: 65' })).toBeInTheDocument();
  expect(within(card).getByRole('button', { name: 'Ngày 8/12: chưa nhập' })).toBeInTheDocument();
  await user.click(within(card).getByRole('button', { name: '＋ Thêm khoản cho ngày này' }));
  expect(route.value).toBe('/finance');
  expect(screen.getByLabelText('Ngày')).toHaveValue('2026-12-09');
});

test('FIN-CAL-UI tab Nhập có dòng đã nhập đến và các ngày trống', async () => {
  navigate('/finance');
  render(<FinanceApp services={{ ctx: await seeded() }} />);
  expect(document.querySelector('.entry-status')).toHaveTextContent(
    'Đã nhập đến 14/12 · trống 10/12',
  );
  expect(screen.getByLabelText('Ngày')).toHaveValue('2026-12-15');
});
