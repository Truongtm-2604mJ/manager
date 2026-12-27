import { render, screen, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { lang } from '../../src/core/i18n/i18n';
import { navigate } from '../../src/core/ui/router';
import type { Period } from '../../src/finance/model/types';
import { addEntry, savePeriod } from '../../src/finance/service';
import { FinanceApp } from '../../src/finance/ui/FinanceApp';
import { finCtx } from '../helpers/finance';

beforeEach(() => {
  lang.value = 'vi';
});

async function seeded() {
  const ctx = await finCtx();
  await savePeriod(ctx, { id: '2026-11', start: '2026-11-02', alloc: { '1': 4000 } });
  await addEntry(ctx, { kind: 'spend', cat: 'Nhà', amount: 300, date: '2026-11-10', note: 'Mạng' });
  await addEntry(ctx, { kind: 'spend', cat: 'Nhà', amount: 400, date: '2026-12-08', note: 'Điện' });
  await addEntry(ctx, { kind: 'spend', cat: 'TD', amount: 45, date: '2026-12-09' });
  await addEntry(ctx, { kind: 'income', amount: 15000, date: '2026-12-05' });
  return ctx;
}

test('FIN-STAT-UI KPI, chi tiết mở từng khoản, chọn kỳ cũ', async () => {
  const user = userEvent.setup();
  navigate('/finance/stats');
  render(<FinanceApp services={{ ctx: await seeded() }} />);
  const kpi = (name: string) => screen.getByText(name).closest('.kpi')!;
  expect(kpi('Tổng chi')).toHaveTextContent('445');
  expect(kpi('Chi trung bình / ngày')).toHaveTextContent('49,444');
  expect(kpi('Thu nhập')).toHaveTextContent('15.000');
  const nha = screen.getByRole('button', { name: /Nhà · 1 khoản/ });
  expect(nha).toHaveAttribute('aria-expanded', 'false');
  await user.click(nha);
  expect(screen.getByText('8/12 · Điện')).toBeInTheDocument();
  expect(screen.getAllByRole('img').length).toBeGreaterThanOrEqual(3);
  await user.selectOptions(screen.getByRole('combobox', { name: 'Kỳ' }), '2026-11');
  expect(kpi('Tổng chi')).toHaveTextContent('300');
  expect(screen.queryByText('8/12 · Điện')).toBeNull();
});

test('FIN-STAT-UI chưa có kỳ thì báo, không lỗi', async () => {
  navigate('/finance/stats');
  render(<FinanceApp services={{ ctx: await finCtx() }} />);
  expect(screen.getByText('Chưa có kỳ nào.')).toBeInTheDocument();
});

test('FIN-STAT-UI Số dư có thẻ Chi kỳ này, chỉ kỳ hiện tại, không so kỳ trước', async () => {
  navigate('/finance/balance');
  render(<FinanceApp services={{ ctx: await seeded() }} />);
  const card = screen.getByRole('heading', { name: 'Chi kỳ này' }).closest('section')!;
  expect(card).toHaveTextContent('Chi (nghìn đồng) · 2026-12');
  expect(card).not.toHaveTextContent('so với');
  const nha = within(card).getByText('Nhà').closest('li')!;
  expect(nha).not.toHaveClass('over');
  expect(nha).toHaveTextContent('400');
  expect(within(card).queryByText('Cầu lông')).toBeNull();
  expect(card).toHaveTextContent('Tổng chi445');
  expect(card).not.toHaveTextContent('trước');
});

test('FIN-MONTH-UI tạo kỳ, nhập lương, chia lọ với Lọ 5 còn lại', async () => {
  const user = userEvent.setup();
  const ctx = await finCtx();
  await savePeriod(ctx, { id: '2026-12', start: '2026-12-07', alloc: { '1': 5000, '2': 1000 } });
  navigate('/finance/month');
  render(<FinanceApp services={{ ctx }} />);
  expect(screen.getByLabelText('Thứ Hai đầu tiên của kỳ')).toHaveValue('2027-01-04');
  expect(screen.getByText('Kỳ 2027-01: 4/1 – 7/2 (5 tuần)')).toBeInTheDocument();
  await user.click(screen.getByRole('checkbox', { name: 'Lọ 2 Tự do' }));
  await user.click(screen.getByRole('button', { name: 'Tạo kỳ' }));
  expect(screen.getByText(/Đã tạo kỳ 2027-01/)).toBeInTheDocument();
  const p = ctx.store.get<Period>('periods', '2027-01')!;
  expect(p).toMatchObject({ start: '2027-01-04', weeks: 5, auto: false });
  expect(p.open['2']).toBe(0);
  await user.click(screen.getByRole('button', { name: 'Tạo kỳ' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Kỳ này đã có.');

  await user.type(screen.getByRole('textbox', { name: 'Số tiền (nghìn đồng)' }), '18000');
  await user.click(screen.getByRole('button', { name: 'Thưởng' }));
  expect(screen.getByRole('textbox', { name: 'Loại' })).toHaveValue('Thưởng');
  await user.click(screen.getByRole('button', { name: 'Lưu lương' }));
  expect(screen.getByText('Thu tháng 2026-12: 18.000')).toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'Lọ 1 Cần thiết' })).toHaveValue('5000');
  expect(screen.getByText('Lọ 5 GT còn lại: 12.000')).toBeInTheDocument();
  const j3 = screen.getByRole('textbox', { name: 'Lọ 3 Giáo dục' });
  await user.type(j3, '2000');
  expect(screen.getByText('Lọ 5 GT còn lại: 10.000')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Lưu chia lọ' }));
  expect(screen.getByText('Đã lưu chia lọ tháng 2026-12.')).toBeInTheDocument();
  expect(ctx.store.get<Period>('periods', '2026-12')!.alloc).toMatchObject({
    '1': 5000,
    '2': 1000,
    '3': 2000,
  });
});

test('FIN-FUND-UI tạo quỹ, ghi trừ, xóa rồi hoàn tác', async () => {
  const user = userEvent.setup();
  navigate('/finance/funds');
  render(<FinanceApp services={{ ctx: await finCtx() }} />);
  expect(screen.getByText('Chưa có quỹ nào. Bấm ＋ để tạo.')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Thêm quỹ' }));
  await user.type(screen.getByRole('textbox', { name: 'Tên quỹ mới' }), 'Du lịch');
  await user.type(
    screen.getByRole('textbox', { name: 'Số dư ban đầu (nghìn đồng, có thể bỏ trống)' }),
    '500',
  );
  await user.click(screen.getByRole('button', { name: 'Tạo quỹ' }));
  expect(screen.getByRole('combobox', { name: 'Quỹ' })).toHaveValue(
    screen.getByRole('option', { name: 'Du lịch' }).getAttribute('value'),
  );
  expect(screen.getByText('500', { selector: 'b' })).toBeInTheDocument();
  await user.type(screen.getByRole('textbox', { name: 'Số tiền (nghìn đồng)' }), '120');
  await user.type(screen.getByRole('textbox', { name: 'Ghi chú' }), 'vé');
  await user.click(screen.getByRole('button', { name: 'Lưu vào quỹ' }));
  expect(screen.getByText('380', { selector: 'b' })).toBeInTheDocument();
  expect(screen.getByText('còn 380')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /Xóa dòng .* vé/ }));
  expect(screen.getByText('500', { selector: 'b' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Hoàn tác' }));
  expect(screen.getByText('380', { selector: 'b' })).toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Thêm quỹ' }));
  await user.type(screen.getByRole('textbox', { name: 'Tên quỹ mới' }), 'du LỊCH');
  await user.click(screen.getByRole('button', { name: 'Tạo quỹ' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Đã có quỹ tên này.');
});

test('FIN-SET-UI ⚙ mở Cài đặt Chi tiêu, bấm lại thì về Nhập', async () => {
  const user = userEvent.setup();
  navigate('/finance');
  render(<FinanceApp services={{ ctx: await finCtx() }} />);
  const gear = screen.getByRole('button', { name: 'Cài đặt Chi tiêu' });
  await user.click(gear);
  expect(screen.getByRole('heading', { level: 1, name: 'Cài đặt Chi tiêu' })).toBeInTheDocument();
  expect(screen.getByText(/app mới không ghi vào Sheet cũ/)).toBeInTheDocument();
  await user.click(gear);
  expect(screen.getByRole('heading', { level: 1, name: 'Nhập' })).toBeInTheDocument();
});

test('FIN-SAMPLE-UI nạp mẫu trong ⚙ rồi xem Số dư, xóa mẫu', async () => {
  const user = userEvent.setup();
  navigate('/finance/settings');
  const ctx = await finCtx('2026-12-23T03:00:00Z');
  render(<FinanceApp services={{ ctx }} />);
  await user.click(screen.getByRole('button', { name: 'Nạp dữ liệu mẫu' }));
  expect(await screen.findByText(/Đã nạp \d+ khoản mẫu/)).toBeInTheDocument();
  await user.click(screen.getByRole('link', { name: 'Số dư' }));
  expect(screen.getByRole('heading', { name: 'Chi kỳ này' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Cài đặt Chi tiêu' }));
  await user.click(await screen.findByRole('button', { name: 'Xóa dữ liệu mẫu' }));
  await user.click(screen.getByRole('button', { name: 'Xóa thật' }));
  expect(await screen.findByText('Đã xóa dữ liệu mẫu.')).toBeInTheDocument();
  expect(ctx.store.all('entries')).toHaveLength(0);
});
