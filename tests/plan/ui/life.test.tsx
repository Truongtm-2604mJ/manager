import { cleanup, render, screen, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { navigate } from '../../../src/core/ui/router';
import type { Area, Goal, LongGoal, Milestone } from '../../../src/plan/model/types';
import { createCycle } from '../../../src/plan/service/cycle';
import { saveGoal } from '../../../src/plan/service/goal';
import { loadSampleData } from '../../../src/plan/service/sample';
import { memoryServices } from '../../helpers/plan-app';

let tick = 0;
const now = () => new Date(2026, 5, 17, 9, 30, 0, tick++ % 900);

beforeEach(() => {
  lang.value = 'vi';
  location.hash = '#/plan/today';
  navigate('/plan/today');
});

type Services = Awaited<ReturnType<typeof memoryServices>>;

async function show(services: Services, path: string) {
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  navigate(path);
}

async function open(path: string, sample = true) {
  const services = await memoryServices(now);
  if (sample) await loadSampleData(services.ctx);
  await show(services, path);
  return services;
}

const live = <T extends { deletedAt?: string }>(rows: T[]) => rows.filter((r) => !r.deletedAt);

test('FR-LIFE-01 mong muốn của mỗi mặt: sửa ở chế độ Sửa, lưu, còn sau khi mở lại; ô theo giá trị đã lưu', async () => {
  const services = await open('/plan/life', false);
  await screen.findByRole('heading', { name: 'Cuộc sống', level: 1 });
  // 7 mặt có sẵn, không phải bấm nút nào
  for (const name of [
    'Thể chất',
    'Tinh thần',
    'Trí tuệ',
    'Mối quan hệ',
    'Tài chính',
    'Sự nghiệp',
    'Cá nhân',
  ])
    expect(screen.getAllByText(name).length).toBeGreaterThan(0);
  await userEvent.click(screen.getByRole('button', { name: 'Sửa Mặt cuộc sống' }));
  const box = screen.getByLabelText('Mong muốn: Thể chất') as HTMLTextAreaElement;
  await userEvent.type(box, 'Khỏe đến 70 tuổi');
  await userEvent.click(within(box.closest('li')!).getByRole('button', { name: 'Lưu tên' }));
  await screen.findByText('Đã lưu.');
  expect(services.ctx.store.get<Area>('areas', 'ar-the-chat')?.vision).toBe('Khỏe đến 70 tuổi');
  cleanup();
  navigate('/plan/today');
  await show(services, '/plan/life');
  expect((await screen.findAllByText(/Khỏe đến 70 tuổi/)).length).toBeGreaterThan(0);
  // thay đổi từ nơi khác (đồng bộ) khi không sửa dở thì ô cập nhật theo
  await services.ctx.store.put<Area>('areas', {
    ...services.ctx.store.get<Area>('areas', 'ar-the-chat')!,
    vision: 'Từ máy khác',
  });
  expect((await screen.findAllByText(/Từ máy khác/)).length).toBeGreaterThan(0);
});

test('FR-LIFE-02 có sẵn 1, 3, 5 năm; đổi tên, sắp xếp; xóa mốc đang dùng bị từ chối kèm số kế hoạch', async () => {
  const empty = await open('/plan/life', false);
  expect(live(empty.ctx.store.all<Milestone>('milestones')).map((m) => m.name)).toEqual([
    '1 năm',
    '3 năm',
    '5 năm',
  ]);
  expect(screen.queryByRole('button', { name: 'Dùng mốc gợi ý' })).toBeNull();
  cleanup();
  navigate('/plan/today');

  const { ctx } = await open('/plan/life');
  await screen.findByRole('heading', { name: 'Mốc', level: 2 });
  await userEvent.click(screen.getByRole('button', { name: 'Sửa Mốc' }));
  const name = screen.getByLabelText('Tên mốc 1 năm');
  await userEvent.clear(name);
  await userEvent.type(name, 'Một năm');
  const row = name.closest('li')!;
  await userEvent.click(within(row).getByRole('button', { name: 'Lưu tên' }));
  await screen.findByText('Đã lưu.');
  expect(ctx.store.all<Milestone>('milestones').some((m) => m.name === 'Một năm')).toBe(true);
  // sắp xếp: đưa "3 năm" lên trên "Một năm"
  await userEvent.click(screen.getByRole('button', { name: 'Chuyển mốc 3 năm lên' }));
  const order = () =>
    ctx.store
      .all<Milestone>('milestones')
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .map((m) => m.name);
  expect(order().slice(0, 2)).toEqual(['3 năm', 'Một năm']);
  // mốc đang dùng (kế hoạch mẫu ở "3 năm"): từ chối, báo số kế hoạch
  await userEvent.click(screen.getByRole('button', { name: 'Xóa mốc 3 năm' }));
  await userEvent.click(screen.getByRole('button', { name: 'Xác nhận xóa' }));
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toContain('1 mục tiêu dài hạn');
  expect(ctx.store.all<Milestone>('milestones').some((m) => m.name === '3 năm')).toBe(true);
  // mốc không dùng thì xóa được
  await userEvent.click(screen.getByRole('button', { name: 'Xóa mốc 5 năm' }));
  await userEvent.click(screen.getByRole('button', { name: 'Xác nhận xóa' }));
  await screen.findByRole('heading', { name: 'Mốc', level: 2 });
  expect(ctx.store.all<Milestone>('milestones').some((m) => m.name === '5 năm')).toBe(false);
});

test('FR-LIFE-03 thêm mặt; xóa mặt còn kế hoạch bị từ chối kèm số lượng; mặt trống xóa được', async () => {
  const { ctx } = await open('/plan/life');
  await screen.findByRole('heading', { name: 'Mặt cuộc sống', level: 2 });
  await userEvent.click(screen.getByRole('button', { name: 'Sửa Mặt cuộc sống' }));
  await userEvent.type(screen.getByLabelText('Tên mặt'), 'Gia đình');
  await userEvent.click(screen.getByRole('button', { name: 'Thêm mặt' }));
  await screen.findByText('Đã thêm.');
  expect(live(ctx.store.all<Area>('areas')).some((a) => a.name === 'Gia đình')).toBe(true);
  // mặt Sự nghiệp còn một kế hoạch mẫu: từ chối
  await userEvent.click(screen.getByRole('button', { name: 'Xóa mặt Sự nghiệp' }));
  await userEvent.click(screen.getByRole('button', { name: 'Xác nhận xóa' }));
  expect((await screen.findByRole('alert')).textContent).toContain('1 kế hoạch dài hạn');
  expect(ctx.store.get<Area>('areas', 'ar-su-nghiep')).toBeTruthy();
  // mặt Trí tuệ trống: xóa được, mục tiêu 12 tuần gắn trực tiếp chỉ mất nhãn
  await ctx.store.put<Goal>('goals', {
    ...ctx.store.get<Goal>('goals', 'demo-goal-4')!,
    areaId: 'ar-tri-tue',
  });
  await userEvent.click(screen.getByRole('button', { name: 'Xóa mặt Trí tuệ' }));
  await userEvent.click(screen.getByRole('button', { name: 'Xác nhận xóa' }));
  await vi.waitFor(() => expect(ctx.store.get<Area>('areas', 'ar-tri-tue')).toBeUndefined());
  expect(ctx.store.get<Goal>('goals', 'demo-goal-4')?.areaId).toBeUndefined();
  expect(ctx.store.get<LongGoal>('longGoals', 'demo-lg-work')?.areaId).toBe('ar-su-nghiep');
});

test('FR-LIFE-04 tạo mục tiêu dài hạn có cha ở mốc dài hơn; xóa thì báo con được giữ', async () => {
  const { ctx } = await open('/plan/life');
  await userEvent.click(await screen.findByRole('button', { name: 'Thêm mục tiêu dài hạn' }));
  await userEvent.type(screen.getByLabelText('Tên mục tiêu dài hạn'), 'Làm quản lý');
  // cha liệt kê mọi mặt, miễn ở mốc dài hơn
  const parents = within(screen.getByLabelText('Mục tiêu dài hạn cha'))
    .getAllByRole('option')
    .map((o) => o.textContent);
  expect(parents).toContain('Mẫu: Trở thành trưởng nhóm');
  expect(parents).not.toContain('Mẫu: Duy trì thể lực tốt');
  // mặt chọn trong biểu mẫu (bắt buộc); kế hoạch cha ở Sự nghiệp, kế hoạch mới ở Tài chính
  await userEvent.selectOptions(screen.getByLabelText('Mặt'), 'Tài chính');
  // mốc hiện tại 1 năm: cha 3 năm hợp lệ; đổi sang 5 năm thì cha không còn hợp lệ, bị gỡ kèm ghi chú
  await userEvent.selectOptions(
    screen.getByLabelText('Mục tiêu dài hạn cha'),
    'Mẫu: Trở thành trưởng nhóm',
  );
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Mốc' }), '5 năm');
  expect((screen.getByLabelText('Mục tiêu dài hạn cha') as HTMLSelectElement).value).toBe('');
  expect(screen.getByText('Mục tiêu cha đã gỡ vì không còn ở mốc dài hơn.')).toBeTruthy();
  const at5 = within(screen.getByLabelText('Mục tiêu dài hạn cha'))
    .getAllByRole('option')
    .map((o) => o.textContent);
  expect(at5).not.toContain('Mẫu: Trở thành trưởng nhóm'); // 3 năm ngắn hơn 5 năm
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Mốc' }), '5 năm');
  await userEvent.click(screen.getByRole('button', { name: 'Tạo mục tiêu dài hạn' }));
  await screen.findByRole('heading', { name: 'Làm quản lý', level: 1 });
  const made = ctx.store.all<LongGoal>('longGoals').find((g) => g.name === 'Làm quản lý')!;
  expect(made.areaId).toBe('ar-tai-chinh');
  expect(location.hash).toBe(`#/plan/longgoal/${made.id}`);
  // đặt cha ở mốc dài hơn: sửa "trưởng nhóm" (3 năm) làm con của "Làm quản lý" (5 năm, mặt khác)
  navigate('/plan/longgoal/demo-lg-work');
  await screen.findByRole('heading', { name: 'Mẫu: Trở thành trưởng nhóm', level: 1 });
  await userEvent.click(await screen.findByRole('button', { name: 'Sửa mục tiêu dài hạn' }));
  await userEvent.selectOptions(screen.getByLabelText('Mục tiêu dài hạn cha'), 'Làm quản lý');
  await userEvent.click(screen.getByRole('button', { name: 'Lưu' }));
  await screen.findByText('Đã lưu mục tiêu dài hạn.');
  expect(ctx.store.get<LongGoal>('longGoals', 'demo-lg-work')!.parentId).toBe(made.id);
  // xóa: báo con được giữ nhưng mất liên kết
  navigate(`/plan/longgoal/${made.id}`);
  await screen.findByRole('heading', { name: 'Làm quản lý', level: 1 });
  await userEvent.click(await screen.findByRole('button', { name: 'Xóa mục tiêu dài hạn' }));
  expect(screen.getByText(/Mục tiêu dài hạn con \(1\) và mục tiêu 12 tuần \(0\)/)).toBeTruthy();
  await userEvent.click(screen.getByRole('button', { name: 'Xác nhận xóa' }));
  expect((await screen.findByRole('status')).textContent).toContain(
    '1 mục tiêu dài hạn con được giữ lại',
  );
  const kid = ctx.store.get<LongGoal>('longGoals', 'demo-lg-work')!;
  expect(kid.parentId).toBeUndefined();
});

test('FR-LIFE-05 cây theo mặt và mốc có mục tiêu 12 tuần qua các chu kỳ; mục Chưa gắn', async () => {
  const { ctx } = await open('/plan/life');
  const other = await createCycle(ctx, { name: 'Chu kỳ cũ', start: '2026-01-05' });
  await saveGoal(ctx, {
    cycleId: other.id,
    group: 'work',
    name: 'Mục tiêu chu kỳ cũ',
    longGoalId: 'demo-lg-work',
    start: 0,
    current: 5,
    target: 10,
  });
  const tree = await screen.findByRole('region', { name: 'Sự nghiệp' });
  const lgLink = within(tree).getByRole('link', { name: 'Mẫu: Trở thành trưởng nhóm' });
  expect(lgLink.getAttribute('href')).toBe('#/plan/longgoal/demo-lg-work');
  expect(within(tree).getByText(/Mốc 3 năm/)).toBeTruthy();
  const old = within(tree).getByRole('link', { name: 'Mục tiêu chu kỳ cũ' });
  expect(old.getAttribute('href')).toMatch(/^#\/plan\/goal\//);
  expect(old.parentElement!.textContent).toContain('Chu kỳ Chu kỳ cũ');
  expect(old.parentElement!.textContent).not.toContain('50%');
  expect(
    within(tree).getByRole('link', { name: 'Mẫu: Hoàn thành dự án A' }).getAttribute('href'),
  ).toBe('#/plan/goal/demo-goal-1');
  const unlinked = screen.getByRole('region', { name: 'Chưa gắn mục tiêu dài hạn' });
  expect(within(unlinked).getByRole('link', { name: 'Mẫu: Đọc nhiều hơn' })).toBeTruthy();
  expect(within(unlinked).queryByRole('link', { name: 'Mẫu: Khỏe hơn' })).toBeNull();
  // mặt không có kế hoạch vẫn có mục riêng; thứ tự mặt theo STT
  expect(
    within(screen.getByRole('region', { name: 'Thể chất' })).getByRole('link', {
      name: 'Mẫu: Duy trì thể lực tốt',
    }),
  ).toBeTruthy();
  expect(
    within(screen.getByRole('region', { name: 'Tinh thần' })).getByText(
      'Chưa có mục tiêu dài hạn.',
    ),
  ).toBeTruthy();
  expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
    'Cây mục tiêu',
    'Mốc',
    'Mặt cuộc sống',
  ]);
});

