import { render, screen, within } from '@testing-library/preact';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { navigate } from '../../../src/core/ui/router';
import { closeCycle } from '../../../src/plan/service/cycle';
import { loadSampleData } from '../../../src/plan/service/sample';
import type { DayTask, Tactic } from '../../../src/plan/model/types';
import { cellOpacity } from '../../../src/plan/ui/timeline/CycleTimeline';
import { memoryServices } from '../../helpers/plan-app';

const WED = new Date(2026, 5, 17, 9, 30, 0, 0); // tuần 3 của chu kỳ mẫu

beforeEach(() => {
  lang.value = 'vi';
  location.hash = '#/plan/today';
  navigate('/plan/today');
});

type Ctx = Awaited<ReturnType<typeof memoryServices>>['ctx'];

async function open(prep?: (ctx: Ctx) => Promise<void>, sample = true) {
  const services = await memoryServices(() => WED);
  if (sample) await loadSampleData(services.ctx);
  await prep?.(services.ctx);
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  navigate('/plan/cycle/demo-cycle');
  const h = await screen.findByRole('heading', { level: 2, name: 'Sơ đồ 12 tuần' });
  const card = h.parentElement as HTMLElement;
  return { services, card };
}

test('cellOpacity', () => {
  expect(cellOpacity(0, 0)).toBe(0.18);
  expect(cellOpacity(4, 2)).toBeCloseTo(0.675, 10);
  expect(cellOpacity(3, 3)).toBe(1);
});

test('tiêu đề cột 1…12, cột 13 tổng kết, đúng cột hôm nay', async () => {
  const { card } = await open();
  const heads = Array.from(card.querySelectorAll('.tl-12-head > span'));
  expect(heads.map((h) => h.textContent)).toEqual([...Array(13)].map((_, i) => String(i + 1)));
  const r = heads[12];
  expect(r.classList.contains('review')).toBe(true);
  expect(r.getAttribute('title')).toBe('Tuần 13 · Tổng kết');
  expect(r.getAttribute('aria-label')).toBe('Tuần 13 · Tổng kết');
  expect(r.getAttribute('role')).toBe('img');
  const today = card.querySelectorAll('.tl-12-head .tl-today');
  expect(today).toHaveLength(1);
  expect(today[0].textContent).toBe('3');
  expect(card.textContent).toContain('Mỗi ô là một tuần.');
});

test('mỗi chiến thuật một hàng, nhóm công việc trước, ô là liên kết có độ đậm theo việc xong', async () => {
  const { card } = await open();
  const rows = Array.from(card.querySelectorAll('.tl-12-row'));
  expect(rows.map((r) => r.querySelector('a.tl-12-name')?.textContent)).toEqual([
    'Mẫu: Học một bài',
    'Mẫu: Làm việc sâu',
    'Mẫu: Đọc sách',
    'Mẫu: Tập thể dục',
  ]);
  expect(within(rows[1] as HTMLElement).getByText('Mẫu: Hoàn thành dự án A')).toBeTruthy();
  const links = Array.from(rows[1].querySelectorAll('.tl-12-cell'));
  expect(rows[1].querySelectorAll('.tl-12 a')).toHaveLength(0);
  const name = rows[1].querySelector('a.tl-12-name') as HTMLAnchorElement;
  expect(name.getAttribute('href')).toBe('#/plan/tactic/demo-tactic-w1');
  expect(name.textContent).toBe('Mẫu: Làm việc sâu');
  expect(links).toHaveLength(12);
  expect(links[0].getAttribute('role')).toBe('img');
  expect(links[0].classList.contains('work')).toBe(true);
  expect(rows[2].querySelector('.tl-12-cell')?.classList.contains('self')).toBe(true);
  const fill = (a: Element) => (a.querySelector('.tl-c') as HTMLElement).style.opacity;
  expect(fill(links[0])).toBe('0.18'); // tuần 1 chưa có việc ngày
  const w3 = links[2];
  const m = /(\d+)\/(\d+) việc xong/.exec(w3.getAttribute('aria-label') ?? '');
  expect(w3.getAttribute('aria-label')).toMatch(/^Tuần 3: /);
  const [done, total] = [Number(m?.[1]), Number(m?.[2])];
  expect(total).toBeGreaterThan(0);
  expect(Number(fill(w3))).toBeCloseTo(cellOpacity(total, done), 5);
  expect(card.querySelectorAll('.tl-12-row .review a')).toHaveLength(0);
  expect(rows[1].querySelector('.tl-12-wk13')?.querySelector('a, .tl-c')).toBeNull();
});

