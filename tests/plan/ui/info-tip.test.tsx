import { render, waitFor, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { navigate } from '../../../src/core/ui/router';
import { loadSampleData } from '../../../src/plan/service/sample';
import { InfoTip } from '../../../src/plan/ui/InfoTip';
import { memoryServices } from '../../helpers/plan-app';

let tick = 0;
const now = () => new Date(2026, 5, 17, 9, 30, 0, tick++ % 900);

beforeEach(() => {
  lang.value = 'vi';
  location.hash = '#/plan/today';
  navigate('/plan/today');
});

async function open(path: string) {
  const services = await memoryServices(now);
  await loadSampleData(services.ctx);
  const view = render(<App services={Promise.resolve(services)} />);
  await within(view.container as HTMLElement).findByRole('heading', {
    level: 1,
    name: /\d{2}\/\d{2}\/\d{4}/,
  });
  navigate(path);
  return within(view.container.querySelector('main') as HTMLElement);
}

test('ⓘ mở hộp có tiêu đề, hai đoạn; focus vào Đã hiểu', async () => {
  const { container } = render(<InfoTip title="Cách tính điểm" text={'Đoạn một\n\nĐoạn hai'} />);
  const root = within(container as HTMLElement);
  await userEvent.click(root.getByRole('button', { name: 'Giải thích: Cách tính điểm' }));
  const dlg = root.getByRole('dialog', { name: 'Cách tính điểm' });
  expect(dlg.getAttribute('aria-modal')).toBe('true');
  expect(within(dlg).getByText('Đoạn một')).toBeInTheDocument();
  expect(within(dlg).getByText('Đoạn hai')).toBeInTheDocument();
  expect(within(dlg).getByRole('button', { name: 'Đã hiểu' })).toHaveFocus();
});

test('Esc đóng hộp và trả focus về ⓘ', async () => {
  const { container } = render(<InfoTip title="Tiêu đề" text="x" />);
  const root = within(container as HTMLElement);
  const tip = root.getByRole('button', { name: 'Giải thích: Tiêu đề' });
  await userEvent.click(tip);
  await userEvent.keyboard('{Escape}');
  expect(root.queryByRole('dialog')).toBeNull();
  expect(tip).toHaveFocus();
});

test('Esc vẫn đóng hộp khi focus đã rơi ra ngoài (bấm vào đoạn chữ)', async () => {
  const { container } = render(<InfoTip title="Tiêu đề" text="Đoạn chữ" />);
  const root = within(container as HTMLElement);
  const tip = root.getByRole('button', { name: 'Giải thích: Tiêu đề' });
  await userEvent.click(tip);
  await userEvent.click(within(root.getByRole('dialog')).getByText('Đoạn chữ'));
  expect(document.body).toHaveFocus();
  await userEvent.keyboard('{Escape}');
  expect(root.queryByRole('dialog')).toBeNull();
  expect(tip).toHaveFocus();
});

test('Đã hiểu đóng hộp và trả focus về ⓘ', async () => {
  const { container } = render(<InfoTip title="Tiêu đề" text="x" />);
  const root = within(container as HTMLElement);
  const tip = root.getByRole('button', { name: 'Giải thích: Tiêu đề' });
  await userEvent.click(tip);
  await userEvent.click(within(root.getByRole('dialog')).getByRole('button', { name: 'Đã hiểu' }));
  expect(root.queryByRole('dialog')).toBeNull();
  expect(tip).toHaveFocus();
});

test('Esc trong hộp ⓘ không lọt lên bộ lắng nghe của trang', async () => {
  const parent = vi.fn();
  const { container } = render(
    <div onKeyDown={parent}>
      <InfoTip title="Tiêu đề" text="x" />
    </div>,
  );
  const root = within(container as HTMLElement);
  await userEvent.click(root.getByRole('button', { name: 'Giải thích: Tiêu đề' }));
  await userEvent.keyboard('{Escape}');
  expect(root.queryByRole('dialog')).toBeNull();
  expect(parent).not.toHaveBeenCalled();
});

test('Tab và Shift+Tab giữ focus trên Đã hiểu', async () => {
  const { container } = render(
    <div>
      <button type="button">Nút sau</button>
      <InfoTip title="Tiêu đề" text="x" />
    </div>,
  );
  const root = within(container as HTMLElement);
  await userEvent.click(root.getByRole('button', { name: 'Giải thích: Tiêu đề' }));
  const ok = within(root.getByRole('dialog')).getByRole('button', { name: 'Đã hiểu' });
  await userEvent.tab();
  expect(ok).toHaveFocus();
  await userEvent.tab({ shift: true });
  expect(ok).toHaveFocus();
});

test('bấm nền tối không đóng hộp và không chạm điều khiển của trang', async () => {
  const page = vi.fn();
  const { container } = render(
    <div onClick={page}>
      <InfoTip title="Tiêu đề" text="x" />
    </div>,
  );
  const root = within(container as HTMLElement);
  await userEvent.click(root.getByRole('button', { name: 'Giải thích: Tiêu đề' }));
  page.mockClear();
  const backdrop = root.getByRole('dialog').parentElement!;
  expect(backdrop.className).toContain('sheet-backdrop');
  await userEvent.click(backdrop);
  expect(root.getByRole('dialog')).toBeInTheDocument();
  expect(page).not.toHaveBeenCalled();
});

test('hộp lồng: Esc chỉ đóng hộp trên cùng', async () => {
  const { container } = render(
    <div>
      <InfoTip title="Ngoài" text="a" />
      <InfoTip title="Trong" text="b" />
    </div>,
  );
  const root = within(container as HTMLElement);
  await userEvent.click(root.getByRole('button', { name: 'Giải thích: Ngoài' }));
  // Hộp thứ hai mở bằng mã (nền đã bị phủ với người dùng thật).
  root.getByRole('button', { name: 'Giải thích: Trong' }).click();
  await waitFor(() => expect(root.getAllByRole('dialog')).toHaveLength(2));
  await waitFor(() =>
    expect(
      within(root.getByRole('dialog', { name: 'Trong' })).getByRole('button', { name: 'Đã hiểu' }),
    ).toHaveFocus(),
  );
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(root.getAllByRole('dialog')).toHaveLength(1));
  expect(root.getByRole('dialog', { name: 'Ngoài' })).toBeInTheDocument();
});

