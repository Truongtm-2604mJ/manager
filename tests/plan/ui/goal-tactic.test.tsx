import { render, screen, waitFor, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { navigate } from '../../../src/core/ui/router';
import type { DayTask, Goal, LongGoal, Tactic, WeekTask } from '../../../src/plan/model/types';
import { loadSampleData } from '../../../src/plan/service/sample';
import { memoryServices } from '../../helpers/plan-app';

let tick = 0;
const now = () => new Date(2026, 5, 17, 9, 30, 0, tick++ % 900); // thứ Tư 2026-06-17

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

const live = <T extends { deletedAt?: string }>(rows: T[]) => rows.filter((r) => !r.deletedAt);

test('FR-GOAL-01 tạo mục tiêu không cha vẫn lưu, hiện nhãn Chưa gắn; mọi mục tiêu trung hạn đều chọn được', async () => {
  const { ctx } = await open('/plan/cycle/demo-cycle');
  const work = await screen.findByRole('region', { name: 'Work' });
  await userEvent.click(within(work).getByRole('button', { name: 'Thêm mục tiêu Work' }));
  // liệt kê mọi mục tiêu trung hạn, không phân biệt nhóm
  const options = within(screen.getByLabelText('Mục tiêu trung hạn'))
    .getAllByRole('option')
    .map((o) => o.textContent);
  expect(options).toContain('Mẫu: Trở thành trưởng nhóm');
  expect(options).toContain('Mẫu: Duy trì thể lực tốt');
  await userEvent.type(screen.getByLabelText('Tên mục tiêu'), 'Mục tiêu mới');
  await userEvent.type(screen.getByLabelText('Giá trị đầu'), '0');
  await userEvent.type(screen.getByLabelText('Giá trị đích'), '10');
  await userEvent.click(screen.getByRole('button', { name: 'Tạo mục tiêu' }));
  await screen.findByRole('heading', { name: 'Mục tiêu mới', level: 1 });
  const made = ctx.store.all<Goal>('goals').find((g) => g.name === 'Mục tiêu mới')!;
  expect(made).toMatchObject({ cycleId: 'demo-cycle', group: 'work', start: 0, target: 10 });
  expect(made.longGoalId).toBeUndefined();
  expect(location.hash).toBe(`#/plan/goal/${made.id}`);
  expect(screen.getByText('Chưa gắn', { selector: 'strong' })).toBeTruthy();
  expect(screen.getByRole('meter').getAttribute('aria-valuetext')).toBe('—');
});

test('FR-GOAL-02 nhóm đã có 3 mục tiêu thì nhắc, vẫn tạo được', async () => {
  const { ctx } = await open('/plan/cycle/demo-cycle');
  const work = await screen.findByRole('region', { name: 'Work' });
  await userEvent.click(within(work).getByRole('button', { name: 'Thêm mục tiêu Work' }));
  expect(screen.queryByRole('note')).toBeNull(); // nhóm Work mới có 2
  await userEvent.type(screen.getByLabelText('Tên mục tiêu'), 'Thứ ba');
  await userEvent.click(screen.getByRole('button', { name: 'Tạo mục tiêu' }));
  await screen.findByRole('heading', { name: 'Thứ ba', level: 1 });

  navigate('/plan/cycle/demo-cycle');
  const again = await screen.findByRole('region', { name: 'Work' });
  await userEvent.click(within(again).getByRole('button', { name: 'Thêm mục tiêu Work' }));
  expect((await screen.findByRole('note')).textContent).toMatch(/đã có 3 mục tiêu/);
  await userEvent.type(screen.getByLabelText('Tên mục tiêu'), 'Thứ tư');
  await userEvent.click(screen.getByRole('button', { name: 'Tạo mục tiêu' }));
  await screen.findByRole('heading', { name: 'Thứ tư', level: 1 });
  expect(ctx.store.all<Goal>('goals').filter((g) => g.group === 'work')).toHaveLength(4);
});

test('FR-GOAL-03 cập nhật giá trị hiện tại, tiến độ giới hạn 0–100%', async () => {
  const { ctx } = await open('/plan/goal/demo-goal-1'); // đầu 0, đích 12
  await screen.findByRole('heading', { name: 'Mẫu: Hoàn thành dự án A', level: 1 });
  expect(screen.getByRole('meter').getAttribute('aria-valuetext')).toBe('0%');
  const input = screen.getByLabelText('Cập nhật giá trị hiện tại');
  await userEvent.clear(input);
  await userEvent.type(input, '6');
  await userEvent.click(screen.getByRole('button', { name: 'Cập nhật' }));
  await waitFor(() => expect(screen.getByRole('meter').getAttribute('aria-valuetext')).toBe('50%'));
  expect(ctx.store.get<Goal>('goals', 'demo-goal-1')!.current).toBe(6);
  await userEvent.clear(screen.getByLabelText('Cập nhật giá trị hiện tại'));
  await userEvent.type(screen.getByLabelText('Cập nhật giá trị hiện tại'), '99');
  await userEvent.click(screen.getByRole('button', { name: 'Cập nhật' }));
  await waitFor(() =>
    expect(screen.getByRole('meter').getAttribute('aria-valuetext')).toBe('100%'),
  );
  await userEvent.click(screen.getByRole('checkbox', { name: 'Đã đạt mục tiêu' }));
  await waitFor(() => expect(ctx.store.get<Goal>('goals', 'demo-goal-1')!.achieved).toBe(true));
});

test('FR-GOAL-06 gắn lại cha cả khi chu kỳ đã kết thúc', async () => {
  const { ctx } = await open('/plan/cycle/demo-cycle');
  await userEvent.click(await screen.findByRole('button', { name: 'Kết thúc chu kỳ' }));
  await screen.findByRole('button', { name: 'Mở lại' });
  navigate('/plan/goal/demo-goal-4'); // nhóm self, chưa có cha
  await screen.findByRole('heading', { name: 'Mẫu: Đọc nhiều hơn', level: 1 });
  // chỉ xem: không còn nút sửa, xóa, thêm nhiệm vụ
  for (const name of ['Sửa mục tiêu', 'Xóa mục tiêu', 'Thêm nhiệm vụ', 'Cập nhật']) {
    expect(screen.queryByRole('button', { name })).toBeNull();
  }
  expect(screen.queryByRole('checkbox')).toBeNull();
  await userEvent.selectOptions(
    screen.getByLabelText('Gắn lại mục tiêu trung hạn'),
    'Mẫu: Duy trì thể lực tốt',
  );
  const relink = screen.getByLabelText('Gắn lại mục tiêu trung hạn');
  expect([...relink.querySelectorAll('optgroup')].map((g) => g.label)).toEqual([
    'Thể chất',
    'Sự nghiệp',
  ]);
  await userEvent.click(screen.getByRole('button', { name: 'Gắn' }));
  await waitFor(() =>
    expect(ctx.store.get<Goal>('goals', 'demo-goal-4')!.longGoalId).toBe('demo-lg-self'),
  );
  expect(ctx.store.get<LongGoal>('longGoals', 'demo-lg-self')).toBeTruthy();
});

test('FR-GOAL-05 xóa mục tiêu báo số con, Hoàn tác khôi phục đúng các con', async () => {
  const { ctx } = await open('/plan/goal/demo-goal-1');
  await screen.findByRole('heading', { name: 'Mẫu: Hoàn thành dự án A', level: 1 });
  const ids = (list: { id: string }[]) => list.map((r) => r.id).sort();
  const tacticsOf = () =>
    ctx.store.all<Tactic>('tactics').filter((x) => x.goalId === 'demo-goal-1');
  const tacticIds = ids(tacticsOf());
  const weekIds = ids(
    ctx.store.all<WeekTask>('weekTasks').filter((w) => tacticIds.includes(w.tacticId)),
  );
  const dayIds = ids(
    ctx.store
      .all<DayTask>('dayTasks')
      .filter((d) => d.weekTaskId && weekIds.includes(d.weekTaskId)),
  );
  expect(tacticIds.length).toBeGreaterThan(0);
  expect(dayIds.length).toBeGreaterThan(0);
  // một việc ngày thuộc mục tiêu khác phải còn nguyên
  const otherDay = ids(ctx.store.all<DayTask>('dayTasks').filter((d) => !dayIds.includes(d.id)));

  await userEvent.click(screen.getByRole('button', { name: 'Xóa mục tiêu' }));
  const ask = screen.getByRole('group', { name: 'Xóa mục tiêu' });
  expect(ask.textContent).toContain(`${tacticIds.length} nhiệm vụ`);
  expect(ask.textContent).toContain(`${weekIds.length} việc tuần`);
  expect(ask.textContent).toContain(`${dayIds.length} việc ngày`);
  await userEvent.click(within(ask).getByRole('button', { name: 'Xóa hẳn mục tiêu' }));
  await screen.findByRole('button', { name: 'Hoàn tác' });
  expect(live(ctx.store.all<Tactic>('tactics')).filter((x) => x.goalId === 'demo-goal-1')).toEqual(
    [],
  );
  expect(live(ctx.store.all<WeekTask>('weekTasks')).some((w) => weekIds.includes(w.id))).toBe(
    false,
  );
  expect(live(ctx.store.all<DayTask>('dayTasks')).some((d) => dayIds.includes(d.id))).toBe(false);

  await userEvent.click(screen.getByRole('button', { name: 'Hoàn tác' }));
  await screen.findByRole('heading', { name: 'Mẫu: Hoàn thành dự án A', level: 1 });
  expect(ids(tacticsOf())).toEqual(tacticIds);
  expect(
    ids(live(ctx.store.all<WeekTask>('weekTasks')).filter((w) => weekIds.includes(w.id))),
  ).toEqual(weekIds);
  expect(
    ids(live(ctx.store.all<DayTask>('dayTasks')).filter((d) => dayIds.includes(d.id))),
  ).toEqual(dayIds);
  expect(
    ids(live(ctx.store.all<DayTask>('dayTasks')).filter((d) => !dayIds.includes(d.id))),
  ).toEqual(otherDay);
});

test('FR-TACT-01 tạo nhiệm vụ kế thừa nhóm, ưu tiên mặc định từ cha', async () => {
  const { ctx } = await open('/plan/goal/demo-goal-4'); // nhóm self, chưa có nhiệm vụ
  await userEvent.click(await screen.findByRole('button', { name: /^Thêm nhiệm vụ cho / }));
  expect(
    within(screen.getByRole('radiogroup', { name: 'Ưu tiên' })).getByRole('radio', { name: 'Vừa' }),
  ).toHaveProperty('ariaChecked', 'true');
  expect(screen.queryByLabelText('Nhóm')).toBeNull();
  await userEvent.clear(screen.getByLabelText('Tên nhiệm vụ'));
  await userEvent.type(screen.getByLabelText('Tên nhiệm vụ'), 'Đọc 20 trang');
  await userEvent.selectOptions(screen.getByLabelText('Từ tuần'), '2');
  await userEvent.selectOptions(screen.getByLabelText('Đến tuần'), '10');
  await userEvent.click(screen.getByRole('checkbox', { name: 'Thứ hai' }));
  await userEvent.click(screen.getByRole('button', { name: 'Tạo nhiệm vụ' }));
  await screen.findByRole('heading', { name: 'Đọc 20 trang', level: 1 });
  const made = ctx.store.all<Tactic>('tactics').find((x) => x.name === 'Đọc 20 trang')!;
  expect(made).toMatchObject({
    goalId: 'demo-goal-4',
    priority: 'medium',
    fromWeek: 2,
    toWeek: 10,
    days: [1],
    active: true,
  });
  expect(location.hash).toBe(`#/plan/tactic/${made.id}`);
  expect(screen.getByText(/Nhóm: Personal/)).toBeTruthy();
  // tuần ngược bị báo lỗi dễ hiểu
  await userEvent.click(screen.getByRole('button', { name: 'Sửa nhiệm vụ' }));
  await userEvent.selectOptions(screen.getByLabelText('Từ tuần'), '11');
  await userEvent.click(screen.getByRole('button', { name: 'Lưu' }));
  expect((await screen.findByRole('alert')).textContent).toMatch(/Tuần không hợp lệ/);
});

test('FR-TACT-02 tạm dừng và tiếp tục', async () => {
  const { ctx } = await open('/plan/tactic/demo-tactic-w1');
  await screen.findByRole('heading', { name: 'Mẫu: Làm việc sâu', level: 1 });
  await userEvent.click(screen.getByRole('button', { name: 'Tạm dừng' }));
  await waitFor(() =>
    expect(ctx.store.get<Tactic>('tactics', 'demo-tactic-w1')!.active).toBe(false),
  );
  expect(screen.getByText(/Đang tạm dừng/)).toBeTruthy();
  await userEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
  await waitFor(() =>
    expect(ctx.store.get<Tactic>('tactics', 'demo-tactic-w1')!.active).toBe(true),
  );
  // xóa rồi hoàn tác
  await userEvent.click(screen.getByRole('button', { name: 'Xóa nhiệm vụ' }));
  await userEvent.click(screen.getByRole('button', { name: 'Xóa hẳn nhiệm vụ' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Hoàn tác' }));
  await screen.findByRole('heading', { name: 'Mẫu: Làm việc sâu', level: 1 });
});

test('FR-TACT-01 xóa giờ bắt đầu và kết thúc của nhiệm vụ', async () => {
  const { ctx } = await open('/plan/tactic/demo-tactic-w1');
  await userEvent.click(await screen.findByRole('button', { name: 'Sửa nhiệm vụ' }));
  await userEvent.type(screen.getByLabelText('Giờ bắt đầu'), '08:00');
  await userEvent.type(screen.getByLabelText('Giờ kết thúc'), '09:00');
  await userEvent.click(screen.getByRole('button', { name: 'Lưu' }));
  await waitFor(() =>
    expect(ctx.store.get<Tactic>('tactics', 'demo-tactic-w1')).toMatchObject({
      start: '08:00',
      end: '09:00',
    }),
  );
  await userEvent.click(await screen.findByRole('button', { name: 'Sửa nhiệm vụ' }));
  await userEvent.clear(screen.getByLabelText('Giờ bắt đầu'));
  await userEvent.clear(screen.getByLabelText('Giờ kết thúc'));
  await userEvent.click(screen.getByRole('button', { name: 'Lưu' }));
  await waitFor(() => {
    const x = ctx.store.get<Tactic>('tactics', 'demo-tactic-w1')!;
    expect(x.start).toBeUndefined();
    expect(x.end).toBeUndefined();
  });
});

test('FR-GOAL-01 đổi nhóm mục tiêu vẫn giữ mục tiêu trung hạn đã gắn', async () => {
  const { ctx } = await open('/plan/goal/demo-goal-1'); // work, cha demo-lg-work
  await userEvent.click(await screen.findByRole('button', { name: 'Sửa mục tiêu' }));
  await userEvent.click(
    within(screen.getByRole('radiogroup', { name: 'Nhóm' })).getByRole('radio', {
      name: 'Personal',
    }),
  );
  expect(screen.queryByRole('note')).toBeNull();
  expect((screen.getByLabelText('Mục tiêu trung hạn') as HTMLSelectElement).value).toBe(
    'demo-lg-work',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Lưu' }));
  await waitFor(() => expect(ctx.store.get<Goal>('goals', 'demo-goal-1')!.group).toBe('self'));
  expect(ctx.store.get<Goal>('goals', 'demo-goal-1')!.longGoalId).toBe('demo-lg-work');
});

test('FR-GOAL-06 cha đã mất thì hiện Chưa gắn và vẫn lưu được', async () => {
  const { ctx } = await open('/plan/goal/demo-goal-1');
  await screen.findByRole('heading', { name: 'Mẫu: Hoàn thành dự án A', level: 1 });
  await ctx.store.remove('longGoals', 'demo-lg-work');
  await userEvent.click(await screen.findByRole('button', { name: 'Sửa mục tiêu' }));
  expect((screen.getByLabelText('Mục tiêu trung hạn') as HTMLSelectElement).value).toBe('');
  await userEvent.click(screen.getByRole('button', { name: 'Lưu' }));
  await screen.findByRole('button', { name: 'Sửa mục tiêu' });
  expect(screen.queryByRole('alert')).toBeNull();
});

test('FR-CYC-06 màn nhiệm vụ chỉ xem khi chu kỳ đã kết thúc', async () => {
  await open('/plan/cycle/demo-cycle');
  await userEvent.click(await screen.findByRole('button', { name: 'Kết thúc chu kỳ' }));
  await screen.findByRole('button', { name: 'Mở lại' });
  navigate('/plan/tactic/demo-tactic-w1');
  await screen.findByRole('heading', { name: 'Mẫu: Làm việc sâu', level: 1 });
  expect(screen.getByRole('status', { name: '' }).textContent).toMatch(/chỉ xem/);
  for (const name of ['Sửa nhiệm vụ', 'Tạm dừng', 'Tiếp tục', 'Xóa nhiệm vụ']) {
    expect(screen.queryByRole('button', { name })).toBeNull();
  }
});

test('FR-TACT-01 loại và ưu tiên là công tắc hai nửa, đổi rồi lưu', async () => {
  const { ctx } = await open('/plan/tactic/demo-tactic-w1');
  await userEvent.click(await screen.findByRole('button', { name: 'Sửa nhiệm vụ' }));
  const kind = screen.getByRole('radiogroup', { name: 'Loại' });
  expect(
    within(kind)
      .getAllByRole('radio')
      .map((r) => r.textContent),
  ).toEqual(['Theo tuần', 'Thói quen']);
  const prio = screen.getByRole('radiogroup', { name: 'Ưu tiên' });
  expect(
    within(prio)
      .getAllByRole('radio')
      .map((r) => r.textContent),
  ).toEqual(['Cao', 'Vừa', 'Thấp']);
  await userEvent.click(within(prio).getByRole('radio', { name: 'Thấp' }));
  await userEvent.click(screen.getByRole('button', { name: 'Lưu' }));
  await waitFor(() =>
    expect(ctx.store.get<Tactic>('tactics', 'demo-tactic-w1')!.priority).toBe('low'),
  );
});

test('biểu mẫu nhiệm vụ và mục tiêu: nút Lưu có lớp big', async () => {
  await open('/plan/tactic/demo-tactic-w1');
  await userEvent.click(await screen.findByRole('button', { name: 'Sửa nhiệm vụ' }));
  expect(screen.getByRole('button', { name: 'Lưu' }).classList.contains('big')).toBe(true);
  expect(screen.getByRole('button', { name: 'Hủy' }).classList.contains('big')).toBe(false);
});

test('FR-GOAL-01 danh sách kế hoạch chia theo lĩnh vực, mốc ngắn trước; ô Lĩnh vực chỉ hiện khi chưa chọn kế hoạch', async () => {
  const { ctx } = await open('/plan/cycle/demo-cycle');
  await ctx.store.put<LongGoal>('longGoals', {
    id: 'lg-5',
    areaId: 'ar-the-chat',
    milestoneId: 'ms-5-nam',
    name: 'Chạy marathon',
    why: '',
    status: 'active',
  });
  const work = await screen.findByRole('region', { name: 'Work' });
  await userEvent.click(within(work).getByRole('button', { name: 'Thêm mục tiêu Work' }));
  const parent = screen.getByLabelText('Mục tiêu trung hạn');
  const groups = within(parent)
    .getAllByRole('group')
    .map((g) => [
      g.getAttribute('label'),
      within(g as HTMLElement)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ]);
  expect(groups).toEqual([
    ['Thể chất', ['Mẫu: Duy trì thể lực tốt', 'Chạy marathon']],
    ['Sự nghiệp', ['Mẫu: Trở thành trưởng nhóm']],
  ]);
  // chưa chọn kế hoạch: có ô Lĩnh vực; chọn rồi thì ô Lĩnh vực biến mất
  expect(screen.getByLabelText('Lĩnh vực')).toBeTruthy();
  await userEvent.selectOptions(parent, 'Chạy marathon');
  expect(screen.queryByLabelText('Lĩnh vực')).toBeNull();
});