test('FR-LIFE-04 cha chỉ gồm mục tiêu ở mốc dài hơn hẳn, không gồm chính nó và con cháu', async () => {
  const { ctx } = await open('/plan/life');
  // con của "trưởng nhóm" (3 năm) ở mốc 1 năm
  await userEvent.click(await screen.findByRole('button', { name: 'Thêm mục tiêu dài hạn' }));
  await userEvent.type(screen.getByLabelText('Tên mục tiêu dài hạn'), 'Con nhỏ');
  await userEvent.selectOptions(
    screen.getByLabelText('Mục tiêu dài hạn cha'),
    'Mẫu: Trở thành trưởng nhóm',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Tạo mục tiêu dài hạn' }));
  await screen.findByRole('heading', { name: 'Con nhỏ', level: 1 });
  // dữ liệu cũ lệch (con ở mốc dài hơn cha): vẫn không được chọn làm cha của tổ tiên
  const kid = ctx.store.all<LongGoal>('longGoals').find((g) => g.name === 'Con nhỏ')!;
  await ctx.store.put<LongGoal>('longGoals', { ...kid, milestoneId: 'ms-5-nam' });
  navigate('/plan/longgoal/demo-lg-work');
  await screen.findByRole('heading', { name: 'Mẫu: Trở thành trưởng nhóm', level: 1 });
  await userEvent.click(await screen.findByRole('button', { name: 'Sửa mục tiêu dài hạn' }));
  const options = () =>
    within(screen.getByLabelText('Mục tiêu dài hạn cha'))
      .getAllByRole('option')
      .map((o) => o.textContent);
  // mốc 3 năm: Con nhỏ (5 năm) dài hơn nhưng là con cháu nên bị loại; không có chính nó
  expect(options()).toEqual(['Không có']);
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Mốc' }), '5 năm');
  expect(options()).toEqual(['Không có']);
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Mốc' }), '1 năm');
  expect(options()).not.toContain('Mẫu: Trở thành trưởng nhóm');
  expect(options()).not.toContain('Con nhỏ');
});

test('FR-LIFE-02 đang lưu thứ tự thì chạm hàng khác bị bỏ qua', async () => {
  const { ctx } = await open('/plan/life');
  await userEvent.click(await screen.findByRole('button', { name: 'Sửa Mốc' }));
  const real = ctx.store.batch.bind(ctx.store);
  const spy = vi.spyOn(ctx.store, 'batch').mockImplementation(async (fn) => {
    await new Promise((r) => setTimeout(r, 80));
    return real(fn);
  });
  const up3 = screen.getByRole('button', { name: 'Chuyển mốc 3 năm lên' });
  const up5 = screen.getByRole('button', { name: 'Chuyển mốc 5 năm lên' });
  await userEvent.click(up3);
  await userEvent.click(up5); // còn đang lưu: bỏ qua
  await vi.waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
  await vi.waitFor(() =>
    expect(
      ctx.store
        .all<Milestone>('milestones')
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        .map((m) => m.name),
    ).toEqual(['3 năm', '1 năm', '5 năm']),
  );
  expect(spy).toHaveBeenCalledTimes(1);
  spy.mockRestore();
});

test('UI-LIFE-02 ＋ nằm trong hàng tiêu đề Cây mục tiêu; mục tiêu có dòng phụ meta, không khung', async () => {
  const { ctx } = await open('/plan/life');
  const add = await screen.findByRole('button', { name: 'Thêm mục tiêu dài hạn' });
  expect(add).toHaveTextContent(/^＋$/);
  const head = add.closest('.screen-head') as HTMLElement;
  expect(within(head).getByRole('heading', { level: 2, name: 'Cây mục tiêu' })).toBeTruthy();
  const other = await createCycle(ctx, { name: 'Chu kỳ cũ', start: '2026-01-05' });
  await saveGoal(ctx, {
    cycleId: other.id,
    group: 'work',
    name: 'Mục tiêu chu kỳ cũ',
    longGoalId: 'demo-lg-work',
    start: 0,
    current: 5,
    target: 10,
  });
  const tree = await screen.findByRole('region', { name: 'Sự nghiệp' });
  const li = within(tree).getByRole('link', { name: 'Mục tiêu chu kỳ cũ' }).closest('li')!;
  const meta = li.querySelector(':scope > .meta') as HTMLElement;
  expect(meta.textContent).toContain('Chu kỳ Chu kỳ cũ');
  expect(meta.textContent).not.toContain('50%');
  const lg = within(tree).getByRole('link', { name: 'Mẫu: Trở thành trưởng nhóm' }).closest('li')!;
  expect((lg.querySelector(':scope > .meta') as HTMLElement).textContent).toContain('Mốc 3 năm');
});
