import { render, screen, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { lang } from '../../src/core/i18n/i18n';
import { navigate } from '../../src/core/ui/router';
import { JARMAP } from '../../src/finance/model/schema';
import {
  accountValues,
  addEntry,
  addFundRow,
  createFund,
  fundFlow,
  fundLinks,
  ledger,
  reconcile,
  savePeriod,
  setAccount,
} from '../../src/finance/service';
import { FinanceApp } from '../../src/finance/ui/FinanceApp';
import { finCtx } from '../helpers/finance';

beforeEach(() => {
  lang.value = 'vi';
});

// Hôm nay 15/12/2026; kỳ 2026-12 bắt đầu 07/12.
async function base() {
  const ctx = await finCtx();
  await savePeriod(ctx, { id: '2026-12', start: '2026-12-07', alloc: { '4': 8000, '5': 3000 } });
  await setAccount(ctx, 'VCB', 10000);
  await setAccount(ctx, 'VTM', 5000);
  return ctx;
}
const row = (ctx: Awaited<ReturnType<typeof base>>) => ledger(ctx).at(-1)!;
const acct = (ctx: Awaited<ReturnType<typeof base>>, id: string) =>
  accountValues(ctx).find((a) => a.id === id)!.value;

test('FIN-CAT mục mới trừ Lọ 5; Chênh lệch không có nút trong lưới', async () => {
  expect([JARMAP['Mua sắm'], JARMAP['Giải trí'], JARMAP['Hiếu hỉ'], JARMAP['Chênh lệch']]).toEqual([
    5, 5, 5, 5,
  ]);
  const ctx = await base();
  await addEntry(ctx, { kind: 'spend', cat: 'Mua sắm', amount: 500, date: '2026-12-10' });
  expect(row(ctx).spentCat['Mua sắm']).toBe(500);
  expect(row(ctx).close[5]).toBe(2500);
  navigate('/finance');
  render(<FinanceApp services={{ ctx }} />);
  const grid = screen.getByRole('group', { name: 'Mục chi' });
  const names = within(grid)
    .getAllByRole('button')
    .map((b) => b.textContent);
  expect(names).toHaveLength(12);
  expect(names).toEqual(expect.arrayContaining(['Mua sắm', 'Giải trí', 'Hiếu hỉ']));
  expect(names).not.toContain('Chênh lệch');
});

test('FIN-FUND-LINK gửi vào quỹ trừ tài khoản và lọ, rút ra cộng; không tính là chi', async () => {
  const ctx = await base();
  const f = await createFund(ctx, 'Bố mẹ giữ', 161000);
  expect(acct(ctx, 'VCB')).toBe(10000); // số dư ban đầu không gắn tài khoản
  await addFundRow(ctx, f.id, {
    kind: 'in',
    amount: 8000,
    date: '2026-12-08',
    note: 'Gửi về',
    acct: 'VCB',
    jar: 4,
  });
  expect(acct(ctx, 'VCB')).toBe(2000);
  expect(row(ctx).close[4]).toBe(0);
  await addFundRow(ctx, f.id, {
    kind: 'out',
    amount: 2000,
    date: '2026-12-12',
    acct: 'VTM',
    jar: 5,
  });
  expect(acct(ctx, 'VTM')).toBe(7000);
  expect(row(ctx).close[5]).toBe(5000);
  expect(row(ctx).chi).toBe(0);
  expect(row(ctx).fund).toEqual({ 1: 0, 2: 0, 3: 0, 4: -8000, 5: 2000 });
  expect(fundFlow(ctx, '2026-12-07', '2027-01-03')).toEqual({ in: 8000, out: 2000 });
  expect(fundLinks(ctx, f.id, 'out')).toEqual({ acct: 'VTM', jar: 5 });
  expect(fundLinks(ctx, f.id, 'in')).toEqual({ acct: 'VCB', jar: 4 });
  await expect(
    addFundRow(ctx, f.id, { kind: 'in', amount: 1, date: '2026-12-12', jar: 9 as never }),
  ).rejects.toMatchObject({ code: 'finance.bad_jar' });
});

test('FIN-RECONCILE ghi khoản Chênh lệch = thật − app, chênh 0 không ghi', async () => {
  const ctx = await base();
  await addEntry(ctx, { kind: 'spend', cat: 'Nhà', amount: 300, date: '2026-12-10' });
  expect(acct(ctx, 'VTM')).toBe(4700);
  const e = await reconcile(ctx, 'VTM', 2485);
  expect(e).toMatchObject({ cat: 'Chênh lệch', amount: -2215, acct: 'VTM', date: '2026-12-15' });
  expect(acct(ctx, 'VTM')).toBe(2485);
  expect(row(ctx).spentCat['Chênh lệch']).toBe(2215);
  expect(row(ctx).chi).toBe(2515);
  expect(await reconcile(ctx, 'VTM', 2485)).toBeNull();
  const fresh = await finCtx();
  await expect(reconcile(fresh, 'VTM', 1)).rejects.toMatchObject({
    code: 'finance.acct_not_set',
  });
});

test('FIN-RECONCILE-UI đối chiếu ở Số dư: thấy chênh lệch rồi ghi', async () => {
  const user = userEvent.setup();
  const ctx = await base();
  navigate('/finance/balance');
  render(<FinanceApp services={{ ctx }} />);
  await user.click(screen.getByRole('button', { name: 'Đặt số dư VTM' }));
  const input = screen.getByLabelText('Số dư thật trong ngân hàng (nghìn đồng)');
  await user.clear(input);
  await user.type(input, '4800');
  expect(screen.getByText('Chênh lệch so với app: −200')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Ghi khoản chênh lệch' }));
  expect(screen.getByText('Đã ghi khoản chênh lệch −200.')).toBeInTheDocument();
  expect(acct(ctx, 'VTM')).toBe(4800);
});

test('FIN-FUND-LINK-UI form quỹ chọn tài khoản và lọ, dòng ghi hiện VCB · Lọ 4', async () => {
  const user = userEvent.setup();
  const ctx = await base();
  await createFund(ctx, 'Bố mẹ giữ');
  navigate('/finance/funds');
  render(<FinanceApp services={{ ctx }} />);
  await user.click(screen.getByRole('radio', { name: 'Gửi vào (+)' }));
  await user.type(screen.getByLabelText('Số tiền (nghìn đồng)'), '8000');
  await user.click(screen.getByRole('radio', { name: 'VCB' }));
  await user.selectOptions(screen.getByRole('combobox', { name: 'Lọ' }), '4');
  expect(screen.getByText('Gửi vào: trừ tài khoản và lọ đã chọn.')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Lưu vào quỹ' }));
  expect(screen.getByText(/VCB · Lọ 4 · còn 8\.000/)).toBeInTheDocument();
  expect(acct(ctx, 'VCB')).toBe(2000);
  navigate('/finance/stats');
  expect(
    await screen.findByText('Quỹ trong kỳ: gửi vào 8.000 · rút ra 0 (không tính vào thu chi)'),
  ).toBeInTheDocument();
});
