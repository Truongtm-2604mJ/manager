import { fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { navigate } from '../../../src/core/ui/router';
import type { Tactic, WeekTask } from '../../../src/plan/model/types';
import type { PlanCtx } from '../../../src/plan/service/context';
import { loadSampleData } from '../../../src/plan/service/sample';
import { memoryServices } from '../../helpers/plan-app';

const now = () => new Date(2026, 5, 17, 9, 30);

beforeEach(() => {
  lang.value = 'vi';
  location.hash = '#/plan/today';
  navigate('/plan/today');
});

async function open(path = '/plan/week/demo-cycle/4') {
  const services = await memoryServices(now);
  await loadSampleData(services.ctx);
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  navigate(path);
  await screen.findByRole('heading', { name: /^Tuần \d/, level: 1 });
  return services;
}

const inWeek = (ctx: PlanCtx, week: number) =>
  ctx.store.all<WeekTask>('weekTasks').filter((w) => w.week === week);

async function openPanel(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Lên kế hoạch tuần' }));
  return screen.findByRole('region', { name: 'Lên kế hoạch tuần 4' });
}

test('FR-WEEK-01 đề xuất giữ, bỏ, sửa từng việc trước khi lưu', async () => {
  const user = userEvent.setup();
  const { ctx } = await open();
  const tactics = ctx.store.all<Tactic>('tactics');
  expect(inWeek(ctx, 4)).toHaveLength(0);
  const panel = await openPanel(user);
  const boxes = within(panel).getAllByRole('checkbox', { name: /^Giữ / });
  expect(boxes).toHaveLength(tactics.length);
  boxes.forEach((b) => expect(b).toBeChecked());
  const first = tactics[0];
  const second = tactics[1];
  await user.click(within(panel).getByRole('checkbox', { name: `Giữ «${second.name}»` }));
  await user.click(within(panel).getByRole('button', { name: `Sửa «${first.name}»` }));
  const name = within(panel).getByRole('textbox', { name: 'Tên' });
  await user.clear(name);
  await user.type(name, 'Tên đã sửa');
  await user.click(within(panel).getByRole('button', { name: 'Lưu' }));
  await waitFor(() => expect(inWeek(ctx, 4)).toHaveLength(tactics.length - 1));
  const saved = inWeek(ctx, 4);
  expect(saved.find((w) => w.tacticId === first.id)!.name).toBe('Tên đã sửa');
  expect(saved.some((w) => w.tacticId === second.id)).toBe(false);
  expect(screen.queryByRole('region', { name: 'Lên kế hoạch tuần 4' })).toBeNull();
  const list = screen.getByRole('heading', { level: 2, name: 'Việc tuần' }).closest('section')!;
  expect(await within(list).findByText('Tên đã sửa')).toBeInTheDocument();
});

test('FR-WEEK-01 bấm Lưu hai lần không tạo việc trùng', async () => {
  const user = userEvent.setup();
  const { ctx } = await open();
  const n = ctx.store.all<Tactic>('tactics').length;
  const real = ctx.store.batch.bind(ctx.store);
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const spy = vi.spyOn(ctx.store, 'batch').mockImplementation(async (fn) => {
    await gate; // lần lưu đầu còn treo khi bấm lần hai
    return real(fn);
  });
  const panel = await openPanel(user);
  const save = within(panel).getByRole('button', { name: 'Lưu' });
  await user.click(save);
  await user.click(save);
  expect(spy).toHaveBeenCalledTimes(1);
  release();
  await waitFor(() => expect(inWeek(ctx, 4)).toHaveLength(n));
  expect(spy).toHaveBeenCalledTimes(1);
  expect(inWeek(ctx, 4)).toHaveLength(n);
});

test('FR-WEEK-01 sửa ngày, giờ và ưu tiên của một đề xuất rồi lưu', async () => {
  const user = userEvent.setup();
  const { ctx } = await open();
  const first = ctx.store.all<Tactic>('tactics')[0];
  const panel = await openPanel(user);
  await user.click(within(panel).getByRole('button', { name: `Sửa «${first.name}»` }));
  await user.selectOptions(within(panel).getByRole('combobox', { name: 'Ưu tiên' }), 'low');
  for (const d of ['Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy', 'Chủ nhật']) {
    const box = within(panel).getByRole('checkbox', { name: d });
    if ((d === 'Thứ bảy') !== (box as HTMLInputElement).checked) await user.click(box);
  }
  fireEvent.input(within(panel).getByLabelText('Từ giờ'), { target: { value: '06:15' } });
  fireEvent.input(within(panel).getByLabelText('Đến giờ'), { target: { value: '07:00' } });
  await user.click(within(panel).getByRole('button', { name: 'Lưu' }));
  await waitFor(() => expect(inWeek(ctx, 4).length).toBeGreaterThan(0));
  const wt = inWeek(ctx, 4).find((w) => w.tacticId === first.id)!;
  expect(wt).toMatchObject({ priority: 'low', days: [6], start: '06:15', end: '07:00' });
});

test('FR-WEEK-02 giờ kết thúc trước giờ bắt đầu thì báo lỗi và không lưu gì', async () => {
  const user = userEvent.setup();
  const { ctx } = await open();
  const first = ctx.store.all<Tactic>('tactics')[0];
  const panel = await openPanel(user);
  await user.click(within(panel).getByRole('button', { name: `Sửa «${first.name}»` }));
  fireEvent.input(within(panel).getByLabelText('Từ giờ'), { target: { value: '09:00' } });
  fireEvent.input(within(panel).getByLabelText('Đến giờ'), { target: { value: '08:00' } });
  await user.click(within(panel).getByRole('button', { name: 'Lưu' }));
  expect(await within(panel).findByRole('alert')).toHaveTextContent(
    'Giờ kết thúc phải sau giờ bắt đầu',
  );
  expect(inWeek(ctx, 4)).toHaveLength(0);
  expect(screen.getByRole('region', { name: 'Lên kế hoạch tuần 4' })).toBeInTheDocument();
});

test('FR-WEEK-02 thêm tay bắt buộc chọn nhiệm vụ 12 tuần', async () => {
  const user = userEvent.setup();
  const { ctx } = await open('/plan/week/demo-cycle/3');
  const panel = await openPanel2(user);
  await user.click(within(panel).getByRole('button', { name: 'Thêm vào danh sách' }));
  expect(await within(panel).findByRole('alert')).toHaveTextContent(
    'Hãy chọn một nhiệm vụ 12 tuần',
  );
  const t0 = ctx.store.all<Tactic>('tactics')[0];
  await user.selectOptions(
    within(panel).getByRole('combobox', { name: 'Nhiệm vụ 12 tuần' }),
    t0.id,
  );
  await user.click(within(panel).getByRole('button', { name: 'Thêm vào danh sách' }));
  expect(within(panel).queryByRole('alert')).toBeNull();
  expect(within(panel).getByRole('checkbox', { name: `Giữ «${t0.name}»` })).toBeChecked();
  const before = inWeek(ctx, 3).length;
  await user.click(within(panel).getByRole('button', { name: 'Lưu' }));
  await waitFor(() => expect(inWeek(ctx, 3)).toHaveLength(before + 1));
});

async function openPanel2(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Lên kế hoạch tuần' }));
  return screen.findByRole('region', { name: 'Lên kế hoạch tuần 3' });
}

test('FR-WEEK-01 đề xuất chỉ có giờ bắt đầu vẫn lưu được', async () => {
  const user = userEvent.setup();
  const services = await memoryServices(now);
  await loadSampleData(services.ctx);
  const { ctx } = services;
  const [first] = ctx.store.all<Tactic>('tactics');
  await ctx.store.put<Tactic>('tactics', { ...first, start: '19:00' });
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  navigate('/plan/week/demo-cycle/4');
  await screen.findByRole('heading', { name: /^Tuần \d/, level: 1 });
  const panel = await openPanel(user);
  await user.click(within(panel).getByRole('button', { name: 'Lưu' }));
  await waitFor(() => expect(inWeek(ctx, 4).length).toBeGreaterThan(0));
  const wt = inWeek(ctx, 4).find((w) => w.tacticId === first.id)!;
  expect(wt.start).toBe('19:00');
  expect(wt.end).toBeUndefined();
});

test('FR-TACT-02 thêm tay không liệt kê nhiệm vụ tạm dừng', async () => {
  const user = userEvent.setup();
  const services = await memoryServices(now);
  await loadSampleData(services.ctx);
  const [paused] = services.ctx.store.all<Tactic>('tactics');
  await services.ctx.store.put<Tactic>('tactics', { ...paused, active: false });
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  navigate('/plan/week/demo-cycle/4');
  await screen.findByRole('heading', { name: /^Tuần \d/, level: 1 });
  const panel = await openPanel(user);
  const select = within(panel).getByRole('combobox', { name: 'Nhiệm vụ 12 tuần' });
  expect(within(select).queryByRole('option', { name: paused.name })).toBeNull();
});

test('FR-TACT-02 nhiệm vụ tạm dừng không có trong đề xuất', async () => {
  const user = userEvent.setup();
  const services = await memoryServices(now);
  await loadSampleData(services.ctx);
  const [paused] = services.ctx.store.all<Tactic>('tactics');
  await services.ctx.store.put<Tactic>('tactics', { ...paused, active: false });
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  navigate('/plan/week/demo-cycle/4');
  await screen.findByRole('heading', { name: /^Tuần \d/, level: 1 });
  const panel = await openPanel(user);
  expect(within(panel).queryByRole('checkbox', { name: `Giữ «${paused.name}»` })).toBeNull();
  expect(within(panel).getAllByRole('checkbox', { name: /^Giữ / })).toHaveLength(
    services.ctx.store.all<Tactic>('tactics').length - 1,
  );
});
