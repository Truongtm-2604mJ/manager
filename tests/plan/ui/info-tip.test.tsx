import { render, screen, waitFor, within } from '@testing-library/preact';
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
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  navigate(path);
}

test('ⓘ mở hộp có tiêu đề, hai đoạn; focus vào Đã hiểu', async () => {
  render(<InfoTip title="Cách tính điểm" text={'Đoạn một\n\nĐoạn hai'} />);
  await userEvent.click(screen.getByRole('button', { name: 'Giải thích: Cách tính điểm' }));
  const dlg = screen.getByRole('dialog', { name: 'Cách tính điểm' });
  expect(dlg.getAttribute('aria-modal')).toBe('true');
  expect(within(dlg).getByText('Đoạn một')).toBeInTheDocument();
  expect(within(dlg).getByText('Đoạn hai')).toBeInTheDocument();
  expect(within(dlg).getByRole('button', { name: 'Đã hiểu' })).toHaveFocus();
});

test('Esc đóng hộp và trả focus về ⓘ', async () => {
  render(<InfoTip title="Tiêu đề" text="x" />);
  const tip = screen.getByRole('button', { name: 'Giải thích: Tiêu đề' });
  await userEvent.click(tip);
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(tip).toHaveFocus();
});

test('Đã hiểu đóng hộp và trả focus về ⓘ', async () => {
  render(<InfoTip title="Tiêu đề" text="x" />);
  const tip = screen.getByRole('button', { name: 'Giải thích: Tiêu đề' });
  await userEvent.click(tip);
  await userEvent.click(screen.getByRole('button', { name: 'Đã hiểu' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(tip).toHaveFocus();
});

test('Esc trong hộp ⓘ không lọt lên hộp cha', async () => {
  const parent = vi.fn();
  render(
    <div onKeyDown={parent}>
      <InfoTip title="Tiêu đề" text="x" />
    </div>,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Giải thích: Tiêu đề' }));
  await userEvent.keyboard('{Escape}');
  expect(parent).not.toHaveBeenCalled();
});

test('Hôm nay: ⓘ mỗi nhóm giải thích điểm, không có đoạn ngưỡng', async () => {
  await open('/plan/today');
  const bar = await screen.findByRole('group', { name: 'Điểm ngày' });
  const tips = within(bar).getAllByRole('button', { name: 'Giải thích: Cách tính điểm' });
  expect(tips).toHaveLength(2);
  await userEvent.click(tips[0]!);
  const dlg = screen.getByRole('dialog', { name: 'Cách tính điểm' });
  expect(within(dlg).getByText(/^Điểm nhóm .+ = số việc ngày/)).toBeInTheDocument();
  expect(within(dlg).queryByText(/Ngưỡng đạt của nhóm/)).toBeNull();
});

test('Tuần: ⓘ điểm có ngưỡng nội suy', async () => {
  await open('/plan/week');
  const bar = await screen.findByRole('group', { name: /Điểm tuần/ });
  await userEvent.click(
    within(bar).getAllByRole('button', { name: 'Giải thích: Cách tính điểm' })[0]!,
  );
  const dlg = screen.getByRole('dialog', { name: 'Cách tính điểm' });
  expect(within(dlg).getByText(/^Ngưỡng đạt của nhóm là \d+%\.$/)).toBeInTheDocument();
});

test('Chu kỳ: ⓘ Điểm 12 tuần và Kết thúc chu kỳ', async () => {
  await open('/plan/cycle/demo-cycle');
  const head = (await screen.findByRole('heading', { name: 'Điểm 12 tuần', level: 2 }))
    .parentElement!;
  await userEvent.click(within(head).getByRole('button', { name: 'Giải thích: Điểm 12 tuần' }));
  expect(
    within(screen.getByRole('dialog', { name: 'Điểm 12 tuần' })).getByText(/^Tuần 13 là tuần/),
  ).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Đã hiểu' }));
  await userEvent.click(screen.getByRole('button', { name: 'Giải thích: Kết thúc chu kỳ' }));
  expect(
    within(screen.getByRole('dialog', { name: 'Kết thúc chu kỳ' })).getByText(/chỉ xem/),
  ).toBeInTheDocument();
});

test('Tạo chu kỳ: ⓘ cạnh ngày bắt đầu; sửa chu kỳ thì không có', async () => {
  await open('/plan/cycles');
  await userEvent.click(await screen.findByRole('button', { name: 'Thêm chu kỳ' }));
  await userEvent.click(screen.getByRole('button', { name: 'Giải thích: Chu kỳ 12 tuần' }));
  expect(
    within(screen.getByRole('dialog', { name: 'Chu kỳ 12 tuần' })).getByText(/Thứ Hai/),
  ).toBeInTheDocument();
});

test('Sửa chu kỳ không có ⓘ ngày bắt đầu', async () => {
  await open('/plan/cycle/demo-cycle');
  await userEvent.click(await screen.findByRole('button', { name: 'Sửa chu kỳ' }));
  expect(screen.queryByRole('button', { name: 'Giải thích: Chu kỳ 12 tuần' })).toBeNull();
});

test('Cuộc sống: ⓘ lĩnh vực nằm cạnh tiêu đề, tên tiêu đề giữ nguyên', async () => {
  await open('/plan/life');
  const h = await screen.findByRole('heading', { name: 'Lĩnh vực', level: 2 });
  await userEvent.click(
    within(h.parentElement!).getByRole('button', { name: 'Giải thích: Lĩnh vực cuộc sống' }),
  );
  expect(
    within(screen.getByRole('dialog', { name: 'Lĩnh vực cuộc sống' })).getByText(/Sức khỏe/),
  ).toBeInTheDocument();
});

test('TaskSheet: ⓘ đánh giá mở hộp lồng; Esc chỉ đóng hộp ⓘ', async () => {
  await open('/plan/today');
  await userEvent.click(await screen.findByRole('button', { name: 'Mẫu: Làm việc sâu' }));
  const sheet = screen.getByRole('dialog', { name: 'Mẫu: Làm việc sâu' });
  await userEvent.click(within(sheet).getByRole('button', { name: 'Giải thích: Đánh giá' }));
  const info = screen.getByRole('dialog', { name: 'Đánh giá' });
  expect(within(info).getByText(/Chỉ 100% mới tính/)).toBeInTheDocument();
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Đánh giá' })).toBeNull());
  expect(screen.getByRole('dialog', { name: 'Mẫu: Làm việc sâu' })).toBeInTheDocument();
});
