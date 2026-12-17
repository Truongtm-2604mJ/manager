import { render, screen, waitFor } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { navigate } from '../../../src/core/ui/router';
import type { WeekReview } from '../../../src/plan/model/types';
import { loadSampleData } from '../../../src/plan/service/sample';
import { memoryServices } from '../../helpers/plan-app';

const now = () => new Date(2026, 5, 17, 9, 30);

beforeEach(() => {
  lang.value = 'vi';
  location.hash = '#/plan/today';
  navigate('/plan/today');
});

async function open(week: number) {
  const services = await memoryServices(now);
  await loadSampleData(services.ctx);
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { name: 'Hôm nay' });
  navigate(`/plan/week/demo-cycle/${week}/review`);
  await screen.findByRole('heading', { name: 'Tổng kết tuần', level: 1 });
  return services;
}

const review = (ctx: Awaited<ReturnType<typeof open>>['ctx'], week: number) =>
  ctx.store.get<WeekReview>('weekReviews', `demo-cycle:${week}`);

test('FR-REV-03 tổng kết tuần lưu bốn ô và điểm tuần có kết luận', async () => {
  const { ctx } = await open(3);
  expect(screen.getByRole('group', { name: 'Điểm tuần' }).textContent).toMatch(/Đạt|Chưa đạt/);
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

test('FR-REV-03 tuần 12 hoàn tất dẫn về chu kỳ', async () => {
  const { ctx } = await open(12);
  await userEvent.click(screen.getByRole('button', { name: 'Hoàn tất' }));
  await waitFor(() => expect(location.hash).toBe('#/plan/cycle/demo-cycle'));
  expect(review(ctx, 12)?.doneAt).toBeTruthy();
});
