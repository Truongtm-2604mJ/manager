import { act, cleanup, render, screen, within } from '@testing-library/preact';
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
  // Hiệu ứng của Preact đăng ký theo dõi kho muộn: đợi trước khi test đổi kho.
  await act(() => new Promise<void>((r) => setTimeout(r, 120)));
  navigate(path);
}

async function open(path: string, sample = true) {
  const services = await memoryServices(now);
  if (sample) await loadSampleData(services.ctx);
  await show(services, path);
  return services;
}

const live = <T extends { deletedAt?: string }>(rows: T[]) => rows.filter((r) => !r.deletedAt);

const AREAS = [
  'Thể chất',
  'Tinh thần',
  'Trí tuệ',
  'Mối quan hệ',
  'Tài chính',
  'Sự nghiệp',
  'Cá nhân',
];
const areaCards = () =>
  screen
    .getAllByRole('region')
    .map((r) => r.getAttribute('aria-label'))
    .filter((n) => AREAS.includes(n ?? ''));

test('FR-LIFE-01 bảy thẻ mặt đúng thứ tự; mặt chưa có kế hoạch thu gọn, không có khối danh sách', async () => {
  await open('/plan/life', false);
  await screen.findByRole('heading', { name: 'Cuộc sống', level: 1 });
  expect(areaCards()).toEqual(AREAS);
  const empty = screen.getByRole('region', { name: 'Tinh thần' });
  expect(within(empty).queryByRole('list')).toBeNull();
  expect(
    within(empty).getByRole('button', { name: 'Thêm kế hoạch dài hạn cho Tinh thần' }),
  ).toBeTruthy();
  expect((within(empty).getByLabelText('Mong muốn: Tinh thần') as HTMLTextAreaElement).value).toBe(
    '',
  );
});

test('FR-LIFE-01 sửa mong muốn, rời ô thì lưu; còn sau khi mở lại; ô theo kho khi chưa gõ', async () => {
  const services = await open('/plan/life', false);
  const box = (await screen.findByLabelText('Mong muốn: Thể chất')) as HTMLTextAreaElement;
  await userEvent.type(box, 'Khỏe đến 70 tuổi');
  expect(services.ctx.store.get<Area>('areas', 'ar-the-chat')?.vision).toBe('');
  await userEvent.tab();
  await vi.waitFor(() =>
    expect(services.ctx.store.get<Area>('areas', 'ar-the-chat')?.vision).toBe('Khỏe đến 70 tuổi'),
  );
  cleanup();
  navigate('/plan/today');
  await show(services, '/plan/life');
  expect((screen.getByLabelText('Mong muốn: Thể chất') as HTMLTextAreaElement).value).toBe(
    'Khỏe đến 70 tuổi',
  );
  // thay đổi từ nơi khác (đồng bộ) khi chưa gõ thì ô cập nhật theo
  await services.ctx.store.put<Area>('areas', {
    ...services.ctx.store.get<Area>('areas', 'ar-the-chat')!,
    vision: 'Từ máy khác',
  });
  await vi.waitFor(() =>
    expect((screen.getByLabelText('Mong muốn: Thể chất') as HTMLTextAreaElement).value).toBe(
      'Từ máy khác',
    ),
  );
});

test('FR-LIFE-01 để nguyên ô mong muốn thì không ghi gì', async () => {
  const { ctx } = await open('/plan/life', false);
  const box = await screen.findByLabelText('Mong muốn: Thể chất');
  const put = vi.spyOn(ctx.store, 'put');
  const batch = vi.spyOn(ctx.store, 'batch');
  await userEvent.click(box);
  await userEvent.tab();
  expect(put).not.toHaveBeenCalled();
  expect(batch).not.toHaveBeenCalled();
});

