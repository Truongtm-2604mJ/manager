import { act, render, screen, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { lang } from '../../src/core/i18n/i18n';
import { navigate } from '../../src/core/ui/router';
import { FinanceApp } from '../../src/finance/ui/FinanceApp';
import { finCtx } from '../helpers/finance';

beforeEach(() => {
  lang.value = 'vi';
  navigate('/finance');
});

async function setup() {
  const ctx = await finCtx();
  render(<FinanceApp services={{ ctx }} />);
  return ctx;
}
const amountBox = () => screen.getByRole('textbox', { name: 'Số tiền (nghìn đồng)' });
const recent = () => screen.getByRole('heading', { name: 'Gần đây' }).closest('section')!;

test('FIN-ENTRY-UI ghi, sửa, xóa rồi hoàn tác một khoản', async () => {
  const user = userEvent.setup();
  await setup();
  await user.type(amountBox(), '45');
  expect(screen.getByText('= 45.000 đ')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Ăn trưa' }));
  expect(screen.getByRole('button', { name: 'Ăn trưa' })).toHaveAttribute('aria-pressed', 'true');
  await user.click(screen.getByRole('button', { name: 'Lưu' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Đã lưu.');
  expect(amountBox()).toHaveValue('');
  const row = within(recent()).getByRole('button', { name: /Ăn trưa/ });
  expect(row).toHaveTextContent('−45');
  expect(row).toHaveTextContent('VTM');

  await user.click(row);
  const dlg = screen.getByRole('dialog', { name: 'Sửa khoản' });
  const box = within(dlg).getByRole('textbox', { name: 'Số tiền (nghìn đồng)' });
  await user.clear(box);
  await user.type(box, '60');
  await user.click(within(dlg).getByRole('button', { name: 'Lưu' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(within(recent()).getByRole('button', { name: /Ăn trưa/ })).toHaveTextContent('−60');

  await user.click(within(recent()).getByRole('button', { name: /Ăn trưa/ }));
  await user.click(screen.getByRole('button', { name: 'Xóa' }));
  expect(within(recent()).queryByRole('button', { name: /Ăn trưa/ })).toBeNull();
  expect(screen.getByText('Đã xóa.')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Hoàn tác' }));
  expect(within(recent()).getByRole('button', { name: /Ăn trưa/ })).toHaveTextContent('−60');
});

test('FIN-ENTRY-UI mục TD tự chọn VCB; số tiền 0 báo lỗi mà không mất phần đã nhập', async () => {
  const user = userEvent.setup();
  await setup();
  await user.click(screen.getByRole('button', { name: 'TD' }));
  expect(screen.getByRole('combobox', { name: 'Tài khoản' })).toHaveValue('VCB');
  await user.type(amountBox(), '0');
  await user.click(screen.getByRole('button', { name: 'Lưu' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Số tiền phải là số lớn hơn 0.');
  expect(amountBox()).toHaveValue('0');
  expect(within(recent()).getByText('Chưa có khoản nào.')).toBeInTheDocument();
  await user.clear(amountBox());
  await user.type(amountBox(), '12');
  await user.click(screen.getByRole('button', { name: 'Lưu' }));
  expect(within(recent()).getByRole('button', { name: /TD/ })).toHaveTextContent('VCB');
});

test('FIN-ENTRY-UI chuyển khoản hiện một dòng; thu ghi vào Lương', async () => {
  const user = userEvent.setup();
  await setup();
  await user.click(screen.getByRole('radio', { name: 'Chuyển' }));
  await user.type(amountBox(), '100');
  await user.click(screen.getByRole('button', { name: 'Lưu' }));
  expect(within(recent()).getAllByRole('button')).toHaveLength(1);
  expect(within(recent()).getByRole('button', { name: /VTM → VCB/ })).toHaveTextContent('100');
  await user.click(screen.getByRole('radio', { name: 'Thu' }));
  expect(screen.queryByRole('button', { name: 'Ăn trưa' })).toBeNull();
  await user.type(amountBox(), '15000');
  await act(async () => {
    await user.click(screen.getByRole('button', { name: 'Lưu' }));
  });
  expect(within(recent()).getByRole('button', { name: /Lương/ })).toHaveTextContent('15.000');
});
