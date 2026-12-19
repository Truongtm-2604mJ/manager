import { readFileSync } from 'node:fs';
import { render, screen, within } from '@testing-library/preact';
import { resetWeekDay } from '../../../src/plan/ui/week/WeekDays';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { navigate } from '../../../src/core/ui/router';
import { loadSampleData } from '../../../src/plan/service/sample';
import { memoryServices } from '../../helpers/plan-app';

const now = () => new Date(2026, 5, 17, 9, 30);
const css = readFileSync('src/styles.css', 'utf8');

beforeEach(() => {
  resetWeekDay();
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

test('FR-WEEK-05 tiêu đề tuần: ngày một dòng, tên chu kỳ dòng riêng có title đầy đủ', async () => {
  await open('/plan/week');
  await screen.findByRole('heading', { name: /^Tuần/, level: 1 });
  const ttl = screen.getByRole('heading', { name: /^Tuần/, level: 1 }).parentElement!;
  const dates = within(ttl).getByText(/^\d+\/\d+ – \d+\/\d+$/);
  const cycle = within(ttl).getByText('Mẫu: Chu kỳ 12 tuần');
  expect(dates.nextElementSibling).toBe(cycle);
  expect(cycle).toHaveAttribute('title', 'Mẫu: Chu kỳ 12 tuần');
  expect(css).toMatch(/\.sub-cycle\s*\{[^}]*text-overflow:\s*ellipsis/);
});

test('NFR-USE-03 giờ không ngắt giữa khoảng (nowrap)', async () => {
  await open('/plan/week');
  await screen.findByRole('heading', { name: /^Tuần/, level: 1 });
  expect(css).toMatch(/\.time-range\s*\{[^}]*white-space:\s*nowrap/);
  const ranges = await screen.findAllByText(/^\d{2}:\d{2}–\d{2}:\d{2}$/);
  expect(ranges.length).toBeGreaterThan(0);
  for (const el of ranges) expect(el.closest('.time-range')).not.toBeNull();
});