test('FR-LIFE-01 lưu mong muốn không ghi đè tên vừa đến từ đồng bộ, và ngược lại', async () => {
  const { ctx } = await open('/plan/life', false);
  const area = () => ctx.store.get<Area>('areas', 'ar-the-chat')!;
  // đang gõ mong muốn, tên đổi từ máy khác
  const box = await screen.findByLabelText('Mong muốn: Thể chất');
  await userEvent.type(box, 'Dẻo dai');
  await ctx.store.put<Area>('areas', { ...area(), name: 'Thể lực' });
  await userEvent.tab();
  await vi.waitFor(() => expect(area().vision).toBe('Dẻo dai'));
  expect(area().name).toBe('Thể lực');
  // đang gõ tên (trong Quản lý), mong muốn đổi từ máy khác
  await userEvent.click(screen.getByRole('button', { name: 'Sửa Mặt cuộc sống' }));
  const name = screen.getByLabelText('Tên mặt Thể lực');
  await userEvent.clear(name);
  await userEvent.type(name, 'Sức khỏe');
  await ctx.store.put<Area>('areas', { ...area(), vision: 'Từ máy khác' });
  await userEvent.click(within(name.closest('li')!).getByRole('button', { name: 'Lưu tên' }));
  await vi.waitFor(() => expect(area().name).toBe('Sức khỏe'));
  expect(area().vision).toBe('Từ máy khác');
});

test('FR-LIFE-03 đổi thứ tự mặt bằng ↑ ↓ trong Quản lý mặt và mốc', async () => {
  const { ctx } = await open('/plan/life', false);
  await userEvent.click(await screen.findByText('Quản lý mặt và mốc'));
  await userEvent.click(screen.getByRole('button', { name: 'Sửa Mặt cuộc sống' }));
  await userEvent.click(screen.getByRole('button', { name: 'Chuyển mặt Tinh thần lên' }));
  await vi.waitFor(() => expect(areaCards().slice(0, 2)).toEqual(['Tinh thần', 'Thể chất']));
  expect(screen.getByRole('button', { name: 'Chuyển mặt Tinh thần lên' })).toBeDisabled();
  expect(ctx.store.get<Area>('areas', 'ar-tinh-than')?.order).toBe(1);
  await userEvent.click(screen.getByRole('button', { name: 'Chuyển mặt Tinh thần xuống' }));
  await vi.waitFor(() => expect(areaCards().slice(0, 2)).toEqual(['Thể chất', 'Tinh thần']));
});

