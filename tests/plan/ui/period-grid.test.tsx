import { render, screen, within } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { App } from '../../../src/app/App';
import { lang } from '../../../src/core/i18n/i18n';
import { navigate } from '../../../src/core/ui/router';
import { closeCycle, updateCycle } from '../../../src/plan/service/cycle';
import { loadSampleData } from '../../../src/plan/service/sample';
import type { DayTask } from '../../../src/plan/model/types';
import {
  PeriodGrid,
  bandTone,
  periodState,
  type PeriodCell,
  type PeriodGroup,
} from '../../../src/plan/ui/PeriodGrid';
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
  const grid = document.querySelector('.period-grid') as HTMLElement;
  return { services, grid, links: Array.from(grid.querySelectorAll('a')) };
}

const pg = (value: number | null, threshold = 70): PeriodGroup => ({
  group: 'work',
  value,
  threshold,
});

test('FR-STAT-02 periodState: chỉ kỳ đã xong mới tô màu', () => {
  expect(periodState([pg(80), pg(70)], true)).toBe('ok'); // đúng ngưỡng là đạt
  expect(periodState([pg(80), pg(69)], true)).toBe('no');
  expect(periodState([pg(80), pg(null)], true)).toBe('ok');
  expect(periodState([pg(null), pg(40)], true)).toBe('no');
  expect(periodState([pg(null), pg(null)], true)).toBe('none');
  expect(periodState([], true)).toBe('none');
  expect(periodState([pg(10)], false)).toBe('none'); // chưa xong
  expect(periodState([pg(90)], false)).toBe('none');
});

const fake = (over: Partial<PeriodCell> & { key: string }): PeriodCell => ({
  title: 'T2',
  sub: '1/6',
  groups: [
    { group: 'work', value: 80, threshold: 70, name: 'Công ty' },
    { group: 'self', value: 40, threshold: 50, name: 'Cá nhân' },
  ],
  state: 'none',
  current: false,
  future: false,
  label: 'Ô thử',
  ...over,
});

test('FR-STAT-02 PeriodGrid: ô có onSelect là nút aria-pressed, ô muted làm mờ nhóm, 7 cột', async () => {
  const picked: string[] = [];
  render(
    <PeriodGrid
      columns={7}
      caption="Lưới thử"
      legend={{ work: 'Công ty', self: 'Cá nhân' }}
      cells={[
        fake({ key: 'a', label: 'Ô A', selected: true, onSelect: () => picked.push('a') }),
        fake({
          key: 'b',
          label: 'Ô B',
          selected: false,
          onSelect: () => picked.push('b'),
          muted: ['self'],
        }),
        fake({ key: 'c', label: 'Ô C', state: 'no', href: '/plan/today/2026-06-01' }),
      ]}
    />,
  );
  const grid = within(screen.getByRole('group', { name: 'Lưới thử' }));
  expect(screen.getByRole('group', { name: 'Lưới thử' }).style.getPropertyValue('--cols')).toBe(
    '7',
  );
  const a = grid.getByRole('button', { name: 'Ô A' });
  const b = grid.getByRole('button', { name: 'Ô B' });
  expect(a.getAttribute('aria-pressed')).toBe('true');
  expect(b.getAttribute('aria-pressed')).toBe('false');
  await userEvent.click(b);
  expect(picked).toEqual(['b']);
  expect(b.querySelector('.pg-band.g-work')?.classList.contains('pg-muted')).toBe(false);
  expect(b.querySelector('.pg-band.g-self')?.classList.contains('pg-muted')).toBe(true);
  const c = grid.getByRole('link', { name: 'Ô C' });
  expect(c.getAttribute('href')).toBe('#/plan/today/2026-06-01');
  expect(c.classList.contains('no')).toBe(true);
  expect(c.textContent).toContain('✗'); // 7 cột: màu luôn kèm dấu ✗ (chữ ở nhãn ô)
  const legend = screen.getByText(/^trên: Công ty · dưới: Cá nhân$/).closest('.grid-legend')!;
  expect(legend.tagName).toBe('DIV');
});

