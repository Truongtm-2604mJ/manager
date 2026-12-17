import { render, screen } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { navigate } from '../../../src/core/ui/router';
import type { Cycle, CycleReview } from '../../../src/plan/model/types';
import { createCycle } from '../../../src/plan/service/cycle';
import { memoryServices } from '../../helpers/plan-app';

let tick = 0;
const now = () => new Date(2026, 5, 17, 9, 30, 0, tick++ % 900);

beforeEach(() => {
  lang.value = 'vi';
  location.hash = '#/plan/today';
  navigate('/plan/today');
});

async function open(start: string) {
  const services = await memoryServices(now);
  const c = await createCycle(services.ctx, { name: 'Chu kỳ thử', start: start as never });
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { name: 'Hôm nay' });
  navigate(`/plan/cycle/${c.id}/review`);
  await screen.findByRole('heading', { name: 'Tổng kết chu kỳ', level: 1 });
  return { services, id: c.id };
}

test('FR-REV-04 từ ngày cuối tuần 12 mới mời tổng kết', async () => {
  // 2026-06-17 nằm trong tuần 3 của chu kỳ bắt đầu 2026-06-01: chưa đến lúc.
  await open('2026-06-01');
  expect(screen.getByText(/Chưa đến lúc tổng kết/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Hoàn tất' })).toBeNull();
});

test('FR-REV-04 hoàn tất thì chu kỳ Đã kết thúc và gợi ý tạo chu kỳ mới', async () => {
  const { services, id } = await open('2026-02-02');
  expect(screen.queryByText(/Chưa đến lúc tổng kết/)).toBeNull();
  await userEvent.type(screen.getByLabelText('Bài học rút ra'), 'Giữ nhịp');
  await userEvent.tab();
  expect(services.ctx.store.get<CycleReview>('cycleReviews', id)?.lessons).toBe('Giữ nhịp');
  await userEvent.type(screen.getByLabelText('Mang sang chu kỳ sau'), 'Đọc sách');
  await userEvent.click(screen.getByRole('button', { name: 'Hoàn tất' }));
  await screen.findByText('Chu kỳ đã kết thúc.');
  const rv = services.ctx.store.get<CycleReview>('cycleReviews', id);
  expect(rv).toMatchObject({ lessons: 'Giữ nhịp', carryOver: 'Đọc sách' });
  expect(rv?.doneAt).toBeTruthy();
  expect(services.ctx.store.get<Cycle>('cycles', id)?.closedAt).toBeTruthy();
  await userEvent.click(screen.getByRole('button', { name: 'Tạo chu kỳ mới' }));
  await screen.findByRole('button', { name: 'Tạo chu kỳ' });
  expect(location.hash).toBe('#/plan/cycles');
  expect((screen.getByLabelText('Ngày bắt đầu') as HTMLInputElement).value).toMatch(
    /^\d{4}-\d{2}-\d{2}$/,
  );
});

test('FR-REV-04 chu kỳ đóng tay chưa tổng kết thì chỉ xem và nhắc mở lại', async () => {
  const { services, id } = await open('2026-02-02');
  const { closeCycle } = await import('../../../src/plan/service/cycle');
  await closeCycle(services.ctx, id);
  await screen.findByText(/Mở lại chu kỳ nếu muốn sửa/);
  expect(screen.queryByRole('button', { name: 'Hoàn tất' })).toBeNull();
  expect((screen.getByLabelText('Bài học rút ra') as HTMLTextAreaElement).readOnly).toBe(true);
});

test('FR-REV-04 chu kỳ không có thì báo thân thiện', async () => {
  const services = await memoryServices(now);
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { name: 'Hôm nay' });
  navigate('/plan/cycle/nope/review');
  await screen.findByText('Không tìm thấy chu kỳ này.');
});
