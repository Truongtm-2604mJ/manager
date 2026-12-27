// Dữ liệu mẫu Chi tiêu: 4 kỳ gần nhất tính tới hôm nay, đủ để xem mọi tab. Mọi bản ghi mang `demo: true`
// (kỳ và tài khoản có mã cố định nên không dùng tiền tố mã được). Còn mẫu thì không kết nối, không đồng bộ.
import { AppError } from '../../core/errors';
import type { BaseRecord } from '../../core/storage/types';
import { addDays, todayYmd, weekday } from '../../core/util/date';
import { monday5, monthKey, prevMonth } from '../model/dates';
import { INCOME, TRANSFER, defAcct, r3, type Acct, type JarKey } from '../model/schema';
import {
  emptyJars,
  type Account,
  type Entry,
  type Fund,
  type FundRow,
  type Jars,
  type Period,
} from '../model/types';
import { FINANCE_STORES } from '../store';
import type { FinCtx } from './context';
import { autoWeeks } from './periods';

type Demo = { demo?: boolean };
const isDemo = (r: BaseRecord): boolean => (r as BaseRecord & Demo).demo === true;

export function hasFinanceSample(ctx: FinCtx): boolean {
  return FINANCE_STORES.some((s) => ctx.store.all(s, { includeTrashed: true }).some(isDemo));
}

/** Có dữ liệu thật (bỏ qua kỳ app tự tạo, kỳ đó tạo lại được). */
function hasRealData(ctx: FinCtx): boolean {
  return FINANCE_STORES.some((s) =>
    ctx.store
      .all<BaseRecord & { auto?: boolean }>(s, { includeTrashed: true })
      .some((r) => !isDemo(r) && !(s === 'periods' && r.auto)),
  );
}

/** Số giả ngẫu nhiên cố định theo hạt giống: mỗi lần nạp ra cùng một bộ số. */
function rng(seed: number): () => number {
  let x = seed >>> 0;
  return () => {
    x = (x * 1664525 + 1013904223) >>> 0;
    return x / 2 ** 32;
  };
}

const jars = (a: (number | null)[]): Jars => {
  const j = emptyJars();
  a.forEach((v, i) => (j[String(i + 1) as keyof Jars] = v));
  return j;
};

