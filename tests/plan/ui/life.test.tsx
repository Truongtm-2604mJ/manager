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
/** Tên các lĩnh vực trong khung Khát vọng dài hạn, theo thứ tự hiển thị. */
const areaRows = () =>
  within(screen.getByRole('region', { name: 'Khát vọng dài hạn' }))
    .getAllByRole('textbox')
    .map((b) => b.getAttribute('aria-label')?.replace('Khát vọng: ', ''));
const openForm = async () =>
  userEvent.click(await screen.findByRole('button', { name: 'Thêm mục tiêu trung hạn' }));
const horizon = (name: string) => screen.getByRole('radio', { name });

test('FR-LIFE-01 khung Khát vọng có bảy lĩnh vực đúng thứ tự kèm câu gợi ý; chưa có mục tiêu thì không hiện nhóm nào', async () => {
  await open('/plan/life', false);
  await screen.findByRole('heading', { name: 'Cuộc sống', level: 1 });
  expect(areaRows()).toEqual(AREAS);
  const box = screen.getByLabelText('Khát vọng: Thể chất') as HTMLTextAreaElement;
  expect(box.value).toBe('');
  expect(box.placeholder).toBe('Bạn muốn cơ thể mình thế nào khi 60 tuổi?');
  expect(screen.getByText('Chưa có mục tiêu nào. Bấm ＋ để thêm.')).toBeTruthy();
  for (const a of AREAS) expect(screen.queryByRole('region', { name: a })).toBeNull();
});

test('FR-LIFE-01 sửa mong muốn, rời ô thì lưu; còn sau khi mở lại; ô theo kho khi chưa gõ', async () => {
  const services = await open('/plan/life', false);
  const box = (await screen.findByLabelText('Khát vọng: Thể chất')) as HTMLTextAreaElement;
  await userEvent.type(box, 'Khỏe đến 70 tuổi');
  expect(services.ctx.store.get<Area>('areas', 'ar-the-chat')?.vision).toBe('');
  await userEvent.tab();
  await vi.waitFor(() =>
    expect(services.ctx.store.get<Area>('areas', 'ar-the-chat')?.vision).toBe('Khỏe đến 70 tuổi'),
  );
  cleanup();
  navigate('/plan/today');
  await show(services, '/plan/life');
  expect((screen.getByLabelText('Khát vọng: Thể chất') as HTMLTextAreaElement).value).toBe(
    'Khỏe đến 70 tuổi',
  );
  // thay đổi từ nơi khác (đồng bộ) khi chưa gõ thì ô cập nhật theo
  await services.ctx.store.put<Area>('areas', {
    ...services.ctx.store.get<Area>('areas', 'ar-the-chat')!,
    vision: 'Từ máy khác',
  });
  await vi.waitFor(() =>
    expect((screen.getByLabelText('Khát vọng: Thể chất') as HTMLTextAreaElement).value).toBe(
      'Từ máy khác',
    ),
  );
});

test('FR-LIFE-01 để nguyên ô mong muốn thì không ghi gì', async () => {
  const { ctx } = await open('/plan/life', false);
  const box = await screen.findByLabelText('Khát vọng: Thể chất');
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
  const box = await screen.findByLabelText('Khát vọng: Thể chất');
  await userEvent.type(box, 'Dẻo dai');
  await ctx.store.put<Area>('areas', { ...area(), name: 'Thể lực' });
  await userEvent.tab();
  await vi.waitFor(() => expect(area().vision).toBe('Dẻo dai'));
  expect(area().name).toBe('Thể lực');
  // đang gõ tên (trong Quản lý), mong muốn đổi từ máy khác
  await userEvent.click(screen.getByRole('button', { name: 'Sửa Lĩnh vực cuộc sống' }));
  const name = screen.getByLabelText('Tên lĩnh vực Thể lực');
  await userEvent.clear(name);
  await userEvent.type(name, 'Sức khỏe');
  await ctx.store.put<Area>('areas', { ...area(), vision: 'Từ máy khác' });
  await userEvent.click(within(name.closest('li')!).getByRole('button', { name: 'Lưu tên' }));
  await vi.waitFor(() => expect(area().name).toBe('Sức khỏe'));
  expect(area().vision).toBe('Từ máy khác');
});