test('FR-STAT-02 PeriodGrid: số hiển thị khớp đạt / chưa đạt (84,6 so với ngưỡng 85)', () => {
  const g = (value: number): PeriodGroup => ({
    group: 'work',
    value,
    threshold: 85,
    name: 'Công ty',
  });
  render(
    <PeriodGrid
      columns={4}
      caption="Lưới thử"
      legend={{ work: 'A', self: 'B' }}
      cells={[
        fake({ key: 'a', label: 'Ô A', state: 'no', groups: [g(84.6)] }),
        fake({ key: 'b', label: 'Ô B', state: 'ok', groups: [g(85.2)] }),
      ]}
    />,
  );
  const grid = within(screen.getByRole('group', { name: 'Lưới thử' }));
  const a = grid.getByRole('button', { name: 'Ô A' });
  expect(a.textContent).toContain('84,6% Chưa đạt');
  expect(a.textContent).not.toMatch(/(^|\D)85%/);
  expect(grid.getByRole('button', { name: 'Ô B' }).textContent).toContain('85% Đạt');
});

test('FR-STAT-02 PeriodGrid: kỳ chưa xong chỉ hiện phần trăm, không có chữ Đạt / Chưa đạt', () => {
  render(
    <PeriodGrid
      columns={4}
      caption="Lưới thử"
      legend={{ work: 'A', self: 'B' }}
      cells={[fake({ key: 'a' })]}
    />,
  );
  const cell = within(screen.getByRole('group', { name: 'Lưới thử' })).getByRole('button', {
    name: 'Ô thử',
  });
  expect(cell.textContent).toContain('80%');
  expect(cell.textContent).not.toMatch(/Đạt/);
});

test('FR-STAT-02 PeriodGrid: nhóm không có điểm không vẽ dải; dải có aria-valuenow và vạch ở ngưỡng', () => {
  render(
    <PeriodGrid
      columns={4}
      caption="Lưới thử"
      legend={{ work: 'A', self: 'B' }}
      cells={[
        fake({
          key: 'a',
          state: 'ok',
          groups: [
            { group: 'work', value: 83.4, threshold: 70, name: 'Công ty' },
            { group: 'self', value: null, threshold: 50, name: 'Cá nhân' },
          ],
        }),
      ]}
    />,
  );
  const cell = within(screen.getByRole('group', { name: 'Lưới thử' })).getByRole('button', {
    name: 'Ô thử',
  });
  expect(within(cell).getAllByRole('meter')).toHaveLength(1);
  expect(cell.querySelectorAll('.pg-band')).toHaveLength(1);
  expect(cell.querySelector('.empty')).toBeNull();
  expect(cell.textContent).toContain('Đạt'); // đã xong (state ok) thì kèm chữ
  expect(cell.textContent).not.toContain('·');
  const meter = within(cell).getByRole('meter');
  expect(meter.getAttribute('aria-valuenow')).toBe('83');
  expect(meter.getAttribute('aria-valuemin')).toBe('0');
  expect(meter.getAttribute('aria-valuemax')).toBe('100');
  expect((meter.querySelector('.cap-tick') as HTMLElement).style.left).toBe('70%');
  expect(meter.style.getPropertyValue('--p')).toBe('83.4');
  expect(meter.classList.contains('tone-good')).toBe(true);
});

const cls = (a: Element) =>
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
    expect(a.textContent).not.toContain('·');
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
  // Chú thích một dòng: bốn ô màu + «trên … dưới …»; chữ đầy đủ sau ⓘ.
  const legend = within(grid.nextElementSibling as HTMLElement);
  expect(legend.getAllByText(/^trên: .+ · dưới: .+$/)).toHaveLength(1);
  expect((grid.nextElementSibling as HTMLElement).querySelectorAll('.lg-sw')).toHaveLength(4);
  expect(legend.queryByText(/xanh lá: đạt ngưỡng/)).toBeNull();
  await userEvent.click(legend.getByRole('button', { name: 'Giải thích: Chú thích lưới' }));
  expect(
    within(screen.getByRole('dialog', { name: 'Chú thích lưới' })).getByText(
      /nửa trên · .*: nửa dưới · xanh lá: đạt ngưỡng/,
    ),
  ).toBeInTheDocument();
  expect(grid.nextElementSibling?.textContent).toContain('Vạch đứng trên thanh là ngưỡng đạt');
  // Thanh nhỏ: tuần 1 nhóm công việc 100%, vạch đúng ngưỡng mẫu 85%.
  const meter = links[0].querySelector('.pg-band.g-work[role="meter"]') as HTMLElement;
  expect(meter.getAttribute('aria-valuenow')).toBe('100');
  expect((meter.querySelector('.cap-tick') as HTMLElement).style.left).toBe('85%');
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

