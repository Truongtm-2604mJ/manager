import { render, screen } from '@testing-library/preact';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { navigate } from '../../../src/core/ui/router';
import { closeCycle, updateCycle } from '../../../src/plan/service/cycle';
import { loadSampleData } from '../../../src/plan/service/sample';
import { weekTable } from '../../../src/plan/service/score';
import { cellState } from '../../../src/plan/ui/cycle/WeekGrid';
import { memoryServices } from '../../helpers/plan-app';

const now = () => new Date(2026, 5, 17, 9, 30, 0, 0); // thứ Tư 2026-06-17, tuần 3 của chu kỳ mẫu

beforeEach(() => {
  lang.value = 'vi';
  location.hash = '#/plan/today';
  navigate('/plan/today');
});

async function open(
  prep?: (ctx: Awaited<ReturnType<typeof memoryServices>>['ctx']) => Promise<void>,
) {
  const services = await memoryServices(now);
  await loadSampleData(services.ctx);
  await prep?.(services.ctx);
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  navigate('/plan/cycle/demo-cycle');
  await screen.findByRole('heading', { level: 2, name: 'Điểm 12 tuần' });
  const grid = document.querySelector('.week-grid') as HTMLElement;
  return { services, grid, links: Array.from(grid.querySelectorAll('a')) };
}

const sc = (passed: boolean | null) => ({
  planned: 0,
  done: 0,
  value: passed === null ? null : 50,
  threshold: 70,
  passed,
});
const row = (w: boolean | null, s: boolean | null) => ({ work: sc(w), self: sc(s) });

test('FR-STAT-02 cellState: chỉ tuần đã xong mới tô màu', () => {
  expect(cellState(row(true, false), 2, 3, false)).toBe('no');
  expect(cellState(row(true, true), 2, 3, false)).toBe('ok');
  expect(cellState(row(true, null), 2, 3, false)).toBe('ok');
  expect(cellState(row(null, null), 2, 3, false)).toBe('none');
  expect(cellState(row(false, false), 3, 3, false)).toBe('none'); // tuần hiện tại chưa xong
  expect(cellState(row(false, true), 12, null, true)).toBe('no'); // chu kỳ đã đóng
  expect(cellState(row(true, true), 5, null, false)).toBe('none');
});

test('FR-STAT-02 lưới 12 tuần có 13 ô, màu kèm chữ Đạt / Chưa đạt, tuần 13 không chấm điểm', async () => {
  const { services, grid, links } = await open();
  expect(links).toHaveLength(13);
  const table = weekTable(services.ctx, 'demo-cycle');
  links.forEach((a, i) => {
    const n = i + 1;
    expect(a.getAttribute('href')).toBe(`#/plan/week/demo-cycle/${n}`);
    if (n === 13) return;
    const r = table[i];
    expect(a.textContent).toContain(`Tuần ${n}`);
    expect(a.textContent).toMatch(/\d+\/\d+/);
    for (const g of [r.work, r.self])
      expect(a.textContent).toContain(g.value === null ? '·' : `${Math.round(g.value)}%`);
    const state = cellState(r, n, 3, false);
    expect(a.classList.contains('ok')).toBe(state === 'ok');
    expect(a.classList.contains('no')).toBe(state === 'no');
    if (state === 'ok') expect(a.textContent).toContain('Đạt');
    if (state === 'no') expect(a.textContent).toContain('Chưa đạt');
    if (state === 'none') expect(a.textContent).not.toMatch(/Đạt|Chưa đạt/);
    expect(a.classList.contains('future')).toBe(n > 3);
    expect(a.getAttribute('aria-current')).toBe(n === 3 ? 'true' : null);
  });
  const review = links[12];
  expect(review.classList.contains('review')).toBe(true);
  expect(review.textContent).toContain('Tuần 13 · Tổng kết');
  expect(review.textContent).not.toMatch(/%|Đạt/);
  expect(review.classList.contains('ok') || review.classList.contains('no')).toBe(false);
  expect(grid.nextElementSibling?.className).toBe('grid-legend');
  expect(grid.nextElementSibling?.textContent).toMatch(/chữ xanh · .*: chữ cam · nền xanh lá/);
});

test('FR-STAT-02 chu kỳ đã đóng: tuần 12 chưa đạt tô hồng, không ô nào là hiện tại', async () => {
  const { links } = await open((ctx) => closeCycle(ctx, 'demo-cycle').then(() => undefined));
  expect(links.some((a) => a.hasAttribute('aria-current'))).toBe(false);
  expect(links.some((a) => a.classList.contains('future'))).toBe(false);
  expect(links[12].classList.contains('no') || links[12].classList.contains('ok')).toBe(false);
});

test('FR-STAT-02 chu kỳ sắp tới: không ô nào tô màu hay là hiện tại', async () => {
  const { links } = await open((ctx) =>
    updateCycle(ctx, 'demo-cycle', { start: '2026-08-31' }).then(() => undefined),
  );
  expect(links.some((a) => a.classList.contains('ok') || a.classList.contains('no'))).toBe(false);
  expect(links.some((a) => a.hasAttribute('aria-current'))).toBe(false);
});

test('FR-CYC-01 tiêu đề danh sách chu kỳ là "Các chu kỳ 12 tuần"', async () => {
  const services = await memoryServices(now);
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  navigate('/plan/cycles');
  expect(await screen.findByRole('heading', { level: 1, name: 'Các chu kỳ 12 tuần' })).toBeTruthy();
  lang.value = 'en';
  expect(await screen.findByRole('heading', { level: 1, name: '12-week cycles' })).toBeTruthy();
});