test('Hôm nay: ⓘ mỗi nhóm giải thích điểm, không có đoạn ngưỡng', async () => {
  const main = await open('/plan/today');
  const bar = await main.findByRole('group', { name: 'Điểm ngày' });
  const tips = within(bar).getAllByRole('button', { name: 'Giải thích: Cách tính điểm' });
  expect(tips).toHaveLength(2);
  await userEvent.click(tips[0]!);
  const dlg = within(bar).getByRole('dialog', { name: 'Cách tính điểm' });
  expect(within(dlg).getByText(/^Điểm nhóm .+ = số việc ngày/)).toBeInTheDocument();
  expect(within(dlg).queryByText(/Ngưỡng đạt của nhóm/)).toBeNull();
});

test('Tuần: ⓘ điểm có ngưỡng nội suy', async () => {
  const main = await open('/plan/week');
  const bar = await main.findByRole('group', { name: /Điểm tuần/ });
  await userEvent.click(
    within(bar).getAllByRole('button', { name: 'Giải thích: Cách tính điểm' })[0]!,
  );
  const dlg = within(bar).getByRole('dialog', { name: 'Cách tính điểm' });
  expect(within(dlg).getByText(/^Ngưỡng đạt của nhóm là \d+%\.$/)).toBeInTheDocument();
});