test('FR-LIFE-03 đổi thứ tự lĩnh vực bằng ↑ ↓ trong Quản lý lĩnh vực và mốc', async () => {
  const { ctx } = await open('/plan/life', false);
  await userEvent.click(await screen.findByText('Quản lý lĩnh vực và mốc'));
  await userEvent.click(screen.getByRole('button', { name: 'Sửa Lĩnh vực cuộc sống' }));
  await userEvent.click(screen.getByRole('button', { name: 'Chuyển lĩnh vực Tinh thần lên' }));
  await vi.waitFor(() => expect(areaRows().slice(0, 2)).toEqual(['Tinh thần', 'Thể chất']));
  expect(screen.getByRole('button', { name: 'Chuyển lĩnh vực Tinh thần lên' })).toBeDisabled();
  expect(ctx.store.get<Area>('areas', 'ar-tinh-than')?.order).toBe(1);
  await userEvent.click(screen.getByRole('button', { name: 'Chuyển lĩnh vực Tinh thần xuống' }));
  await vi.waitFor(() => expect(areaRows().slice(0, 2)).toEqual(['Thể chất', 'Tinh thần']));
});

test('FR-LIFE-05 kế hoạch có lĩnh vực đã mất vẫn hiện ở nhóm riêng cuối trang, sửa được để chọn lĩnh vực khác', async () => {
  const { ctx } = await open('/plan/life');
  await ctx.store.put<LongGoal>('longGoals', {
    id: 'lg-mo-coi',
    areaId: 'ar-da-xoa',
    milestoneId: 'ms-1-nam',
    name: 'Kế hoạch mồ côi',
    why: '',
    status: 'active',
  });
  const group = await screen.findByRole('region', { name: 'Chưa chọn lĩnh vực' });
  expect(within(group).getByRole('link', { name: 'Kế hoạch mồ côi' }).getAttribute('href')).toBe(
    '#/plan/longgoal/lg-mo-coi',
  );
  // nằm sau mọi nhóm lĩnh vực
  const last = screen.getByRole('region', { name: 'Sự nghiệp' });
  expect(last.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  // mở, sửa: ô Lĩnh vực chưa chọn (không tự đổi sang lĩnh vực đầu), chọn lĩnh vực khác rồi lưu
  await userEvent.click(within(group).getByRole('link', { name: 'Kế hoạch mồ côi' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Sửa mục tiêu trung hạn' }));
  const select = screen.getByLabelText('Lĩnh vực') as HTMLSelectElement;
  expect(select.value).toBe('');
  await userEvent.click(screen.getByRole('button', { name: 'Lưu' }));
  expect((await screen.findByRole('alert')).textContent).toContain('chọn lĩnh vực');
  await userEvent.selectOptions(select, 'Tài chính');
  await userEvent.click(screen.getByRole('button', { name: 'Lưu' }));
  await vi.waitFor(() =>
    expect(ctx.store.get<LongGoal>('longGoals', 'lg-mo-coi')?.areaId).toBe('ar-tai-chinh'),
  );
  navigate('/plan/life');
  const fin = await screen.findByRole('region', { name: 'Tài chính' });
  expect(within(fin).getByRole('link', { name: 'Kế hoạch mồ côi' })).toBeTruthy();
  expect(screen.queryByRole('region', { name: 'Chưa chọn lĩnh vực' })).toBeNull();
});

test('FR-LIFE-04 ＋ tạo mục tiêu chỉ với tên: 3 năm chọn sẵn, bắt đầu hôm nay, lưu xong ở lại tab và thấy ngay', async () => {
  const { ctx } = await open('/plan/life', false);
  await openForm();
  expect(horizon('3 năm')).toHaveAttribute('aria-checked', 'true');
  expect(screen.queryByText('Work')).toBeNull();
  await userEvent.selectOptions(screen.getByLabelText('Lĩnh vực'), 'Trí tuệ');
  await userEvent.type(screen.getByLabelText('Mục tiêu'), 'Học tiếng Nhật');
  await userEvent.type(screen.getByLabelText('Lý do'), 'Đọc sách gốc');
  await userEvent.click(screen.getByRole('button', { name: 'Tạo mục tiêu' }));
  const group = await screen.findByRole('region', { name: 'Trí tuệ' });
  expect(location.hash).toBe('#/plan/life');
  expect(within(group).getByRole('link', { name: 'Học tiếng Nhật' })).toBeTruthy();
  expect(group.textContent).toContain('3 năm');
  expect(group.textContent).toContain('Lý do: Đọc sách gốc');
  expect(within(group).getByRole('meter', { name: 'Thời gian' })).toHaveAttribute(
    'aria-valuenow',
    '0',
  );
  expect(ctx.store.all<LongGoal>('longGoals')[0]).toMatchObject({
    areaId: 'ar-tri-tue',
    milestoneId: 'ms-3-nam',
    startOn: '2026-06-17',
  });
});

test('FR-LIFE-04 máy không còn mốc nào vẫn tạo được mục tiêu; mốc được thêm lại', async () => {
  const { ctx } = await open('/plan/life', false);
  for (const m of ctx.store.all<Milestone>('milestones')) await ctx.store.trash('milestones', m.id);
  await openForm();
  await userEvent.type(screen.getByLabelText('Mục tiêu'), 'Chạy 21 km');
  await userEvent.click(horizon('5 năm'));
  const create = screen.getByRole('button', { name: 'Tạo mục tiêu' });
  expect(create).toBeEnabled();
  await userEvent.click(create);
  await screen.findByRole('link', { name: 'Chạy 21 km' });
  expect(ctx.store.all<Milestone>('milestones').map((m) => m.years)).toEqual([5]);
});

test('FR-LIFE-04 Chi tiết: tiêu chí, chỉ số, đánh đổi, trở ngại, giải pháp lưu và hiện ở trang mục tiêu; tiến độ theo chỉ số', async () => {
  const { ctx } = await open('/plan/life', false);
  await openForm();
  await userEvent.type(screen.getByLabelText('Mục tiêu'), 'Chạy 21 km');
  await userEvent.click(screen.getByText('Chi tiết'));
  await userEvent.type(screen.getByLabelText('Tiêu chí hoàn thành'), 'Xong một giải');
  await userEvent.type(screen.getByLabelText('Hiện tại'), '5');
  await userEvent.type(screen.getByLabelText('Đích'), '21');
  await userEvent.type(screen.getByLabelText('Đơn vị'), 'km');
  await userEvent.type(screen.getByLabelText('Đánh đổi'), 'Bớt xem phim');
  await userEvent.type(screen.getByLabelText('Trở ngại'), 'Hay tăng ca');
  await userEvent.type(screen.getByLabelText('Giải pháp'), 'Chạy buổi sáng');
  await userEvent.click(screen.getByRole('button', { name: 'Tạo mục tiêu' }));
  await userEvent.click(await screen.findByRole('link', { name: 'Chạy 21 km' }));
  await screen.findByRole('heading', { level: 1, name: 'Chạy 21 km' });
  for (const v of ['Xong một giải', 'Bớt xem phim', 'Hay tăng ca', 'Chạy buổi sáng'])
    expect(screen.getByText(v)).toBeTruthy();
  expect(screen.getByRole('meter', { name: 'Tiến độ' })).toHaveAttribute('aria-valuenow', '0');
  const box = screen.getByLabelText('Cập nhật giá trị hiện tại');
  await userEvent.clear(box);
  await userEvent.type(box, '13');
  await userEvent.click(screen.getByRole('button', { name: 'Cập nhật' }));
  await vi.waitFor(() =>
    expect(screen.getByRole('meter', { name: 'Tiến độ' })).toHaveAttribute('aria-valuenow', '50'),
  );
  expect(ctx.store.all<LongGoal>('longGoals')[0]).toMatchObject({ metricFrom: 5, metricNow: 13 });
});

test('FR-LIFE-08 sửa ngay ở tab Cuộc sống bằng ✏️; trang xem không có ô nhập nào để ngỏ, ✏️ mới mở biểu mẫu', async () => {
  const { ctx } = await open('/plan/life');
  await userEvent.click(
    await screen.findByRole('button', { name: 'Sửa Mẫu: Trở thành trưởng nhóm' }),
  );
  const name = screen.getByLabelText('Mục tiêu') as HTMLInputElement;
  expect(name.value).toBe('Mẫu: Trở thành trưởng nhóm');
  await userEvent.clear(name);
  await userEvent.type(name, 'Làm trưởng nhóm');
  await userEvent.click(screen.getByRole('button', { name: 'Lưu' }));
  await userEvent.click(await screen.findByRole('link', { name: 'Làm trưởng nhóm' }));
  expect(ctx.store.get<LongGoal>('longGoals', 'demo-lg-work')?.name).toBe('Làm trưởng nhóm');
  await screen.findByRole('heading', { level: 1, name: 'Làm trưởng nhóm' });
  expect(document.querySelector('.goal-view')).toBeTruthy();
  expect(document.querySelector('form')).toBeNull();
  const open2 = [...document.querySelectorAll('input, textarea, select')].filter(
    (el) => !el.closest('details:not([open])'),
  );
  expect(open2).toEqual([]);
  await userEvent.click(screen.getByRole('button', { name: 'Sửa mục tiêu trung hạn' }));
  expect(document.querySelector('.goal-view')).toBeNull();
  expect((screen.getByLabelText('Mục tiêu') as HTMLInputElement).value).toBe('Làm trưởng nhóm');
});

test('FR-LIFE-06 Lập mục tiêu 12 tuần: gắn sẵn mục tiêu và lý do, làm ở trang mục tiêu trung hạn, lưu xong hiện ngay ở đó', async () => {
  const { ctx } = await open('/plan/longgoal/demo-lg-work');
  const lg = ctx.store.get<LongGoal>('longGoals', 'demo-lg-work')!;
  await ctx.store.put<LongGoal>('longGoals', { ...lg, why: 'Dẫn dắt người khác' });
  await userEvent.click(
    await screen.findByRole('button', {
      name: 'Lập mục tiêu 12 tuần cho Mẫu: Trở thành trưởng nhóm',
    }),
  );
  expect((screen.getByLabelText('Lý do') as HTMLTextAreaElement).value).toBe('Dẫn dắt người khác');
  expect(screen.getByRole('radio', { name: 'Work' })).toHaveAttribute('aria-checked', 'true');
  await userEvent.type(screen.getByLabelText('Tên mục tiêu'), 'Dẫn một cuộc họp tuần');
  await userEvent.click(screen.getByRole('button', { name: 'Tạo mục tiêu' }));
  expect(
    (await screen.findAllByRole('link', { name: 'Dẫn một cuộc họp tuần' })).length,
  ).toBeGreaterThan(0);
  expect(
    ctx.store.all<Goal>('goals').find((g) => g.name === 'Dẫn một cuộc họp tuần'),
  ).toMatchObject({ longGoalId: 'demo-lg-work', cycleId: 'demo-cycle', group: 'work' });
});

test('FR-GOAL-07 tab 12 tuần: hàng mục tiêu gọn, bấm hiện chi tiết; bấm lý do thì sang Cuộc sống đúng mục tiêu cha', async () => {
  const { ctx } = await open('/plan/cycles');
  const g = ctx.store.get<Goal>('goals', 'demo-goal-1')!;
  await ctx.store.put<Goal>('goals', { ...g, why: 'Dẫn dắt người khác' });
  const row = await screen.findByRole('button', { name: /^Mẫu: Hoàn thành dự án A/ });
  expect(document.querySelector('.rationale')).toBeNull();
  await userEvent.click(row);
  const why = within(row.closest('li')!).getByRole('link', { name: /^Phục vụ: / });
  expect(why.textContent).toContain('Phục vụ: Mẫu: Trở thành trưởng nhóm');
  expect(why.textContent).toContain('Dẫn dắt người khác');
  await userEvent.click(why);
  expect(location.hash).toBe('#/plan/life/demo-lg-work');
  const parent = await screen.findByRole('link', { name: 'Mẫu: Trở thành trưởng nhóm' });
  expect(parent.closest('li')).toHaveAttribute('aria-current', 'true');
  expect(document.querySelectorAll('.mid-goal[aria-current]')).toHaveLength(1);
  expect(screen.getByRole('link', { name: 'Cuộc sống' })).toHaveAttribute('aria-current', 'page');
});

test('FR-GOAL-07 mục tiêu chưa gắn: chi tiết nói rõ, không có liên kết lý do', async () => {
  await open('/plan/cycles');
  const row = await screen.findByRole('button', { name: /^Mẫu: Đọc nhiều hơn/ });
  await userEvent.click(row);
  const li = row.closest('li')!;
  expect(li.querySelector('.rationale')!.textContent).toContain('Chưa gắn mục tiêu trung hạn');
  expect(li.querySelector('a.rationale')).toBeNull();
});

test('FR-LIFE-06 chưa có chu kỳ nào: chỉ đường sang tab 12 tuần', async () => {
  const { ctx } = await open('/plan/life', false);
  await ctx.store.put<LongGoal>('longGoals', {
    id: 'lg-x',
    areaId: 'ar-tri-tue',
    milestoneId: 'ms-3-nam',
    name: 'Học đàn',
    why: '',
    status: 'active',
  });
  await userEvent.click(await screen.findByRole('link', { name: 'Học đàn' }));
  await userEvent.click(
    await screen.findByRole('button', { name: 'Lập mục tiêu 12 tuần cho Học đàn' }),
  );
  expect(screen.getByRole('link', { name: 'Tạo chu kỳ' }).getAttribute('href')).toBe(
    '#/plan/cycles',
  );
});

test('FR-LIFE-04 thêm kế hoạch con từ một kế hoạch: cha và lĩnh vực điền sẵn', async () => {
  const { ctx } = await open('/plan/longgoal/demo-lg-work');
  await userEvent.click(await screen.findByRole('button', { name: 'Thêm mục tiêu con' }));
  expect(
    (screen.getByLabelText('Lĩnh vực') as HTMLSelectElement).selectedOptions[0].textContent,
  ).toBe('Sự nghiệp');
  expect(
    (screen.getByLabelText('Mục tiêu cha') as HTMLSelectElement).selectedOptions[0].textContent,
  ).toBe('Mẫu: Trở thành trưởng nhóm');
  await userEvent.type(screen.getByLabelText('Mục tiêu'), 'Dẫn một dự án');
  await userEvent.click(screen.getByRole('button', { name: 'Tạo mục tiêu' }));
  await screen.findByRole('heading', { name: 'Dẫn một dự án', level: 1 });
  const kid = ctx.store.all<LongGoal>('longGoals').find((g) => g.name === 'Dẫn một dự án')!;
  expect(kid.parentId).toBe('demo-lg-work');
  expect(kid.areaId).toBe('ar-su-nghiep');
});

test('FR-LIFE-05 kế hoạch có cha ở lĩnh vực khác hiện trong thẻ lĩnh vực của nó, kèm "theo: cha (lĩnh vực)"', async () => {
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
  // cha không bị lặp con ở lĩnh vực khác
  const work = screen.getByRole('region', { name: 'Sự nghiệp' });
  expect(within(work).queryByRole('link', { name: 'Để dành mua nhà' })).toBeNull();
});

test('FR-LIFE-03 xóa lĩnh vực còn 2 kế hoạch báo số 2; lĩnh vực trống hỏi xác nhận rồi xóa', async () => {
  const { ctx } = await open('/plan/life');
  await ctx.store.put<LongGoal>('longGoals', {
    id: 'lg-hai',
    areaId: 'ar-su-nghiep',
    milestoneId: 'ms-1-nam',
    name: 'Kế hoạch thứ hai',
    why: '',
    status: 'active',
  });
  await userEvent.click(await screen.findByText('Quản lý lĩnh vực và mốc'));
  await userEvent.click(screen.getByRole('button', { name: 'Sửa Lĩnh vực cuộc sống' }));
  await userEvent.click(screen.getByRole('button', { name: 'Xóa lĩnh vực Sự nghiệp' }));
  await userEvent.click(screen.getByRole('button', { name: 'Xác nhận xóa' }));
  expect((await screen.findByRole('alert')).textContent).toContain('2 mục tiêu trung hạn');
  expect(ctx.store.get<Area>('areas', 'ar-su-nghiep')).toBeTruthy();
  await userEvent.click(screen.getByRole('button', { name: 'Xóa lĩnh vực Tinh thần' }));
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
  expect(alert.textContent).toContain('1 mục tiêu trung hạn');
  expect(ctx.store.all<Milestone>('milestones').some((m) => m.name === '3 năm')).toBe(true);
  // mốc không dùng thì xóa được
  await userEvent.click(screen.getByRole('button', { name: 'Xóa mốc 5 năm' }));
  await userEvent.click(screen.getByRole('button', { name: 'Xác nhận xóa' }));
  await screen.findByRole('heading', { name: 'Mốc', level: 2 });
  expect(ctx.store.all<Milestone>('milestones').some((m) => m.name === '5 năm')).toBe(false);
});

test('FR-LIFE-03 thêm lĩnh vực; xóa lĩnh vực còn kế hoạch bị từ chối kèm số lượng; lĩnh vực trống xóa được', async () => {
  const { ctx } = await open('/plan/life');
  await userEvent.click(await screen.findByText('Quản lý lĩnh vực và mốc'));
  await screen.findByRole('heading', { name: 'Lĩnh vực cuộc sống', level: 2 });
  await userEvent.click(screen.getByRole('button', { name: 'Sửa Lĩnh vực cuộc sống' }));
  await userEvent.type(screen.getByLabelText('Tên lĩnh vực'), 'Gia đình');
  await userEvent.click(screen.getByRole('button', { name: 'Thêm lĩnh vực' }));
  await screen.findByText('Đã thêm.');
  expect(live(ctx.store.all<Area>('areas')).some((a) => a.name === 'Gia đình')).toBe(true);
  // lĩnh vực Sự nghiệp còn một kế hoạch mẫu: từ chối
  await userEvent.click(screen.getByRole('button', { name: 'Xóa lĩnh vực Sự nghiệp' }));
  await userEvent.click(screen.getByRole('button', { name: 'Xác nhận xóa' }));
  expect((await screen.findByRole('alert')).textContent).toContain('1 mục tiêu trung hạn');
  expect(ctx.store.get<Area>('areas', 'ar-su-nghiep')).toBeTruthy();
  // lĩnh vực Trí tuệ trống: xóa được, mục tiêu 12 tuần gắn trực tiếp chỉ mất nhãn
  await ctx.store.put<Goal>('goals', {
    ...ctx.store.get<Goal>('goals', 'demo-goal-4')!,
    areaId: 'ar-tri-tue',
  });
  await userEvent.click(screen.getByRole('button', { name: 'Xóa lĩnh vực Trí tuệ' }));
  await userEvent.click(screen.getByRole('button', { name: 'Xác nhận xóa' }));
  await vi.waitFor(() => expect(ctx.store.get<Area>('areas', 'ar-tri-tue')).toBeUndefined());
  expect(ctx.store.get<Goal>('goals', 'demo-goal-4')?.areaId).toBeUndefined();
  expect(ctx.store.get<LongGoal>('longGoals', 'demo-lg-work')?.areaId).toBe('ar-su-nghiep');
});

test('FR-LIFE-04 tạo mục tiêu trung hạn có cha ở mốc dài hơn; xóa thì báo con được giữ', async () => {
  const { ctx } = await open('/plan/life');
  await openForm();
  await userEvent.click(horizon('1 năm'));
  await userEvent.type(screen.getByLabelText('Mục tiêu'), 'Làm quản lý');
  // cha liệt kê mọi lĩnh vực, miễn ở mốc dài hơn
  const parents = within(screen.getByLabelText('Mục tiêu cha'))
    .getAllByRole('option')
    .map((o) => o.textContent);
  expect(parents).toContain('Mẫu: Trở thành trưởng nhóm');
  expect(parents).not.toContain('Mẫu: Duy trì thể lực tốt');
  // lĩnh vực chọn trong biểu mẫu (bắt buộc); kế hoạch cha ở Sự nghiệp, kế hoạch mới ở Tài chính
  await userEvent.selectOptions(screen.getByLabelText('Lĩnh vực'), 'Tài chính');
  // mốc hiện tại 1 năm: cha 3 năm hợp lệ; đổi sang 5 năm thì cha không còn hợp lệ, bị gỡ kèm ghi chú
  await userEvent.selectOptions(
    screen.getByLabelText('Mục tiêu cha'),
    'Mẫu: Trở thành trưởng nhóm',
  );
  await userEvent.click(horizon('5 năm'));
  expect((screen.getByLabelText('Mục tiêu cha') as HTMLSelectElement).value).toBe('');
  expect(screen.getByText('Mục tiêu cha đã gỡ vì thời hạn không còn dài hơn.')).toBeTruthy();
  const at5 = within(screen.getByLabelText('Mục tiêu cha'))
    .getAllByRole('option')
    .map((o) => o.textContent);
  expect(at5).not.toContain('Mẫu: Trở thành trưởng nhóm'); // 3 năm ngắn hơn 5 năm
  await userEvent.click(horizon('5 năm'));
  await userEvent.click(screen.getByRole('button', { name: 'Tạo mục tiêu' }));
  await screen.findByRole('link', { name: 'Làm quản lý' });
  const made = ctx.store.all<LongGoal>('longGoals').find((g) => g.name === 'Làm quản lý')!;
  expect(made.areaId).toBe('ar-tai-chinh');
  // đặt cha ở mốc dài hơn: sửa "trưởng nhóm" (3 năm) làm con của "Làm quản lý" (5 năm, lĩnh vực khác)
  navigate('/plan/longgoal/demo-lg-work');
  await screen.findByRole('heading', { name: 'Mẫu: Trở thành trưởng nhóm', level: 1 });
  await userEvent.click(await screen.findByRole('button', { name: 'Sửa mục tiêu trung hạn' }));
  await userEvent.selectOptions(screen.getByLabelText('Mục tiêu cha'), 'Làm quản lý');
  await userEvent.click(screen.getByRole('button', { name: 'Lưu' }));
  await screen.findByText('Đã lưu mục tiêu trung hạn.');
  expect(ctx.store.get<LongGoal>('longGoals', 'demo-lg-work')!.parentId).toBe(made.id);
  // xóa: báo con được giữ nhưng mất liên kết
  navigate(`/plan/longgoal/${made.id}`);
  await screen.findByRole('heading', { name: 'Làm quản lý', level: 1 });
  await userEvent.click(await screen.findByRole('button', { name: 'Xóa mục tiêu trung hạn' }));
  expect(screen.getByText(/Mục tiêu con \(1\) và mục tiêu 12 tuần \(0\)/)).toBeTruthy();
  await userEvent.click(screen.getByRole('button', { name: 'Xác nhận xóa' }));
  expect((await screen.findByRole('status')).textContent).toContain('1 mục tiêu con được giữ lại');
  const kid = ctx.store.get<LongGoal>('longGoals', 'demo-lg-work')!;
  expect(kid.parentId).toBeUndefined();
});

test('FR-LIFE-05 cây theo lĩnh vực và mốc chỉ ghi số mục tiêu 12 tuần, không bày chúng ra', async () => {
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
  expect(within(tree).getByText(/3 năm/)).toBeTruthy();
  expect(within(tree).getByRole('link', { name: '3 mục tiêu 12 tuần' }).getAttribute('href')).toBe(
    '#/plan/longgoal/demo-lg-work',
  );
  for (const name of ['Mục tiêu chu kỳ cũ', 'Mẫu: Hoàn thành dự án A', 'Mẫu: Đọc nhiều hơn'])
    expect(screen.queryByRole('link', { name })).toBeNull();
  expect(screen.queryByRole('button', { name: /^Lập mục tiêu 12 tuần/ })).toBeNull();
  // lĩnh vực chưa có mục tiêu thì không hiện nhóm
  expect(
    within(screen.getByRole('region', { name: 'Thể chất' })).getByRole('link', {
      name: 'Mẫu: Duy trì thể lực tốt',
    }),
  ).toBeTruthy();
  expect(screen.queryByRole('region', { name: 'Tinh thần' })).toBeNull();
  // phần quản lý nằm cuối trang, trong một <details>
  const manage = screen.getByText('Quản lý lĩnh vực và mốc').closest('details')!;
  expect(manage.querySelector('#life-milestones')).toBeTruthy();
  expect(manage.querySelector('#life-areas')).toBeTruthy();
  expect(manage.nextElementSibling).toBeNull();
});

test('FR-LIFE-04 cha chỉ gồm mục tiêu ở mốc dài hơn hẳn, không gồm chính nó và con cháu', async () => {
  const { ctx } = await open('/plan/life');
  // con của "trưởng nhóm" (3 năm) ở mốc 1 năm
  await openForm();
  await userEvent.click(horizon('1 năm'));
  await userEvent.type(screen.getByLabelText('Mục tiêu'), 'Con nhỏ');
  await userEvent.selectOptions(
    screen.getByLabelText('Mục tiêu cha'),
    'Mẫu: Trở thành trưởng nhóm',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Tạo mục tiêu' }));
  await screen.findByRole('link', { name: 'Con nhỏ' });
  // dữ liệu cũ lệch (con ở mốc dài hơn cha): vẫn không được chọn làm cha của tổ tiên
  const kid = ctx.store.all<LongGoal>('longGoals').find((g) => g.name === 'Con nhỏ')!;
  await ctx.store.put<LongGoal>('longGoals', { ...kid, milestoneId: 'ms-5-nam' });
  navigate('/plan/longgoal/demo-lg-work');
  await screen.findByRole('heading', { name: 'Mẫu: Trở thành trưởng nhóm', level: 1 });
  await userEvent.click(await screen.findByRole('button', { name: 'Sửa mục tiêu trung hạn' }));
  const options = () =>
    within(screen.getByLabelText('Mục tiêu cha'))
      .getAllByRole('option')
      .map((o) => o.textContent);
  // mốc 3 năm: Con nhỏ (5 năm) dài hơn nhưng là con cháu nên bị loại; không có chính nó
  expect(options()).toEqual(['Không có']);
  await userEvent.click(horizon('5 năm'));
  expect(options()).toEqual(['Không có']);
  await userEvent.click(horizon('1 năm'));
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

test('UI-LIFE-02 một nút ＋ ở hàng tiêu đề Mục tiêu trung hạn; mục tiêu có dòng phụ meta', async () => {
  await open('/plan/life');
  const add = await screen.findByRole('button', { name: 'Thêm mục tiêu trung hạn' });
  expect(add).toHaveTextContent(/^＋$/);
  const head = add.closest('.screen-head') as HTMLElement;
  expect(within(head).getByRole('heading', { level: 2, name: 'Mục tiêu trung hạn' })).toBeTruthy();
  const tree = screen.getByRole('region', { name: 'Sự nghiệp' });
  const lg = within(tree).getByRole('link', { name: 'Mẫu: Trở thành trưởng nhóm' }).closest('li')!;
  expect((lg.querySelector(':scope > .meta') as HTMLElement).textContent).toContain('3 năm');
});
