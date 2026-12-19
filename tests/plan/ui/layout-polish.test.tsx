import { readFileSync } from 'node:fs';
import { render, screen, waitFor } from '@testing-library/preact';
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
  const dates = document.querySelector('.dayhead .ttl .sub-dates') as HTMLElement;
  const cycle = document.querySelector('.dayhead .ttl .sub-cycle') as HTMLElement;
  expect(dates.textContent).toMatch(/\d+\/\d+ – \d+\/\d+/);
  expect(cycle.textContent).not.toBe('');
  expect(cycle).toHaveAttribute('title', cycle.textContent!);
  expect(css).toMatch(/\.sub-cycle\s*\{[^}]*text-overflow:\s*ellipsis/);
});

test('NFR-USE-03 giờ không ngắt giữa khoảng (nowrap)', async () => {
  await open('/plan/week');
  await screen.findByRole('heading', { name: /^Tuần/, level: 1 });
  expect(css).toMatch(/\.time-range\s*\{[^}]*white-space:\s*nowrap/);
  await waitFor(() => expect(document.querySelectorAll('.time-range').length).toBeGreaterThan(0));
  for (const el of document.querySelectorAll('.time-range'))
    expect(el.textContent).toMatch(/^\d{2}:\d{2}–\d{2}:\d{2}$/);
});

test('NFR-USE-03 thanh thẻ: thẻ đang chọn được cuộn vào tầm nhìn, có mờ mép khi cuộn được', async () => {
  const spy = vi.fn();
  Element.prototype.scrollIntoView = spy;
  await open('/plan/cycles');
  await waitFor(() => expect(spy.mock.contexts.at(-1)).toHaveTextContent('12 tuần'));
  expect(spy.mock.contexts.at(-1)).toHaveAttribute('aria-current', 'page');
  expect(css).toMatch(/\.subtabs[^{]*\{[^}]*mask-image/);
});
