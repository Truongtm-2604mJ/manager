import { render, screen, waitFor, within } from '@testing-library/preact';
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
  await screen.findByRole('heading', { name: 'Hôm nay' });
  navigate(path);
  await screen.findByRole('heading', { name: 'Tuần', level: 1 });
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
  expect(await screen.findByText('Tên đã sửa')).toBeInTheDocument();
});

test('FR-WEEK-01 bấm Lưu hai lần không tạo việc trùng', async () => {
  const user = userEvent.setup();
  const { ctx } = await open();
  const n = ctx.store.all<Tactic>('tactics').length;
  const panel = await openPanel(user);
  const save = within(panel).getByRole('button', { name: 'Lưu' });
  await Promise.all([user.click(save), user.click(save)]);
  await waitFor(() => expect(inWeek(ctx, 4)).toHaveLength(n));
  await new Promise((r) => setTimeout(r, 20));
  expect(inWeek(ctx, 4)).toHaveLength(n);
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

test('FR-TACT-02 nhiệm vụ tạm dừng không có trong đề xuất', async () => {
  const user = userEvent.setup();
  const services = await memoryServices(now);
  await loadSampleData(services.ctx);
  const [paused] = services.ctx.store.all<Tactic>('tactics');
  await services.ctx.store.put<Tactic>('tactics', { ...paused, active: false });
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { name: 'Hôm nay' });
  navigate('/plan/week/demo-cycle/4');
  await screen.findByRole('heading', { name: 'Tuần', level: 1 });
  const panel = await openPanel(user);
  expect(within(panel).queryByRole('checkbox', { name: `Giữ «${paused.name}»` })).toBeNull();
  expect(within(panel).getAllByRole('checkbox', { name: /^Giữ / })).toHaveLength(
    services.ctx.store.all<Tactic>('tactics').length - 1,
  );
});