test('Chu kỳ: ⓘ Điểm 12 tuần', async () => {
  const main = await open('/plan/cycle/demo-cycle');
  const head = (await main.findByRole('heading', { name: 'Điểm 12 tuần', level: 2 }))
    .parentElement!;
  const h = within(head);
  await userEvent.click(h.getByRole('button', { name: 'Giải thích: Điểm 12 tuần' }));
  const dlg = h.getByRole('dialog', { name: 'Điểm 12 tuần' });
  expect(within(dlg).getByText(/^Tuần 13 là tuần/)).toBeInTheDocument();
  await userEvent.click(within(dlg).getByRole('button', { name: 'Đã hiểu' }));
  expect(h.queryByRole('dialog')).toBeNull();
});

test('Chu kỳ: ⓘ Kết thúc chu kỳ nằm cạnh nút Kết thúc chu kỳ', async () => {
  const main = await open('/plan/cycle/demo-cycle');
  const closeBtn = await main.findByRole('button', { name: 'Kết thúc chu kỳ' });
  const row = within(closeBtn.parentElement!);
  await userEvent.click(row.getByRole('button', { name: 'Giải thích: Kết thúc chu kỳ' }));
  const dlg = row.getByRole('dialog', { name: 'Kết thúc chu kỳ' });
  expect(within(dlg).getByText(/chỉ xem/)).toBeInTheDocument();
});

test('Tạo chu kỳ: ⓘ cạnh ngày bắt đầu', async () => {
  const main = await open('/plan/cycles');
  await userEvent.click(await main.findByRole('button', { name: 'Thêm chu kỳ' }));
  const form = within(main.getByLabelText('Ngày bắt đầu').closest('form')!);
  await userEvent.click(form.getByRole('button', { name: 'Giải thích: Chu kỳ 12 tuần' }));
  expect(
    within(form.getByRole('dialog', { name: 'Chu kỳ 12 tuần' })).getByText(/Thứ Hai/),
  ).toBeInTheDocument();
});

test('Sửa chu kỳ không có ⓘ ngày bắt đầu', async () => {
  const main = await open('/plan/cycle/demo-cycle');
  await userEvent.click(await main.findByRole('button', { name: 'Sửa chu kỳ' }));
  expect(main.queryByRole('button', { name: 'Giải thích: Chu kỳ 12 tuần' })).toBeNull();
});

test('Cuộc sống: ⓘ lĩnh vực nằm cạnh tiêu đề, tên tiêu đề giữ nguyên', async () => {
  const main = await open('/plan/life');
  const h = await main.findByRole('heading', { name: 'Lĩnh vực', level: 2 });
  const row = within(h.parentElement!);
  await userEvent.click(row.getByRole('button', { name: 'Giải thích: Lĩnh vực cuộc sống' }));
  expect(
    within(row.getByRole('dialog', { name: 'Lĩnh vực cuộc sống' })).getByText(/Sức khỏe/),
  ).toBeInTheDocument();
});

test('TaskSheet: Esc đóng hộp ⓘ đánh giá, TaskSheet vẫn mở', async () => {
  const main = await open('/plan/today');
  await userEvent.click(await main.findByRole('button', { name: 'Mẫu: Làm việc sâu' }));
  const sheet = within(main.getByRole('dialog', { name: 'Mẫu: Làm việc sâu' }));
  await userEvent.click(sheet.getByRole('button', { name: 'Giải thích: Đánh giá' }));
  const info = sheet.getByRole('dialog', { name: 'Đánh giá' });
  expect(within(info).getByText(/Chỉ 100% mới tính/)).toBeInTheDocument();
  await userEvent.click(within(info).getByText(/Chỉ 100% mới tính/)); // focus rơi ra body
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(sheet.queryByRole('dialog', { name: 'Đánh giá' })).toBeNull());
  expect(main.getByRole('dialog', { name: 'Mẫu: Làm việc sâu' })).toBeInTheDocument();
  expect(sheet.getByRole('button', { name: 'Giải thích: Đánh giá' })).toHaveFocus();
});
