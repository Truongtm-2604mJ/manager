import { render, screen } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { navigate } from '../../../src/core/ui/router';
import type { DayReview, DayTask } from '../../../src/plan/model/types';
import { loadSampleData } from '../../../src/plan/service/sample';
import { memoryServices } from '../../helpers/plan-app';

const now = () => new Date(2026, 5, 17, 21, 0); // thứ Tư 2026-06-17
const TODAY = '2026-06-17';

beforeEach(() => {
  lang.value = 'vi';
  location.hash = '#/plan/today';
  navigate('/plan/today');
});

async function open() {
  const services = await memoryServices(now);
  await loadSampleData(services.ctx);
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  navigate(`/plan/day/${TODAY}/review`);
  await screen.findByRole('heading', { name: 'Tổng kết ngày' });
  return services;
}

const review = (ctx: Awaited<ReturnType<typeof open>>['ctx']) =>
  ctx.store.get<DayReview>('dayReviews', TODAY);

test('FR-REV-02 việc chưa đánh giá hiện trước và đánh giá ngay tại chỗ; điểm ngày cập nhật', async () => {
  const { ctx } = await open();
  const unrated = ctx.store
    .all<DayTask>('dayTasks')
    .filter((d) => d.date === TODAY && (d.percent ?? null) === null);
  expect(unrated.length).toBeGreaterThan(0);
  const triggers = screen.getAllByRole('button', { name: /^Đánh giá / });
  expect(triggers).toHaveLength(unrated.length);
  const scoreBefore = screen.getByRole('group', { name: 'Điểm ngày' }).textContent;
  await userEvent.click(triggers[0]);
  await userEvent.click(screen.getByRole('button', { name: '100%' }));
  expect(screen.getAllByRole('button', { name: /^Đánh giá / })).toHaveLength(unrated.length - 1);
  expect(screen.getByRole('group', { name: 'Điểm ngày' }).textContent).not.toBe(scoreBefore);
});

test('FR-REV-02 lưu điều biết ơn, một câu, ghi chú; mở lại vẫn còn', async () => {
  const { ctx } = await open();
  await userEvent.type(screen.getByLabelText('Điều biết ơn'), 'Gia đình');
  await userEvent.type(screen.getByLabelText('Một câu về hôm nay'), 'Một ngày ổn');
  await userEvent.type(screen.getByLabelText('Ghi chú'), 'Mai dậy sớm');
  await userEvent.tab();
  expect(review(ctx)).toMatchObject({
    gratitude: 'Gia đình',
    oneSentence: 'Một ngày ổn',
    notes: 'Mai dậy sớm',
  });
  navigate('/plan/today');
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  navigate(`/plan/day/${TODAY}/review`);
  expect(await screen.findByLabelText('Điều biết ơn')).toHaveValue('Gia đình');
  expect(screen.getByLabelText('Ghi chú')).toHaveValue('Mai dậy sớm');
});

test('FR-REV-02 Hoàn tất đặt doneAt; sau đó vẫn sửa được', async () => {
  const { ctx } = await open();
  await userEvent.type(screen.getByLabelText('Điều biết ơn'), 'Bạn bè');
  await userEvent.click(screen.getByRole('button', { name: 'Hoàn tất' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Đã tổng kết');
  expect(review(ctx)?.doneAt).toBeTruthy();
  expect(review(ctx)?.gratitude).toBe('Bạn bè');
  await userEvent.type(screen.getByLabelText('Ghi chú'), 'Thêm');
  await userEvent.tab();
  expect(review(ctx)?.notes).toBe('Thêm');
  expect(review(ctx)?.doneAt).toBeTruthy();
});

test('FR-REV-02 có lối tắt sang lên kế hoạch ngày mai', async () => {
  await open();
  await userEvent.click(screen.getByRole('link', { name: 'Lên kế hoạch ngày mai' }));
  expect(location.hash).toBe('#/plan/day/2026-06-18/plan');
});