test('FR-STAT-02 PeriodGrid 7 cột: ô hẹp hiện ✓ / ✗ thay chữ, nhãn ô vẫn có chữ', () => {
  const g = (value: number): PeriodGroup => ({
    group: 'work',
    value,
    threshold: 85,
    name: 'Công ty',
  });
  render(
    <PeriodGrid
      columns={7}
      caption="Dải thử"
      legend={{ work: 'A', self: 'B' }}
      cells={[
        fake({ key: 'a', label: 'Ngày A, Chưa đạt', state: 'no', groups: [g(50)] }),
        fake({ key: 'b', label: 'Ngày B, Đạt', state: 'ok', groups: [g(90)] }),
      ]}
    />,
  );
  const strip = within(screen.getByRole('group', { name: 'Dải thử' }));
  const a = strip.getByRole('button', { name: 'Ngày A, Chưa đạt' });
  expect(a.textContent).toContain('50% ✗');
  expect(a.textContent).not.toContain('Chưa đạt');
  expect(strip.getByRole('button', { name: 'Ngày B, Đạt' }).textContent).toContain('90% ✓');
});

test('FR-STAT-02 bandTone: chưa xong trung tính; đạt ngưỡng xanh; từ 50 cam; dưới 50 đỏ', () => {
  const table: [number, number, boolean, string][] = [
    [90, 70, false, 'neutral'],
    [0, 70, false, 'neutral'],
    [70, 70, true, 'good'],
    [69.9, 70, true, 'warn'],
    [84.6, 85, true, 'warn'],
    [50, 70, true, 'warn'],
    [49.9, 70, true, 'bad'],
    [0, 70, true, 'bad'],
    [100, 70, true, 'good'],
    [60, 40, true, 'good'], // ngưỡng dưới 50: đạt thắng cam
    [45, 40, true, 'good'],
    [39, 40, true, 'bad'],
    [50, 50, true, 'good'],
    [120, 85, true, 'good'],
    [-5, 85, true, 'bad'],
  ];
  for (const [v, th, fin, tone] of table) expect(bandTone(v, th, fin)).toBe(tone);
});

test('FR-STAT-02 PeriodGrid: mỗi ô hai nửa Công ty rồi Cá nhân, --p bị cắt về 0–100, ô không còn tô nền ok/no', () => {
  render(
    <PeriodGrid
      columns={4}
      caption="Lưới thử"
      legend={{ work: 'A', self: 'B' }}
      cells={[
        fake({
          key: 'a',
          state: 'ok',
          groups: [
            { group: 'work', value: 120, threshold: 85, name: 'Công ty' },
            { group: 'self', value: -5, threshold: 85, name: 'Cá nhân' },
          ],
        }),
        fake({ key: 'b', label: 'Ô B', state: 'none' }),
      ]}
    />,
  );
  const grid = within(screen.getByRole('group', { name: 'Lưới thử' }));
  const cell = grid.getByRole('button', { name: 'Ô thử' });
  const bands = Array.from(cell.querySelectorAll<HTMLElement>('.pg-band'));
  expect(bands.map((b) => b.classList.contains('g-work'))).toEqual([true, false]);
  expect(bands[0].style.getPropertyValue('--p')).toBe('100');
  expect(bands[1].style.getPropertyValue('--p')).toBe('0');
  expect(bands[0].getAttribute('aria-valuenow')).toBe('100');
  expect(bands[1].getAttribute('aria-valuenow')).toBe('0');
  expect(bands[0].classList.contains('tone-good')).toBe(true);
  expect(bands[1].classList.contains('tone-bad')).toBe(true);
  expect(within(cell).getAllByRole('meter')).toHaveLength(2);
  expect(bands[0].querySelector('.pg-fill')).not.toBeNull();
  expect(bands[0].querySelector('.pg-text')?.textContent).toBe('120% Đạt');
  const b = grid.getByRole('button', { name: 'Ô B' });
  expect(b.querySelectorAll('.tone-neutral')).toHaveLength(2); // chưa xong: nền thường, không nền nhạt của tông
  expect(cell.querySelectorAll('.tone-good, .tone-bad')).toHaveLength(2); // lớp tông cũng là nền nhạt của dải
  expect(b.getAttribute('style')).toBeNull();
});
