import { cleanup, render, screen, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { navigate } from '../../../src/core/ui/router';
import type { Area, Goal, LongGoal, Milestone, Vision } from '../../../src/plan/model/types';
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

test('FR-LIFE-01 tầm nhìn mỗi nhóm còn sau khi mở lại', async () => {
  const services = await open('/plan/life', false);
  await screen.findByRole('heading', { name: 'Cuộc sống', level: 1 });
  await userEvent.type(screen.getByLabelText('Tầm nhìn: Công ty'), 'Làm điều có ích');
  await userEvent.tab();
  expect((await screen.findByRole('status')).textContent).toBe('Đã lưu');
  await userEvent.type(screen.getByLabelText('Tầm nhìn: Cá nhân'), 'Sống khỏe');
  await userEvent.tab();
  await vi.waitFor(() =>
    expect(
      live(services.ctx.store.all<Vision>('visions'))
        .map((v) => v.group)
        .sort(),
    ).toEqual(['self', 'work']),
  );
  const stored = live(services.ctx.store.all<Vision>('visions'));
  expect(stored.map((v) => [v.group, v.text]).sort()).toEqual([
    ['self', 'Sống khỏe'],
    ['work', 'Làm điều có ích'],
  ]);
  cleanup();
  navigate('/plan/today');
  await show(services, '/plan/life');
  expect(((await screen.findByLabelText('Tầm nhìn: Công ty')) as HTMLTextAreaElement).value).toBe(
    'Làm điều có ích',
  );
  expect((screen.getByLabelText('Tầm nhìn: Cá nhân') as HTMLTextAreaElement).value).toBe(
    'Sống khỏe',
  );
});

test('FR-LIFE-02 mốc gợi ý khi chưa có; đổi tên, sắp xếp; xóa mốc đang dùng bị từ chối kèm số mục tiêu', async () => {
  const empty = await open('/plan/life', false);
  await userEvent.click(await screen.findByRole('button', { name: 'Dùng mốc gợi ý' }));
  await screen.findByText('Đã thêm các mốc gợi ý.');
  expect(live(empty.ctx.store.all<Milestone>('milestones'))).toHaveLength(5);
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
  // mốc đang dùng (mục tiêu mẫu ở "3 năm"): từ chối, báo số mục tiêu
  await userEvent.click(screen.getByRole('button', { name: 'Xóa mốc 3 năm' }));
  await userEvent.click(screen.getByRole('button', { name: 'Xác nhận xóa' }));
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toContain('1 mục tiêu dài hạn');
  expect(ctx.store.all<Milestone>('milestones').some((m) => m.name === '3 năm')).toBe(true);
  // mốc không dùng thì xóa được
  await userEvent.click(screen.getByRole('button', { name: 'Xóa mốc 10 năm' }));
  await userEvent.click(screen.getByRole('button', { name: 'Xác nhận xóa' }));
  await screen.findByRole('heading', { name: 'Mốc', level: 2 });
  expect(ctx.store.all<Milestone>('milestones').some((m) => m.name === '10 năm')).toBe(false);
});

test('FR-LIFE-03 xóa lĩnh vực, mục tiêu chỉ mất nhãn', async () => {
  const { ctx } = await open('/plan/life');
  await screen.findByRole('heading', { name: 'Lĩnh vực', level: 2 });
  await userEvent.click(screen.getByRole('button', { name: 'Sửa Lĩnh vực' }));
  const work = screen.getByRole('region', { name: 'Lĩnh vực: Công ty' });
  await userEvent.type(within(work).getByLabelText('Tên lĩnh vực'), 'Kỹ năng');
  await userEvent.click(within(work).getByRole('button', { name: 'Thêm lĩnh vực' }));
  await within(work).findByText('Đã thêm.');
  expect(live(ctx.store.all<Area>('areas')).some((a) => a.name === 'Kỹ năng')).toBe(true);
  await userEvent.click(screen.getByRole('button', { name: 'Xóa lĩnh vực Mẫu: Sự nghiệp' }));
  await userEvent.click(screen.getByRole('button', { name: 'Xác nhận xóa' }));
  await screen.findByLabelText('Tên lĩnh vực Mẫu: Sức khỏe');
  expect(ctx.store.get<Area>('areas', 'demo-area-work')).toBeUndefined();
  const lg = ctx.store.get<LongGoal>('longGoals', 'demo-lg-work')!;
  expect(lg.name).toBe('Mẫu: Trở thành trưởng nhóm');
  expect(lg.areaId).toBeUndefined();
  expect(ctx.store.get<Goal>('goals', 'demo-goal-1')).toBeTruthy();
});

test('FR-LIFE-04 tạo mục tiêu dài hạn có cha ở mốc dài hơn; xóa thì báo con được giữ', async () => {
  const { ctx } = await open('/plan/life');
  await userEvent.click(await screen.findByRole('button', { name: 'Thêm mục tiêu dài hạn' }));
  await userEvent.type(screen.getByLabelText('Tên mục tiêu dài hạn'), 'Làm quản lý');
  // cha chỉ liệt kê cùng nhóm
  const parents = within(screen.getByLabelText('Mục tiêu dài hạn cha'))
    .getAllByRole('option')
    .map((o) => o.textContent);
  expect(parents).toContain('Mẫu: Trở thành trưởng nhóm');
  expect(parents).not.toContain('Mẫu: Duy trì thể lực tốt');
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
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Mốc' }), '10 năm');
  await userEvent.click(screen.getByRole('button', { name: 'Tạo mục tiêu dài hạn' }));
  await screen.findByRole('heading', { name: 'Làm quản lý', level: 1 });
  const made = ctx.store.all<LongGoal>('longGoals').find((g) => g.name === 'Làm quản lý')!;
  expect(location.hash).toBe(`#/plan/longgoal/${made.id}`);
  // đặt cha ở mốc dài hơn: sửa "trưởng nhóm" (3 năm) làm con của "Làm quản lý" (10 năm)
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

test('FR-LIFE-05 cây theo nhóm và mốc có mục tiêu 12 tuần qua các chu kỳ; mục Chưa gắn', async () => {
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
  const tree = await screen.findByRole('region', { name: 'Công ty' });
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
  // các mục có thứ tự: Công ty, Cá nhân, Chưa gắn
  expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
    'Tầm nhìn',
    'Cây mục tiêu',
    'Mốc',
    'Lĩnh vực',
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
  await ctx.store.put<LongGoal>('longGoals', { ...kid, milestoneId: 'demo-ms-3' });
  navigate('/plan/longgoal/demo-lg-work');
  await screen.findByRole('heading', { name: 'Mẫu: Trở thành trưởng nhóm', level: 1 });
  await userEvent.click(await screen.findByRole('button', { name: 'Sửa mục tiêu dài hạn' }));
  const options = () =>
    within(screen.getByLabelText('Mục tiêu dài hạn cha'))
      .getAllByRole('option')
      .map((o) => o.textContent);
  // mốc 3 năm: Con nhỏ (5 năm) dài hơn nhưng là con cháu nên bị loại; không có chính nó
  expect(options()).toEqual(['Không có']);
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Mốc' }), 'Cả đời');
  expect(options()).toEqual(['Không có']);
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Mốc' }), '1 năm');
  expect(options()).not.toContain('Mẫu: Trở thành trưởng nhóm');
  expect(options()).not.toContain('Con nhỏ');
});

test('FR-LIFE-01 rời ô tầm nhìn thì lưu; ô theo giá trị đã lưu khi không sửa dở', async () => {
  const { ctx } = await open('/plan/life', false);
  const box = (await screen.findByLabelText('Tầm nhìn: Công ty')) as HTMLTextAreaElement;
  await userEvent.type(box, 'Chưa bấm nút');
  await userEvent.tab();
  expect((await screen.findByRole('status')).textContent).toBe('Đã lưu');
  expect(live(ctx.store.all<Vision>('visions')).map((v) => v.text)).toEqual(['Chưa bấm nút']);
  // thay đổi từ nơi khác (đồng bộ) khi không sửa dở thì ô cập nhật theo
  const v = live(ctx.store.all<Vision>('visions'))[0];
  await ctx.store.put<Vision>('visions', { ...v, text: 'Từ máy khác' });
  await vi.waitFor(() => expect(box.value).toBe('Từ máy khác'));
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
    ).toEqual(['3 năm', '1 năm', '5 năm', '10 năm', 'Cả đời']),
  );
  expect(spy).toHaveBeenCalledTimes(1);
  spy.mockRestore();
});

test('UI-LIFE-01 không còn nút Lưu tầm nhìn; rời ô không đổi thì không ghi, không hiện Đã lưu', async () => {
  const { ctx } = await open('/plan/life', false);
  const box = await screen.findByLabelText('Tầm nhìn: Công ty');
  expect(screen.queryByRole('button', { name: /Lưu tầm nhìn/ })).toBeNull();
  const put = vi.spyOn(ctx.store, 'put');
  const batch = vi.spyOn(ctx.store, 'batch');
  await userEvent.click(box);
  await userEvent.tab();
  await userEvent.type(box, 'a');
  await userEvent.keyboard('{Backspace}');
  await userEvent.tab();
  expect(put).not.toHaveBeenCalled();
  expect(batch).not.toHaveBeenCalled();
  expect(screen.queryByRole('status')).toBeNull();
  put.mockRestore();
  batch.mockRestore();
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
  const tree = await screen.findByRole('region', { name: 'Công ty' });
  const li = within(tree).getByRole('link', { name: 'Mục tiêu chu kỳ cũ' }).closest('li')!;
  const meta = li.querySelector(':scope > .meta') as HTMLElement;
  expect(meta.textContent).toContain('Chu kỳ Chu kỳ cũ');
  expect(meta.textContent).not.toContain('50%');
  const lg = within(tree).getByRole('link', { name: 'Mẫu: Trở thành trưởng nhóm' }).closest('li')!;
  expect((lg.querySelector(':scope > .meta') as HTMLElement).textContent).toContain('Mốc 3 năm');
});
