import { readFileSync } from 'node:fs';
import { render, screen, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { resetWeekDay } from '../../../src/plan/ui/week/WeekDays';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { navigate } from '../../../src/core/ui/router';
import type { Cycle } from '../../../src/plan/model/types';
import { loadSampleData } from '../../../src/plan/service/sample';
import { memoryServices } from '../../helpers/plan-app';

const now = () => new Date(2026, 5, 17, 9, 30);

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

/** Các thẻ là con trực tiếp của gốc màn. */
const cards = (root: HTMLElement) =>
  Array.from(root.children).filter((c) => c.matches('section.card')) as HTMLElement[];

test('Hôm nay: bốn thẻ (đầu ngày, sơ đồ, việc, liên kết nhanh), không thẻ lồng thẻ', async () => {
  await open('/plan/today');
  const root = (await screen.findByRole('heading', { level: 2, name: 'Sơ đồ ngày' })).closest(
    'section.today',
  ) as HTMLElement;
  const list = cards(root);
  expect(list).toHaveLength(4);
  expect(within(list[0]).getByRole('heading', { level: 1 })).toBeInTheDocument();
  expect(
    within(list[1]).getByRole('heading', { level: 2, name: 'Sơ đồ ngày' }),
  ).toBeInTheDocument();
  expect(within(list[2]).getAllByRole('region')).toHaveLength(2); // khung Công ty, Cá nhân
  expect(root.querySelectorAll('.card .card')).toHaveLength(0);
  expect(root.querySelectorAll('.paper')).toHaveLength(0);
});

test('Tuần: bốn thẻ (đầu tuần, sơ đồ tuần, việc tuần, khối giờ); bảng ngày mở trong thẻ đầu tuần', async () => {
  await open('/plan/week');
  const h1 = await screen.findByRole('heading', { name: /^Tuần/, level: 1 });
  const root = h1.closest('section.week') as HTMLElement;
  const list = cards(root);
  expect(list).toHaveLength(4);
  expect(within(list[0]).getByRole('heading', { level: 1 })).toBeInTheDocument();
  expect(within(list[1]).getByText('Sơ đồ tuần')).toBeInTheDocument();
  expect(within(list[2]).getByRole('heading', { level: 2, name: 'Việc tuần' })).toBeInTheDocument();
  expect(within(list[3]).getByRole('heading', { level: 2, name: 'Khối giờ' })).toBeInTheDocument();
  expect(list[0].querySelectorAll('.day-panel')).toHaveLength(0);
  await userEvent.click(within(list[0]).getByRole('button', { name: /^Thứ Tư/ }));
  expect(cards(root)).toHaveLength(4);
  expect(list[0].querySelectorAll('.day-panel')).toHaveLength(1);
  expect(
    within(list[0]).getByRole('heading', { level: 3, name: 'Thứ Tư, 17/6' }),
  ).toBeInTheDocument();
  expect(root.querySelectorAll('.card .card')).toHaveLength(0);
  expect(root.querySelectorAll('.paper')).toHaveLength(0);
});

test('Chu kỳ: bốn thẻ (tóm tắt, mục tiêu, điểm + sơ đồ, xóa)', async () => {
  const { ctx } = await open('/plan/today');
  const id = ctx.store.all<Cycle>('cycles')[0].id;
  navigate(`/plan/cycle/${id}`);
  const h2 = await screen.findByRole('heading', { level: 2, name: 'Mục tiêu' });
  const root = h2.closest('section.cycle') as HTMLElement;
  const list = cards(root);
  expect(list).toHaveLength(4);
  expect(within(list[0]).getByRole('button', { name: 'Sửa chu kỳ' })).toBeInTheDocument();
  expect(within(list[1]).getByRole('heading', { level: 2, name: 'Mục tiêu' })).toBeInTheDocument();
  expect(within(list[2]).getByText('Sơ đồ 12 tuần')).toBeInTheDocument();
  expect(within(list[3]).getByRole('button', { name: /Xóa chu kỳ/ })).toBeInTheDocument();
  expect(root.querySelectorAll('.card .card')).toHaveLength(0);
  expect(root.querySelectorAll('.paper')).toHaveLength(0);
});

test('Cài đặt: mỗi phần một thẻ', async () => {
  await open('/plan/settings');
  const h1 = await screen.findByRole('heading', { level: 1, name: 'Cài đặt' });
  const root = h1.parentElement as HTMLElement;
  expect(cards(root)).toHaveLength(5);
  expect(root.querySelectorAll('.card .card')).toHaveLength(0);
});

test('CSS: thẻ có nền bề mặt, viền, bo 14px; khung nhóm phẳng; chế độ tối tách bề mặt khỏi nền', () => {
  const css = readFileSync('src/styles.css', 'utf8');
  expect(css).toMatch(
    /\.card\s*\{[^}]*background: var\(--surface\)[^}]*border: 1px solid var\(--border\)[^}]*border-radius: 14px/,
  );
  expect(css).toMatch(/\.card \.frame\s*\{[^}]*box-shadow: none/);
  const dark = (css.match(/:root\[data-theme='dark'\]\s*\{([^}]*)\}/) ?? [])[1] ?? '';
  const get = (k: string) => dark.match(new RegExp(`--${k}:\\s*([^;]+);`))?.[1];
  expect(get('surface')).toBeTruthy();
  expect(get('surface')).not.toBe(get('bg'));
});
