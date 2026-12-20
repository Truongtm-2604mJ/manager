import { render, screen, waitFor, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { navigate } from '../../../src/core/ui/router';
import { AddText, ConfirmButton, IconButton } from '../../../src/plan/ui/common';
import { loadSampleData } from '../../../src/plan/service/sample';
import { memoryServices } from '../../helpers/plan-app';

const now = () => new Date(2026, 5, 17, 9, 30);

beforeEach(() => {
  lang.value = 'vi';
  location.hash = '#/plan/today';
  navigate('/plan/today');
});

async function open(path: string) {
  const services = await memoryServices(now);
  await loadSampleData(services.ctx);
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  navigate(path);
  return services;
}

describe('IconButton', () => {
  test('tên truy cập và title là nhãn, biểu tượng bị ẩn khỏi trình đọc', () => {
    render(<IconButton icon="✏️" label="Sửa" onClick={() => {}} />);
    const b = screen.getByRole('button', { name: 'Sửa' });
    expect(b).toHaveClass('ib');
    expect(b).toHaveAttribute('title', 'Sửa');
    expect(b).toHaveTextContent(/^✏️$/);
    expect(within(b).getByText('✏️')).toHaveAttribute('aria-hidden', 'true');
    expect(b).not.toHaveAttribute('aria-pressed');
  });

  test('pressed đặt aria-pressed, tone danger thêm lớp danger, bấm gọi onClick', async () => {
    const onClick = vi.fn();
    render(<IconButton icon="☑" label="Sửa bước" pressed tone="danger" onClick={onClick} />);
    const b = screen.getByRole('button', { name: 'Sửa bước' });
    expect(b).toHaveAttribute('aria-pressed', 'true');
    expect(b).toHaveClass('ib', 'danger');
    await userEvent.click(b);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test('pressed=false vẫn hiện aria-pressed=false; disabled chặn bấm', async () => {
    const onClick = vi.fn();
    render(<IconButton icon="☑" label="X" pressed={false} disabled onClick={onClick} />);
    const b = screen.getByRole('button', { name: 'X' });
    expect(b).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(b);
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe('ConfirmButton có icon', () => {
  test('nút đầu chỉ là biểu tượng, hàng xác nhận vẫn là chữ', async () => {
    const onConfirm = vi.fn();
    render(<ConfirmButton icon="🗑" label="Xóa" confirmLabel="Xóa thật" onConfirm={onConfirm} />);
    const b = screen.getByRole('button', { name: 'Xóa' });
    expect(b).toHaveClass('ib', 'danger');
    expect(b).toHaveTextContent(/^🗑$/);
    await userEvent.click(b);
    expect(onConfirm).not.toHaveBeenCalled();
    const yes = screen.getByRole('button', { name: 'Xóa thật' });
    expect(yes).toHaveTextContent('Xóa thật');
    expect(yes).not.toHaveClass('ib');
    expect(screen.getByRole('button', { name: 'Hủy' })).toBeInTheDocument();
    await userEvent.click(yes);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  test('không có icon thì giữ nút chữ như cũ', () => {
    render(<ConfirmButton label="Xóa" confirmLabel="Xóa thật" onConfirm={() => {}} />);
    const b = screen.getByRole('button', { name: 'Xóa' });
    expect(b).not.toHaveClass('ib');
    expect(b).toHaveTextContent('Xóa');
  });
});

test('AddText: chữ hiện bắt đầu bằng ＋ nhưng tên truy cập không có ＋', () => {
  render(
    <button type="button">
      <AddText>Thêm khối</AddText>
    </button>,
  );
  const b = screen.getByRole('button', { name: 'Thêm khối' });
  expect(b.textContent?.startsWith('＋')).toBe(true);
  const glyph = b.querySelector('span[aria-hidden="true"]');
  expect(glyph?.textContent).toMatch(/^＋/);
  expect(b.firstElementChild).toBe(glyph);
});

test('Việc ngày: dòng không còn ✏️ 🗑, tên mở sửa, xóa nằm trong form sửa (hàng xác nhận là chữ), Thêm việc có ＋', async () => {
  await open('/plan/day/2026-06-17/plan');
  const list = await screen.findByRole('list', { name: 'Đã lên kế hoạch' });
  const row = within(list).getAllByRole('listitem')[0];
  expect(within(row).queryByRole('button', { name: 'Sửa' })).toBeNull();
  expect(within(row).queryByRole('button', { name: 'Xóa' })).toBeNull();
  expect(within(row).queryByText('✏️')).toBeNull();
  expect(within(row).queryByText('🗑')).toBeNull();
  await userEvent.click(within(row).getByRole('button', { name: /^Mẫu: / }));
  const del = within(row).getByRole('button', { name: 'Xóa' });
  expect(del).toHaveClass('danger');
  await userEvent.click(del);
  expect(within(row).getByRole('button', { name: 'Xóa việc này' })).toHaveTextContent(
    'Xóa việc này',
  );
  const add = screen.getByRole('button', { name: 'Thêm việc' });
  expect(add.textContent?.startsWith('＋')).toBe(true);
});

test('Cuộc sống: nút Sửa lĩnh vực/mốc là biểu tượng có aria-pressed, xóa là 🗑, thêm có ＋', async () => {
  await open('/plan/life');
  const areas = await screen.findByRole('region', { name: 'Lĩnh vực cuộc sống' });
  const toggle = within(areas).getByRole('button', { name: 'Sửa Lĩnh vực cuộc sống' });
  expect(toggle).toHaveClass('ib');
  expect(toggle).toHaveTextContent(/^✏️$/);
  expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await userEvent.click(toggle);
  const done = within(areas).getByRole('button', { name: 'Xong Lĩnh vực cuộc sống' });
  expect(done).toHaveAttribute('aria-pressed', 'true');
  expect(done).toHaveAttribute('title', 'Xong Lĩnh vực cuộc sống');
  const del = within(areas).getAllByRole('button', { name: /^Xóa lĩnh vực / })[0];
  expect(del).toHaveClass('ib', 'danger');
  expect(del).toHaveTextContent(/^🗑$/);
  await userEvent.click(del);
  expect(within(areas).getByRole('button', { name: 'Xác nhận xóa' })).toHaveTextContent(
    'Xác nhận xóa',
  );
  const addArea = within(areas).getAllByRole('button', { name: 'Thêm lĩnh vực' })[0];
  expect(addArea.textContent?.startsWith('＋')).toBe(true);

  const ms = screen.getByRole('region', { name: 'Mốc' });
  const msToggle = within(ms).getByRole('button', { name: 'Sửa Mốc' });
  expect(msToggle).toHaveClass('ib');
  await userEvent.click(msToggle);
  expect(within(ms).getByRole('button', { name: 'Thêm mốc' }).textContent?.startsWith('＋')).toBe(
    true,
  );
  expect(within(ms).getAllByRole('button', { name: /^Xóa mốc / })[0]).toHaveClass('ib');
  const down = within(ms).getAllByRole('button', { name: /^Chuyển mốc .* xuống$/ })[0];
  expect(down).toHaveClass('ib');
  expect(down).toHaveTextContent(/^↓$/);
  expect(down).toHaveAttribute('title', down.getAttribute('aria-label') ?? '');

  expect(screen.getByRole('button', { name: 'Thêm mục tiêu trung hạn' })).toHaveTextContent(/^＋$/);
});

test('Tuần: việc tuần chỉ còn ☑ (aria-pressed), không có ✏️ 🗑; khối có ✏️ 🗑 + ＋ Thêm khối', async () => {
  await open('/plan/week/demo-cycle/3');
  const b = await screen.findByRole('button', { name: 'Thêm khối' });
  expect(b.textContent?.startsWith('＋')).toBe(true);
  const steps = (await screen.findAllByRole('button', { name: 'Đổi bước của tuần' }))[0];
  expect(steps).toHaveClass('ib');
  expect(steps).toHaveTextContent(/^☑$/);
  expect(steps).toHaveAttribute('aria-pressed', 'false');
  const item = steps.closest('li') as HTMLElement;
  expect(within(item).queryByRole('button', { name: 'Sửa' })).toBeNull();
  expect(within(item).queryByRole('button', { name: 'Xóa' })).toBeNull();
  expect(within(item).queryByText('✏️')).toBeNull();
  expect(within(item).queryByText('🗑')).toBeNull();
  await userEvent.click(steps);
  await waitFor(() => expect(steps).toHaveAttribute('aria-pressed', 'true'));
});

test('Tuần: dòng khối có ✏️ 🗑 là nút biểu tượng, xóa vẫn hỏi xác nhận bằng chữ', async () => {
  await open('/plan/week/demo-cycle/3');
  const row = await screen.findByTestId('block-demo-block-1');
  const edit = within(row).getByRole('button', { name: 'Sửa' });
  const del = within(row).getByRole('button', { name: 'Xóa' });
  expect(edit).toHaveClass('ib');
  expect(edit).toHaveTextContent(/^✏️$/);
  expect(del).toHaveClass('ib', 'danger');
  expect(del).toHaveTextContent(/^🗑$/);
  await userEvent.click(del);
  const yes = within(row).getByRole('button', { name: /^Xóa khối/ });
  expect(yes).not.toHaveClass('ib');
  expect(yes.textContent).toMatch(/^Xóa khối/);
});
