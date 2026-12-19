import { render, screen } from '@testing-library/preact';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { navigate } from '../../../src/core/ui/router';
import { closeCycle, updateCycle } from '../../../src/plan/service/cycle';
import { loadSampleData } from '../../../src/plan/service/sample';
import type { DayTask } from '../../../src/plan/model/types';
import { cellState } from '../../../src/plan/ui/cycle/WeekGrid';
import { memoryServices } from '../../helpers/plan-app';

const WED = new Date(2026, 5, 17, 9, 30, 0, 0); // thứ Tư 2026-06-17, tuần 3 của chu kỳ mẫu (bắt đầu 2026-06-01)
const WEEK13 = new Date(2026, 7, 24, 9, 30, 0, 0); // ngày thứ 85 của chu kỳ: tuần 13

beforeEach(() => {
  lang.value = 'vi';
  location.hash = '#/plan/today';
  navigate('/plan/today');
});

type Ctx = Awaited<ReturnType<typeof memoryServices>>['ctx'];

/** Thêm việc ngày vào chu kỳ mẫu: tuần 1 đạt cả hai nhóm (ok), tuần 2 nhóm cá nhân 0% (no),
 *  tuần 11 chỉ nhóm công việc đạt (ok), tuần 12 nhóm công việc 0% (no). Tuần 3 mẫu: 50% / 0% (no). */
async function addScores(ctx: Ctx) {
  const put = (id: string, wt: string, date: string, percent: 0 | 100) =>
    ctx.store.put<DayTask>('dayTasks', {
      id,
      weekTaskId: `demo-wt-${wt}`,
      date: date as DayTask['date'],
      start: '09:00',
      end: '10:00',
      name: '',
      desc: '',
      priority: 'medium',
      percent,
      feedback: '',
    });
  await put('t-1w', 'w1', '2026-06-01', 100);
  await put('t-1s', 's1', '2026-06-01', 100);
  await put('t-2w', 'w1', '2026-06-08', 100);
  await put('t-2s', 's1', '2026-06-08', 0);
  await put('t-11w', 'w1', '2026-08-10', 100);
  await put('t-12w', 'w1', '2026-08-17', 0);
}

async function open(prep?: (ctx: Ctx) => Promise<void>, at: Date = WED) {
  // Dữ liệu mẫu nạp vào ngày WED (chu kỳ bắt đầu 2026-06-01), rồi mới đặt giờ hiện tại là `at`.
  let clock = WED;
  const services = await memoryServices(() => clock);
  await loadSampleData(services.ctx);
  await addScores(services.ctx);
  await prep?.(services.ctx);
  clock = at;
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

const cls = (a: HTMLElement) =>
  a.classList.contains('ok') ? 'ok' : a.classList.contains('no') ? 'no' : 'none';

test('FR-STAT-02 lưới 12 tuần có 13 ô, màu kèm chữ Đạt / Chưa đạt, tuần 13 không chấm điểm', async () => {
  const { grid, links } = await open();
  expect(links).toHaveLength(13);
  links.forEach((a, i) => {
    const n = i + 1;
    expect(a.getAttribute('href')).toBe(`#/plan/week/demo-cycle/${n}`);
    if (n === 13) return;
    expect(a.textContent).toContain(`Tuần ${n}`);
    expect(a.textContent).toMatch(/\d+\/\d+/);
    expect(a.classList.contains('future')).toBe(n > 3);
    expect(a.getAttribute('aria-current')).toBe(n === 3 ? 'true' : null);
  });
  // Tuần đã qua: đạt -> ok, có nhóm chưa đạt -> no, chưa có điểm -> không màu.
  expect(cls(links[0])).toBe('ok');
  expect(links[0].textContent).toContain('100%');
  expect(links[0].textContent).toContain('Đạt');
  expect(links[0].textContent).not.toContain('Chưa đạt');
  expect(cls(links[1])).toBe('no');
  expect(links[1].textContent).toContain('Chưa đạt');
  // Tuần hiện tại dưới ngưỡng (50% / 0%) vẫn không tô màu và không có chữ Đạt.
  expect(cls(links[2])).toBe('none');
  expect(links[2].textContent).toContain('50%');
  expect(links[2].textContent).not.toMatch(/Đạt/);
  // Tuần sau tuần hiện tại có điểm (11, 12) cũng không tô màu.
  expect(cls(links[10])).toBe('none');
  expect(cls(links[11])).toBe('none');
  const review = links[12];
  expect(review.classList.contains('review')).toBe(true);
  expect(review.textContent).toContain('Tuần 13 · Tổng kết');
  expect(review.textContent).not.toMatch(/%|Đạt/);
  expect(cls(review)).toBe('none');
  expect(grid.nextElementSibling?.className).toBe('grid-legend');
  expect(grid.nextElementSibling?.textContent).toMatch(/chữ xanh · .*: chữ cam · nền xanh lá/);
});

test('FR-STAT-02 chu kỳ đã đóng: mọi tuần 1–12 đã xong nên tô màu, không ô nào là hiện tại', async () => {
  const { links } = await open((ctx) => closeCycle(ctx, 'demo-cycle').then(() => undefined));
  expect(cls(links[0])).toBe('ok');
  expect(cls(links[1])).toBe('no');
  expect(cls(links[2])).toBe('no'); // tuần 3 chưa đạt, trước đó là tuần hiện tại nên không màu
  expect(cls(links[3])).toBe('none'); // không có điểm
  expect(cls(links[10])).toBe('ok');
  expect(cls(links[11])).toBe('no');
  expect(links[11].textContent).toContain('Chưa đạt');
  expect(links.some((a) => a.hasAttribute('aria-current'))).toBe(false);
  expect(links.some((a) => a.classList.contains('future'))).toBe(false);
  expect(cls(links[12])).toBe('none');
});

test('FR-STAT-02 hôm nay ở tuần 13: tuần 1–12 tô màu, ô 13 là hiện tại nhưng không tô màu', async () => {
  const { links } = await open(undefined, WEEK13);
  expect(cls(links[0])).toBe('ok');
  expect(cls(links[1])).toBe('no');
  expect(cls(links[2])).toBe('no');
  expect(cls(links[10])).toBe('ok');
  expect(cls(links[11])).toBe('no');
  expect(links.slice(0, 12).some((a) => a.classList.contains('future'))).toBe(false);
  expect(links.slice(0, 12).some((a) => a.hasAttribute('aria-current'))).toBe(false);
  expect(links[12].getAttribute('aria-current')).toBe('true');
  expect(cls(links[12])).toBe('none');
});

test('FR-STAT-02 chu kỳ sắp tới: không ô nào tô màu hay là hiện tại', async () => {
  const { links } = await open((ctx) =>
    updateCycle(ctx, 'demo-cycle', { start: '2026-08-31' }).then(() => undefined),
  );
  expect(links.some((a) => a.classList.contains('ok') || a.classList.contains('no'))).toBe(false);
  expect(links.some((a) => a.hasAttribute('aria-current'))).toBe(false);
});

test('FR-CYC-01 tiêu đề danh sách chu kỳ là "Các chu kỳ 12 tuần"', async () => {
  const services = await memoryServices(() => WED);
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  navigate('/plan/cycles');
  expect(await screen.findByRole('heading', { level: 1, name: 'Các chu kỳ 12 tuần' })).toBeTruthy();
  lang.value = 'en';
  expect(await screen.findByRole('heading', { level: 1, name: '12-week cycles' })).toBeTruthy();
});
