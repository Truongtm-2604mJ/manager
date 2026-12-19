import { render, screen, waitFor, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { chipDetail, chipShort } from '../../helpers/chips';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { navigate } from '../../../src/core/ui/router';
import type { WeekReview } from '../../../src/plan/model/types';
import { loadSampleData } from '../../../src/plan/service/sample';
import { memoryServices } from '../../helpers/plan-app';

let tick = 0;
const now = () => new Date(2026, 5, 17, 9, 30, 0, tick++ % 900);

beforeEach(() => {
  lang.value = 'vi';
  location.hash = '#/plan/today';
  navigate('/plan/today');
});

async function open(week: number) {
  const services = await memoryServices(now);
  await loadSampleData(services.ctx);
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  navigate(`/plan/week/demo-cycle/${week}/review`);
  await screen.findByRole('heading', { name: 'Tổng kết tuần', level: 1 });
  return services;
}

const review = (ctx: Awaited<ReturnType<typeof open>>['ctx'], week: number) =>
  ctx.store.get<WeekReview>('weekReviews', `demo-cycle:${week}`);

test('FR-REV-03 tổng kết tuần lưu bốn ô và điểm tuần có kết luận', async () => {
  const { ctx } = await open(3);
  const chips = within(screen.getByRole('group', { name: 'Điểm tuần' })).getAllByRole('listitem');
  expect(chips).toHaveLength(2);
  expect(chipShort(chips[0]!)).toMatch(/[✓✗]$/);
  expect(chipDetail(chips[0]!)).toMatch(/Đạt|Chưa đạt/);
  await userEvent.type(screen.getByLabelText('Điều làm tốt'), 'Đều đặn');
  await userEvent.type(screen.getByLabelText('Trở ngại'), 'Họp nhiều');
  await userEvent.type(screen.getByLabelText('Điều chỉnh'), 'Chặn lịch');
  await userEvent.type(screen.getByLabelText('Cam kết tuần sau'), 'Dậy sớm');
  await userEvent.tab();
  expect(review(ctx, 3)).toMatchObject({
    good: 'Đều đặn',
    obstacles: 'Họp nhiều',
    adjust: 'Chặn lịch',
    commit: 'Dậy sớm',
  });
});

test('FR-REV-03 hoàn tất dẫn sang lập kế hoạch tuần sau', async () => {
  const { ctx } = await open(3);
  await userEvent.type(screen.getByLabelText('Điều làm tốt'), 'Xong');
  await userEvent.click(screen.getByRole('button', { name: 'Hoàn tất' }));
  await screen.findByText('Tuần 4/12', { exact: false });
  expect(location.hash).toBe('#/plan/week/demo-cycle/4');
  expect(review(ctx, 3)).toMatchObject({ good: 'Xong' });
  expect(review(ctx, 3)?.doneAt).toBeTruthy();
  await screen.findByRole('button', { name: /Lưu/ });
});

test('FR-REV-03 xong tổng kết tuần 12 mở tổng kết chu kỳ', async () => {
  const { ctx } = await open(12);
  await userEvent.click(screen.getByRole('button', { name: 'Hoàn tất' }));
  await waitFor(() => expect(location.hash).toBe('#/plan/cycle/demo-cycle/review'));
  expect(review(ctx, 12)?.doneAt).toBeTruthy();
});

test('FR-REV-03 chữ gõ chưa rời ô vẫn được Hoàn tất lưu', async () => {
  const { ctx } = await open(3);
  await userEvent.type(screen.getByLabelText('Cam kết tuần sau'), 'Chưa blur');
  await userEvent.click(screen.getByRole('button', { name: 'Hoàn tất' }));
  await waitFor(() => expect(review(ctx, 3)?.commit).toBe('Chưa blur'));
});

test('FR-REV-03 mở lại tổng kết đã xong: hiện đã tổng kết, sửa được, hoàn tất lại giữ doneAt', async () => {
  const { ctx } = await open(3);
  await userEvent.click(screen.getByRole('button', { name: 'Hoàn tất' }));
  await waitFor(() => expect(location.hash).toBe('#/plan/week/demo-cycle/4'));
  const first = review(ctx, 3)!.doneAt;
  navigate('/plan/week/demo-cycle/3/review');
  await screen.findByRole('heading', { name: 'Tổng kết tuần', level: 1 });
  expect(screen.getByRole('status')).toHaveTextContent('Đã tổng kết');
  await userEvent.type(screen.getByLabelText('Trở ngại'), 'Sửa lại');
  await userEvent.tab();
  expect(review(ctx, 3)).toMatchObject({ obstacles: 'Sửa lại', doneAt: first });
  await userEvent.click(screen.getByRole('button', { name: 'Hoàn tất' }));
  await waitFor(() => expect(location.hash).toBe('#/plan/week/demo-cycle/4'));
  expect(review(ctx, 3)?.doneAt).toBe(first);
});

test('FR-REV-03 tuần 12 hoàn tất không mở bảng lập kế hoạch', async () => {
  await open(12);
  await userEvent.click(screen.getByRole('button', { name: 'Hoàn tất' }));
  await waitFor(() => expect(location.hash).toBe('#/plan/cycle/demo-cycle/review'));
  navigate('/plan/week/demo-cycle/12');
  await screen.findByRole('button', { name: 'Lên kế hoạch tuần' });
});

test('FR-REV-03 màn Tuần mở bảng kế hoạch ở kiểu lịch không trùng khóa', async () => {
  const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    await open(3);
    await userEvent.click(screen.getByRole('button', { name: 'Hoàn tất' }));
    await waitFor(() => expect(location.hash).toBe('#/plan/week/demo-cycle/4'));
    await userEvent.click(await screen.findByRole('button', { name: 'Lịch' }));
    expect(spy).not.toHaveBeenCalled();
  } finally {
    spy.mockRestore();
  }
});
