import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { navigate } from '../../../src/core/ui/router';
import type { DiaryEntry } from '../../../src/plan/model/types';
import { deleteDiary, saveDiary } from '../../../src/plan/service/diary';
import { loadSampleData } from '../../../src/plan/service/sample';
import { memoryServices } from '../../helpers/plan-app';

const now = () => new Date(2026, 5, 17, 21, 0); // 2026-06-17

beforeEach(() => {
  lang.value = 'vi';
  location.hash = '#/plan/today';
  navigate('/plan/today');
});

async function open(
  path: string,
  sample = false,
  seed?: (ctx: Awaited<ReturnType<typeof memoryServices>>['ctx']) => Promise<void>,
) {
  const services = await memoryServices(now);
  if (sample) await loadSampleData(services.ctx);
  if (seed) await seed(services.ctx);
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  navigate(path);
  return services;
}

const entry = (ctx: Awaited<ReturnType<typeof open>>['ctx'], d: string) =>
  ctx.store.get<DiaryEntry>('diary', d);

function paste(el: HTMLElement, value: string) {
  fireEvent.input(el, { target: { value } });
}

test('FR-DIARY-01 viết cho ngày đã qua', async () => {
  const { ctx } = await open('/plan/diary/2026-06-10');
  await screen.findByRole('heading', { name: 'Nhật ký ngày 2026-06-10' });
  await userEvent.type(screen.getByLabelText(/^Tiêu đề/), 'Chuyến đi');
  await userEvent.type(screen.getByLabelText(/^Nội dung/), 'Trời đẹp');
  expect(screen.getByText('9/120')).toBeTruthy();
  await userEvent.click(screen.getByRole('button', { name: 'Lưu' }));
  await screen.findByText('Đã lưu nhật ký.');
  expect(entry(ctx, '2026-06-10')).toMatchObject({ title: 'Chuyến đi', body: 'Trời đẹp' });
});

test('FR-DIARY-01 vượt giới hạn báo trước khi lưu, không mất chữ', async () => {
  const { ctx } = await open('/plan/diary/2026-06-10');
  await screen.findByRole('heading', { name: 'Nhật ký ngày 2026-06-10' });
  const title = screen.getByLabelText(/^Tiêu đề/) as HTMLInputElement;
  paste(title, 'a'.repeat(121));
  expect(await screen.findByRole('alert')).toHaveTextContent('tối đa 120');
  expect(screen.getByRole('button', { name: 'Lưu' })).toBeDisabled();
  expect(title.value).toHaveLength(121);
  paste(title, 'a'.repeat(120));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Lưu' })).toBeEnabled());
  const body = screen.getByLabelText(/^Nội dung/) as HTMLTextAreaElement;
  paste(body, 'b'.repeat(10_001));
  expect(await screen.findByRole('alert')).toHaveTextContent('tối đa 10000');
  expect(screen.getByRole('button', { name: 'Lưu' })).toBeDisabled();
  expect(body.value).toHaveLength(10_001);
  expect(entry(ctx, '2026-06-10')).toBeUndefined();
});