test('đếm đúng việc ngày xong theo chiến thuật và tuần', async () => {
  const { card, services } = await open(async (ctx) => {
    const put = (id: string, percent: 0 | 50 | 100) =>
      ctx.store.put<DayTask>('dayTasks', {
        id,
        weekTaskId: 'demo-wt-w1',
        date: '2026-06-17' as DayTask['date'],
        start: '09:00',
        end: '10:00',
        name: '',
        desc: '',
        priority: 'medium',
        percent,
        feedback: '',
      });
    await put('x1', 100);
    await put('x2', 50);
  });
  const mine = services.ctx.store
    .all<DayTask>('dayTasks')
    .filter((d) => d.weekTaskId === 'demo-wt-w1');
  const done = mine.filter((d) => d.percent === 100).length;
  expect(mine.length).toBeGreaterThanOrEqual(2);
  const rows = Array.from(card.querySelectorAll('.tl-12-row'));
  const deep = rows.find((r) => r.textContent?.includes('Làm việc sâu')) as Element;
  const cells = deep.querySelectorAll('.tl-12-cell');
  expect(cells[2].getAttribute('aria-label')).toBe(`Tuần 3: ${done}/${mine.length} việc xong`);
  expect((cells[2].querySelector('.tl-c') as HTMLElement).style.opacity).toBe(
    String(cellOpacity(mine.length, done)),
  );
  expect(cells[3].getAttribute('aria-label')).toBe('Tuần 4: 0/0 việc xong');
});

test('chiến thuật không hoạt động bị ẩn; tuần được cắt về 1..12', async () => {
  const { card } = await open(async (ctx) => {
    const tac = ctx.store.get<Tactic>('tactics', 'demo-tactic-s2') as Tactic;
    await ctx.store.put<Tactic>('tactics', { ...tac, active: false });
    const w1 = ctx.store.get<Tactic>('tactics', 'demo-tactic-w2') as Tactic;
    await ctx.store.put<Tactic>('tactics', { ...w1, fromWeek: 0, toWeek: 14 });
  });
  const rows = card.querySelectorAll('.tl-12-row');
  expect(rows).toHaveLength(3);
  const second = Array.from(rows).find((r) => r.textContent?.includes('Học một bài')) as Element;
  expect(second.querySelectorAll('.tl-12-cell')).toHaveLength(12);
  expect(card.querySelector('.tl-12-wk13 a, .tl-12 a')).toBeNull();
});

test('chiến thuật chỉ ở tuần 13 không vẽ ô nào', async () => {
  const { card } = await open(async (ctx) => {
    const tac = ctx.store.get<Tactic>('tactics', 'demo-tactic-w2') as Tactic;
    await ctx.store.put<Tactic>('tactics', { ...tac, fromWeek: 13, toWeek: 13 });
  });
  const rows = Array.from(card.querySelectorAll('.tl-12-row'));
  const r = rows.find((x) => x.textContent?.includes('Học một bài')) as HTMLElement;
  expect(within(r).getByRole('link', { name: 'Mẫu: Học một bài' })).toBeTruthy();
  expect(r.querySelectorAll('.tl-12-cell')).toHaveLength(0);
  expect(r.querySelector('.tl-c')).toBeNull();
});

test('chu kỳ đã đóng không có cột hôm nay', async () => {
  const { card } = await open((ctx) => closeCycle(ctx, 'demo-cycle').then(() => undefined));
  expect(card.querySelector('.tl-today')).toBeNull();
});

test('chưa có chiến thuật thì hiện chữ trống', async () => {
  const { card } = await open(async (ctx) => {
    for (const t of ctx.store.all<Tactic>('tactics')) await ctx.store.remove('tactics', t.id);
  });
  expect(card.textContent).toContain('Chưa có chiến thuật 12 tuần nào.');
  expect(card.querySelector('.tl-12-row')).toBeNull();
});

test('tiếng Anh', async () => {
  lang.value = 'en';
  const services = await memoryServices(() => WED);
  await loadSampleData(services.ctx);
  render(<App services={Promise.resolve(services)} />);
  await screen.findByRole('heading', { level: 1, name: /\d{2}\/\d{2}\/\d{4}/ });
  navigate('/plan/cycle/demo-cycle');
  const h = await screen.findByRole('heading', { level: 2, name: '12-week timeline' });
  expect((h.parentElement as HTMLElement).textContent).toContain('Each cell is a week.');
});