test('FR-LIFE-05 kế hoạch có mặt đã mất vẫn hiện ở nhóm riêng cuối trang, sửa được để chọn mặt khác', async () => {
  const { ctx } = await open('/plan/life');
  await ctx.store.put<LongGoal>('longGoals', {
    id: 'lg-mo-coi',
    areaId: 'ar-da-xoa',
    milestoneId: 'ms-1-nam',
    name: 'Kế hoạch mồ côi',
    why: '',
    status: 'active',
  });
  const group = await screen.findByRole('region', { name: 'Chưa chọn mặt' });
  expect(within(group).getByRole('link', { name: 'Kế hoạch mồ côi' }).getAttribute('href')).toBe(
    '#/plan/longgoal/lg-mo-coi',
  );
  // nằm sau mọi thẻ mặt
  const last = screen.getByRole('region', { name: 'Cá nhân' });
  expect(last.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  // mở, sửa: ô Mặt chưa chọn (không tự đổi sang mặt đầu), chọn mặt khác rồi lưu
  await userEvent.click(within(group).getByRole('link', { name: 'Kế hoạch mồ côi' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Sửa kế hoạch dài hạn' }));
  const select = screen.getByLabelText('Mặt') as HTMLSelectElement;
  expect(select.value).toBe('');
  await userEvent.click(screen.getByRole('button', { name: 'Lưu' }));
  expect((await screen.findByRole('alert')).textContent).toContain('chọn mặt');
  await userEvent.selectOptions(select, 'Tài chính');
  await userEvent.click(screen.getByRole('button', { name: 'Lưu' }));
  await vi.waitFor(() =>
    expect(ctx.store.get<LongGoal>('longGoals', 'lg-mo-coi')?.areaId).toBe('ar-tai-chinh'),
  );
  navigate('/plan/life');
  const fin = await screen.findByRole('region', { name: 'Tài chính' });
  expect(within(fin).getByRole('link', { name: 'Kế hoạch mồ côi' })).toBeTruthy();
  expect(screen.queryByRole('region', { name: 'Chưa chọn mặt' })).toBeNull();
});

test('FR-LIFE-04 ＋ trên thẻ mặt mở biểu mẫu với mặt điền sẵn, không có lựa chọn Work / Personal', async () => {
  const { ctx } = await open('/plan/life', false);
  const card = await screen.findByRole('region', { name: 'Trí tuệ' });
  await userEvent.click(
    within(card).getByRole('button', { name: 'Thêm kế hoạch dài hạn cho Trí tuệ' }),
  );
  expect((screen.getByLabelText('Mặt') as HTMLSelectElement).selectedOptions[0].textContent).toBe(
    'Trí tuệ',
  );
  expect(screen.queryByRole('radio')).toBeNull();
  expect(screen.queryByText('Công ty')).toBeNull();
  await userEvent.type(screen.getByLabelText('Tên kế hoạch dài hạn'), 'Học tiếng Nhật');
  await userEvent.click(screen.getByRole('button', { name: 'Tạo kế hoạch dài hạn' }));
  await screen.findByRole('heading', { name: 'Học tiếng Nhật', level: 1 });
  expect(
    ctx.store.all<LongGoal>('longGoals').find((g) => g.name === 'Học tiếng Nhật')?.areaId,
  ).toBe('ar-tri-tue');
});

test('FR-LIFE-04 thêm kế hoạch con từ một kế hoạch: cha và mặt điền sẵn', async () => {
  const { ctx } = await open('/plan/longgoal/demo-lg-work');
  await userEvent.click(await screen.findByRole('button', { name: 'Thêm kế hoạch con' }));
  expect((screen.getByLabelText('Mặt') as HTMLSelectElement).selectedOptions[0].textContent).toBe(
    'Sự nghiệp',
  );
  expect(
    (screen.getByLabelText('Kế hoạch dài hạn cha') as HTMLSelectElement).selectedOptions[0]
      .textContent,
  ).toBe('Mẫu: Trở thành trưởng nhóm');
  await userEvent.type(screen.getByLabelText('Tên kế hoạch dài hạn'), 'Dẫn một dự án');
  await userEvent.click(screen.getByRole('button', { name: 'Tạo kế hoạch dài hạn' }));
  await screen.findByRole('heading', { name: 'Dẫn một dự án', level: 1 });
  const kid = ctx.store.all<LongGoal>('longGoals').find((g) => g.name === 'Dẫn một dự án')!;
  expect(kid.parentId).toBe('demo-lg-work');
  expect(kid.areaId).toBe('ar-su-nghiep');
});

test('FR-LIFE-05 kế hoạch có cha ở mặt khác hiện trong thẻ mặt của nó, kèm "theo: cha (mặt)"', async () => {
  const { ctx } = await open('/plan/life');
  await ctx.store.put<LongGoal>('longGoals', {
    id: 'lg-tc',
    areaId: 'ar-tai-chinh',
    milestoneId: 'ms-1-nam',
    parentId: 'demo-lg-work',
    name: 'Để dành mua nhà',
    why: '',
    status: 'active',
  });
  const fin = await screen.findByRole('region', { name: 'Tài chính' });
  const li = within(fin).getByRole('link', { name: 'Để dành mua nhà' }).closest('li')!;
  expect(li.textContent).toContain('theo: Mẫu: Trở thành trưởng nhóm (Sự nghiệp)');
  // cha không bị lặp con ở mặt khác
  const work = screen.getByRole('region', { name: 'Sự nghiệp' });
  expect(within(work).queryByRole('link', { name: 'Để dành mua nhà' })).toBeNull();
});

test('FR-LIFE-03 xóa mặt còn 2 kế hoạch báo số 2; mặt trống hỏi xác nhận rồi xóa', async () => {
  const { ctx } = await open('/plan/life');
  await ctx.store.put<LongGoal>('longGoals', {
    id: 'lg-hai',
    areaId: 'ar-su-nghiep',
    milestoneId: 'ms-1-nam',
    name: 'Kế hoạch thứ hai',
    why: '',
    status: 'active',
  });
  await userEvent.click(await screen.findByText('Quản lý mặt và mốc'));
  await userEvent.click(screen.getByRole('button', { name: 'Sửa Mặt cuộc sống' }));
  await userEvent.click(screen.getByRole('button', { name: 'Xóa mặt Sự nghiệp' }));
  await userEvent.click(screen.getByRole('button', { name: 'Xác nhận xóa' }));
  expect((await screen.findByRole('alert')).textContent).toContain('2 kế hoạch dài hạn');
  expect(ctx.store.get<Area>('areas', 'ar-su-nghiep')).toBeTruthy();
  await userEvent.click(screen.getByRole('button', { name: 'Xóa mặt Tinh thần' }));
  expect(ctx.store.get<Area>('areas', 'ar-tinh-than')).toBeTruthy(); // mới hỏi, chưa xóa
  await userEvent.click(screen.getByRole('button', { name: 'Xác nhận xóa' }));
  await vi.waitFor(() => expect(ctx.store.get<Area>('areas', 'ar-tinh-than')).toBeUndefined());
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
  expect(alert.textContent).toContain('1 kế hoạch dài hạn');
  expect(ctx.store.all<Milestone>('milestones').some((m) => m.name === '3 năm')).toBe(true);
  // mốc không dùng thì xóa được
  await userEvent.click(screen.getByRole('button', { name: 'Xóa mốc 5 năm' }));
  await userEvent.click(screen.getByRole('button', { name: 'Xác nhận xóa' }));
  await screen.findByRole('heading', { name: 'Mốc', level: 2 });
  expect(ctx.store.all<Milestone>('milestones').some((m) => m.name === '5 năm')).toBe(false);
});

test('FR-LIFE-03 thêm mặt; xóa mặt còn kế hoạch bị từ chối kèm số lượng; mặt trống xóa được', async () => {
  const { ctx } = await open('/plan/life');
  await userEvent.click(await screen.findByText('Quản lý mặt và mốc'));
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

test('FR-LIFE-04 tạo kế hoạch dài hạn có cha ở mốc dài hơn; xóa thì báo con được giữ', async () => {
  const { ctx } = await open('/plan/life');
  await userEvent.click(
    await screen.findByRole('button', { name: 'Thêm kế hoạch dài hạn cho Thể chất' }),
  );
  await userEvent.type(screen.getByLabelText('Tên kế hoạch dài hạn'), 'Làm quản lý');
  // cha liệt kê mọi mặt, miễn ở mốc dài hơn
  const parents = within(screen.getByLabelText('Kế hoạch dài hạn cha'))
    .getAllByRole('option')
    .map((o) => o.textContent);
  expect(parents).toContain('Mẫu: Trở thành trưởng nhóm');
  expect(parents).not.toContain('Mẫu: Duy trì thể lực tốt');
  // mặt chọn trong biểu mẫu (bắt buộc); kế hoạch cha ở Sự nghiệp, kế hoạch mới ở Tài chính
  await userEvent.selectOptions(screen.getByLabelText('Mặt'), 'Tài chính');
  // mốc hiện tại 1 năm: cha 3 năm hợp lệ; đổi sang 5 năm thì cha không còn hợp lệ, bị gỡ kèm ghi chú
  await userEvent.selectOptions(
    screen.getByLabelText('Kế hoạch dài hạn cha'),
    'Mẫu: Trở thành trưởng nhóm',
  );
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Mốc' }), '5 năm');
  expect((screen.getByLabelText('Kế hoạch dài hạn cha') as HTMLSelectElement).value).toBe('');
  expect(screen.getByText('Mục tiêu cha đã gỡ vì không còn ở mốc dài hơn.')).toBeTruthy();
  const at5 = within(screen.getByLabelText('Kế hoạch dài hạn cha'))
    .getAllByRole('option')
    .map((o) => o.textContent);
  expect(at5).not.toContain('Mẫu: Trở thành trưởng nhóm'); // 3 năm ngắn hơn 5 năm
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Mốc' }), '5 năm');
  await userEvent.click(screen.getByRole('button', { name: 'Tạo kế hoạch dài hạn' }));
  await screen.findByRole('heading', { name: 'Làm quản lý', level: 1 });
  const made = ctx.store.all<LongGoal>('longGoals').find((g) => g.name === 'Làm quản lý')!;
  expect(made.areaId).toBe('ar-tai-chinh');
  expect(location.hash).toBe(`#/plan/longgoal/${made.id}`);
  // đặt cha ở mốc dài hơn: sửa "trưởng nhóm" (3 năm) làm con của "Làm quản lý" (5 năm, mặt khác)
  navigate('/plan/longgoal/demo-lg-work');
  await screen.findByRole('heading', { name: 'Mẫu: Trở thành trưởng nhóm', level: 1 });
  await userEvent.click(await screen.findByRole('button', { name: 'Sửa kế hoạch dài hạn' }));
  await userEvent.selectOptions(screen.getByLabelText('Kế hoạch dài hạn cha'), 'Làm quản lý');
  await userEvent.click(screen.getByRole('button', { name: 'Lưu' }));
  await screen.findByText('Đã lưu kế hoạch dài hạn.');
  expect(ctx.store.get<LongGoal>('longGoals', 'demo-lg-work')!.parentId).toBe(made.id);
  // xóa: báo con được giữ nhưng mất liên kết
  navigate(`/plan/longgoal/${made.id}`);
  await screen.findByRole('heading', { name: 'Làm quản lý', level: 1 });
  await userEvent.click(await screen.findByRole('button', { name: 'Xóa kế hoạch dài hạn' }));
  expect(screen.getByText(/Kế hoạch dài hạn con \(1\) và mục tiêu 12 tuần \(0\)/)).toBeTruthy();
  await userEvent.click(screen.getByRole('button', { name: 'Xác nhận xóa' }));
  expect((await screen.findByRole('status')).textContent).toContain(
    '1 kế hoạch dài hạn con được giữ lại',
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
  const unlinked = screen.getByRole('region', { name: /^Chưa gắn kế hoạch dài hạn \(\d+\)$/ });
  expect(within(unlinked).getByRole('link', { name: 'Mẫu: Đọc nhiều hơn' })).toBeTruthy();
  expect(within(unlinked).queryByRole('link', { name: 'Mẫu: Khỏe hơn' })).toBeNull();
  // mặt không có kế hoạch vẫn có mục riêng; thứ tự mặt theo STT
  expect(
    within(screen.getByRole('region', { name: 'Thể chất' })).getByRole('link', {
      name: 'Mẫu: Duy trì thể lực tốt',
    }),
  ).toBeTruthy();
  expect(within(screen.getByRole('region', { name: 'Tinh thần' })).queryByRole('list')).toBeNull();
  // phần quản lý nằm cuối trang, trong một <details>
  const manage = screen.getByText('Quản lý mặt và mốc').closest('details')!;
  expect(manage.querySelector('#life-milestones')).toBeTruthy();
  expect(manage.querySelector('#life-areas')).toBeTruthy();
  expect(manage.nextElementSibling).toBeNull();
});

test('FR-LIFE-04 cha chỉ gồm mục tiêu ở mốc dài hơn hẳn, không gồm chính nó và con cháu', async () => {
  const { ctx } = await open('/plan/life');
  // con của "trưởng nhóm" (3 năm) ở mốc 1 năm
  await userEvent.click(
    await screen.findByRole('button', { name: 'Thêm kế hoạch dài hạn cho Thể chất' }),
  );
  await userEvent.type(screen.getByLabelText('Tên kế hoạch dài hạn'), 'Con nhỏ');
  await userEvent.selectOptions(
    screen.getByLabelText('Kế hoạch dài hạn cha'),
    'Mẫu: Trở thành trưởng nhóm',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Tạo kế hoạch dài hạn' }));
  await screen.findByRole('heading', { name: 'Con nhỏ', level: 1 });
  // dữ liệu cũ lệch (con ở mốc dài hơn cha): vẫn không được chọn làm cha của tổ tiên
  const kid = ctx.store.all<LongGoal>('longGoals').find((g) => g.name === 'Con nhỏ')!;
  await ctx.store.put<LongGoal>('longGoals', { ...kid, milestoneId: 'ms-5-nam' });
  navigate('/plan/longgoal/demo-lg-work');
  await screen.findByRole('heading', { name: 'Mẫu: Trở thành trưởng nhóm', level: 1 });
  await userEvent.click(await screen.findByRole('button', { name: 'Sửa kế hoạch dài hạn' }));
  const options = () =>
    within(screen.getByLabelText('Kế hoạch dài hạn cha'))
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

test('UI-LIFE-02 ＋ nằm trong hàng tiêu đề thẻ mặt; mục tiêu có dòng phụ meta, không khung', async () => {
  const { ctx } = await open('/plan/life');
  const card = await screen.findByRole('region', { name: 'Sự nghiệp' });
  const add = within(card).getByRole('button', { name: 'Thêm kế hoạch dài hạn cho Sự nghiệp' });
  expect(add).toHaveTextContent(/^＋$/);
  const head = add.closest('.screen-head') as HTMLElement;
  expect(within(head).getByRole('heading', { level: 2, name: 'Sự nghiệp' })).toBeTruthy();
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