test('FR-DIARY-01 đếm theo NFC như dịch vụ', async () => {
  await open('/plan/diary/2026-06-10');
  await screen.findByRole('heading', { name: 'Nhật ký ngày 2026-06-10' });
  // 120 chữ "ệ" tách dấu (2 điểm mã mỗi chữ) chỉ còn 120 sau NFC.
  paste(screen.getByLabelText(/^Tiêu đề/), 'e\u0323\u0302'.repeat(120));
  expect(screen.getByText('120/120')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Lưu' })).toBeEnabled();
});

test('FR-DIARY-02 tìm không phân biệt hoa thường và dấu', async () => {
  await open('/plan/diary', true, async (c) => {
    await saveDiary(c, '2026-06-02', { title: 'Nhật ký', body: 'Buổi tối yên tĩnh' });
  });
  await screen.findByRole('heading', { name: 'Nhật ký', level: 1 });
  await userEvent.type(screen.getByLabelText('Tìm trong nhật ký'), 'nhat ky');
  const results = await screen.findByRole('region', { name: 'Kết quả tìm kiếm' });
  expect(results.textContent).toContain('Nhật ký');
  expect(results.textContent).toContain('2/6/2026');
});

test('FR-DIARY-02 duyệt theo tháng', async () => {
  const { ctx } = await open('/plan/diary');
  await saveDiary(ctx, '2026-06-05', { title: 'Sáu' });
  await saveDiary(ctx, '2026-05-20', { title: 'Năm' });
  await screen.findByText('Sáu');
  expect(screen.getByText('Tháng 6/2026')).toBeTruthy();
  expect(screen.queryByText('Năm')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Tháng trước' }));
  await screen.findByText('Năm');
  expect(screen.getByText('Tháng 5/2026')).toBeTruthy();
  expect(screen.queryByText('Sáu')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Tháng sau' }));
  await screen.findByText('Sáu');
});

test('FR-DIARY-03 xóa rồi khôi phục', async () => {
  const { ctx } = await open('/plan/diary/2026-06-10', false, async (c) => {
    await saveDiary(c, '2026-06-10', { title: 'Tạm', body: 'x' });
  });
  await screen.findByDisplayValue('Tạm');
  await userEvent.click(screen.getByRole('button', { name: 'Xóa' }));
  await userEvent.click(screen.getByRole('button', { name: 'Xóa nhật ký này' }));
  await screen.findByText('Đã xóa nhật ký ngày 2026-06-10.');
  expect(entry(ctx, '2026-06-10')).toBeUndefined();
  await userEvent.click(screen.getByRole('button', { name: 'Hoàn tác' }));
  await waitFor(() => expect(entry(ctx, '2026-06-10')?.title).toBe('Tạm'));
});

test('FR-DIARY-03 danh sách tháng liệt kê mục xóa trong 30 ngày và khôi phục được', async () => {
  const { ctx } = await open('/plan/diary');
  await saveDiary(ctx, '2026-06-05', { title: 'Cũ' });
  await deleteDiary(ctx, '2026-06-05');
  const recent = await screen.findByRole('region', { name: 'Đã xóa' });
  expect(recent.textContent).toContain('Cũ');
  await userEvent.click(screen.getByRole('button', { name: /Khôi phục/ }));
  await waitFor(() => expect(entry(ctx, '2026-06-05')?.title).toBe('Cũ'));
  expect(screen.queryByRole('region', { name: 'Đã xóa' })).toBeNull();
});

test('FR-DIARY-03 ngày có mục trong thùng rác: phải khôi phục rồi mới viết', async () => {
  await open('/plan/diary/2026-06-10', false, async (c) => {
    await saveDiary(c, '2026-06-10', { title: 'Cũ' });
    await deleteDiary(c, '2026-06-10');
  });
  await screen.findByText(/đang ở thùng rác/);
  expect(screen.getByRole('button', { name: 'Lưu' })).toBeDisabled();
  await userEvent.click(screen.getByRole('button', { name: 'Khôi phục' }));
  await screen.findByDisplayValue('Cũ');
  expect(screen.getByRole('button', { name: 'Lưu' })).toBeEnabled();
});

test('FR-DIARY-01 ngày không hợp lệ báo thân thiện', async () => {
  await open('/plan/diary/2026-13-45');
  expect(await screen.findByRole('alert')).toHaveTextContent('Ngày không hợp lệ');
});

test('FR-REV-02 tổng kết ngày có lối tắt viết nhật ký', async () => {
  await open('/plan/day/2026-06-17/review');
  await screen.findByRole('heading', { name: 'Tổng kết ngày' });
  await userEvent.click(screen.getByRole('link', { name: 'Viết nhật ký' }));
  expect(location.hash).toBe('#/plan/diary/2026-06-17');
  await screen.findByRole('heading', { name: 'Nhật ký ngày 2026-06-17' });
});

test('FR-DIARY-03 mục xóa quá 30 ngày vẫn được liệt kê và khôi phục', async () => {
  const { ctx } = await open('/plan/diary', false, async (c) => {
    await saveDiary(c, '2026-04-01', { title: 'Rất cũ' });
    await deleteDiary(c, '2026-04-01');
    const r = c.store.get<DiaryEntry>('diary', '2026-04-01', { includeTrashed: true })!;
    await c.store.put('diary', { ...r, deletedAt: new Date(2026, 4, 17).toISOString() });
  });
  const recent = await screen.findByRole('region', { name: 'Đã xóa' });
  expect(recent.textContent).toContain('Rất cũ');
  await userEvent.click(screen.getByRole('button', { name: /Khôi phục/ }));
  await waitFor(() => expect(entry(ctx, '2026-04-01')?.title).toBe('Rất cũ'));
});

test('FR-DIARY-01 rời ô là lưu; rời màn hình không mất chữ', async () => {
  const { ctx } = await open('/plan/diary/2026-06-10');
  await screen.findByRole('heading', { name: 'Nhật ký ngày 2026-06-10' });
  await userEvent.type(screen.getByLabelText(/^Nội dung/), 'Chưa bấm Lưu');
  await userEvent.tab();
  await waitFor(() => expect(entry(ctx, '2026-06-10')?.body).toBe('Chưa bấm Lưu'));
  navigate('/plan/diary');
  expect(entry(ctx, '2026-06-10')?.body).toBe('Chưa bấm Lưu');
});

test('FR-DIARY-01 vượt giới hạn: rời ô không lưu, chữ vẫn còn', async () => {
  const { ctx } = await open('/plan/diary/2026-06-10');
  await screen.findByRole('heading', { name: 'Nhật ký ngày 2026-06-10' });
  const body = screen.getByLabelText(/^Nội dung/) as HTMLTextAreaElement;
  paste(body, 'b'.repeat(10_001));
  body.focus();
  body.blur();
  expect(entry(ctx, '2026-06-10')).toBeUndefined();
  expect(body.value).toHaveLength(10_001);
  expect(screen.getByRole('alert')).toBeTruthy();
});

test('FR-DIARY-02 tìm "duong" ra "đường"', async () => {
  await open('/plan/diary', false, async (c) => {
    await saveDiary(c, '2026-06-02', { title: 'Đi trên đường' });
  });
  await userEvent.type(await screen.findByLabelText('Tìm trong nhật ký'), 'duong');
  const results = await screen.findByRole('region', { name: 'Kết quả tìm kiếm' });
  expect(results.textContent).toContain('Đi trên đường');
});

test('FR-DIARY-01 Lưu không bị khóa khi lưu-khi-rời-ô đang chạy, để cú bấm không mất', async () => {
  const { ctx } = await open('/plan/diary/2026-06-10');
  await screen.findByRole('heading', { name: 'Nhật ký ngày 2026-06-10' });
  const put = ctx.store.put.bind(ctx.store);
  let release = () => {};
  const gate = new Promise<void>((r) => (release = r));
  ctx.store.put = (async (...args: Parameters<typeof put>) => {
    await gate;
    return put(...args);
  }) as typeof ctx.store.put;
  const title = screen.getByLabelText(/^Tiêu đề/) as HTMLInputElement;
  paste(title, 'Nhật ký thử');
  fireEvent.blur(title);
  // Trình duyệt: nhấn chuột làm ô mất tiêu điểm (bắt đầu lưu), nhả chuột mới sinh cú bấm. Nút bị
  // khóa giữa hai lúc đó thì cú bấm bị nuốt.
  await new Promise((r) => setTimeout(r, 20));
  expect(screen.getByRole('button', { name: 'Lưu' })).toBeEnabled();
  release();
  await waitFor(() => expect(entry(ctx, '2026-06-10')?.title).toBe('Nhật ký thử'));
});

test('FR-DIARY-02 hàng chọn tháng giữ bố cục riêng (month-picker, month-title)', async () => {
  await open('/plan/diary');
  const title = await screen.findByText(/Tháng 6/);
  expect(title.closest('.month-title')).not.toBeNull();
  expect(title.closest('.month-picker')).not.toBeNull();
});

test('UI-DIARY-01 ＋ Viết hôm nay cạnh tiêu đề mở nhật ký hôm nay', async () => {
  await open('/plan/diary');
  const h1 = await screen.findByRole('heading', { name: 'Nhật ký', level: 1 });
  const add = screen.getByRole('button', { name: 'Viết hôm nay' });
  expect(add).toHaveTextContent(/^＋$/);
  expect(add.closest('.screen-head')).toBe(h1.closest('.screen-head'));
  expect(screen.queryByRole('link', { name: 'Viết hôm nay' })).toBeNull();
  await userEvent.click(add);
  expect(location.hash).toBe('#/plan/diary/2026-06-17');
});

test('UI-DIARY-02 ‹ › đổi tháng, qua năm 12 → 1', async () => {
  await open('/plan/diary');
  await screen.findByText('Tháng 6/2026');
  const prev = screen.getByRole('button', { name: 'Tháng trước' });
  const next = screen.getByRole('button', { name: 'Tháng sau' });
  expect(prev).toHaveTextContent(/^‹$/);
  expect(next).toHaveTextContent(/^›$/);
  for (let i = 0; i < 6; i++) await userEvent.click(prev);
  await screen.findByText('Tháng 12/2025');
  await userEvent.click(next);
  await screen.findByText('Tháng 1/2026');
});

test('UI-DIARY-03 mỗi mục là hàng phẳng: ngày in đậm, nội dung dòng dưới', async () => {
  const { ctx } = await open('/plan/diary');
  await saveDiary(ctx, '2026-06-05', { title: 'Sáu' });
  const row = (await screen.findByText('Sáu')).closest('li') as HTMLElement;
  expect(row.querySelector('strong')?.textContent).toContain('5/6/2026');
  const line = row.querySelector('.meta') as HTMLElement;
  expect(line.textContent).toBe('Sáu');
  expect(row.querySelector('a')?.getAttribute('href')).toBe('#/plan/diary/2026-06-05');
  expect(row.className).toContain('flat-row');
});