export async function loadFinanceSample(ctx: FinCtx): Promise<string> {
  if (hasFinanceSample(ctx)) throw new AppError('finance.sample_present');
  if (hasRealData(ctx)) throw new AppError('finance.sample_has_data');
  const today = todayYmd(ctx.now());
  const r = rng(20261223);
  const pick = (lo: number, hi: number): number => Math.round(lo + r() * (hi - lo));
  let [y, m] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
  if (today < monday5(y, m)) [y, m] = prevMonth(y, m);
  const months: [number, number][] = [[y, m]];
  for (let i = 0; i < 3; i++) months.unshift(prevMonth(...months[0]));

  const periods: Period[] = [];
  const entries: Entry[] = [];
  let n = 0;
  const add = (date: string, cat: string, amount: number, note = '', acct = defAcct(cat)): void => {
    if (date > today) return;
    n++;
    const at = `${date}T${String(1 + (n % 12)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}:00.000Z`;
    entries.push({
      id: `demo-e${n}`,
      date,
      cat,
      amount: r3(amount),
      note,
      acct,
      src: 'app',
      at,
    } as Entry);
  };

  months.forEach(([py, pm], i) => {
    const id = monthKey(py, pm);
    const start = monday5(py, pm);
    const weeks = autoWeeks(start);
    periods.push({
      id,
      start,
      weeks,
      open: i === 0 ? jars([500, 300, 1000, 20000, 800]) : emptyJars(),
      alloc: jars([7000, 2000, 1500, 4000, null]),
      note: i === 0 ? 'Kỳ mẫu đầu tiên' : '',
      auto: false,
    } as Period);
    // Lương theo tháng dương lịch, nhận mùng 5.
    add(`${id}-05`, INCOME, 18000, 'Lương 1');
    if (i === 1) add(`${id}-20`, INCOME, 3000, 'Thưởng');
    const days = weeks * 7;
    for (let d = 0; d < days; d++) {
      const date = addDays(start, d);
      const wd = weekday(date);
      if (r() < 0.85) add(date, 'Ăn sáng', pick(20, 40));
      if (wd <= 5) add(date, 'Ăn trưa', pick(35, 65));
      if (r() < 0.35) add(date, 'Ăn tối', pick(50, 150));
      if (r() < 0.4) add(date, 'Nước', pick(15, 30));
      if (wd === 3 || wd === 6) add(date, 'Cầu lông', 60, 'Sân');
    }
    add(addDays(start, 2), 'Nhà', 250, 'Mạng');
    add(addDays(start, 9), 'Nhà', pick(450, 750), 'Điện');
    add(addDays(start, 12), 'Nhà', 200, 'xăng');
    add(addDays(start, 5), 'TD', pick(300, 800), 'Bố mẹ');
    add(addDays(start, 15), 'GD', pick(150, 400), 'Sách');
    add(addDays(start, 18), 'Mua sắm', pick(100, 500), 'Quần áo');
    add(addDays(start, 8), 'Giải trí', pick(100, 300), 'Xem phim');
    add(addDays(start, 4), 'Linh tinh', pick(20, 60), 'Gửi xe');
    if (i === 1) add(addDays(start, 13), 'Hiếu hỉ', 500, 'Cưới bạn');
    if (i === 2) add(addDays(start, 19), 'Mua sắm', 120, 'hoàn tiền áo');
    if (i === 1) add(addDays(start, 27), 'Chênh lệch', 150, 'Đối chiếu số dư');
  });
  // Số tiền chi lưu âm (dương là thu và khoản hoàn).
  for (const e of entries) if (e.cat !== INCOME && e.note !== 'hoàn tiền áo') e.amount = -e.amount;

  const tStart = periods[periods.length - 1].start;
  const tDate = addDays(tStart, 3) <= today ? addDays(tStart, 3) : tStart;
  const tAt = `${tDate}T09:30:00.000Z`;
  entries.push(
    {
      id: 'demo-ck1#a',
      date: tDate,
      cat: TRANSFER,
      amount: -2000,
      note: 'VTM → VCB',
      acct: 'VTM',
      src: 'app',
      at: tAt,
    } as Entry,
    {
      id: 'demo-ck1#b',
      date: tDate,
      cat: TRANSFER,
      amount: 2000,
      note: 'VTM → VCB',
      acct: 'VCB',
      src: 'app',
      at: tAt,
    } as Entry,
  );

  const since = `${periods[0].start}T00:00:00.000Z`;
  const funds: Fund[] = [
    { id: 'demo-f1', name: 'Bố mẹ giữ', note: 'Tiết kiệm dài hạn' } as Fund,
    { id: 'demo-f2', name: 'Cho vay', note: '' } as Fund,
    { id: 'demo-f3', name: 'Du lịch', note: 'Để dành đi chơi cuối năm' } as Fund,
  ];
  // [quỹ, ngày, ghi chú, số tiền, tài khoản, lọ]
  const plan: [string, string, string, number, Acct | null, JarKey | null][] = [
    ['demo-f1', periods[0].start, 'Số dư ban đầu', 60000, null, null],
    ...periods.map((p): [string, string, string, number, Acct | null, JarKey | null] => [
      'demo-f1',
      addDays(p.start, 1),
      'Gửi về',
      4000,
      'VTM',
      4,
    ]),
    ['demo-f1', addDays(periods[2].start, 9), 'Rút ra sửa xe', -1500, 'VTM', 5],
    ['demo-f2', addDays(periods[1].start, 6), 'Bạn A vay', 1000, 'VTM', null],
    ['demo-f2', addDays(periods[2].start, 4), 'Bạn A trả', -600, 'VTM', null],
    ['demo-f3', periods[0].start, 'Số dư ban đầu', 1500, null, null],
    ['demo-f3', addDays(periods[1].start, 3), 'Góp tháng', 1000, 'VTM', 5],
  ];
  const rows = plan
    .filter(([, d]) => d <= today)
    .map(([fundId, date, note, amount, acct, jar], i) => ({
      id: `demo-fr${i + 1}`,
      fundId,
      date,
      note,
      amount,
      acct,
      jar,
      at: `${date}T08:00:00.000Z`,
    }));

  await ctx.store.batch((tx) => {
    // Kỳ app tự tạo trùng tháng với kỳ mẫu thì kỳ mẫu thay chỗ.
    for (const p of periods) tx.put<Period & Demo>('periods', { ...p, demo: true });
    tx.put<Account & Demo>('accounts', { id: 'VTM', base: 5000, since, demo: true });
    tx.put<Account & Demo>('accounts', { id: 'VCB', base: 12000, since, demo: true });
    for (const e of entries) tx.put<Entry & Demo>('entries', { ...e, demo: true });
    for (const f of funds) tx.put<Fund & Demo>('funds', { ...f, demo: true });
    for (const fr of rows) tx.put<FundRow & Demo>('fundRows', { ...fr, demo: true });
  });
  return `${entries.length}`;
}

export async function clearFinanceSample(ctx: FinCtx): Promise<number> {
  const victims: [string, string][] = [];
  for (const s of FINANCE_STORES)
    for (const rec of ctx.store.all<BaseRecord>(s, { includeTrashed: true }))
      if (isDemo(rec)) victims.push([s, rec.id]);
  if (victims.length === 0) return 0;
  await ctx.store.batch((tx) => {
    for (const [s, id] of victims) tx.remove(s, id);
  });
  return victims.length;
}
