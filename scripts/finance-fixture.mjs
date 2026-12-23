// Sinh bộ mẫu so khớp Chi tiêu: dữ liệu GIẢ (hạt giống cố định) chạy qua cách tính của app cũ (../ct02, chỉ đọc),
// ghi thao tác và kết quả ra stdout. Chạy tay: node scripts/finance-fixture.mjs > tests/finance/fixtures/v1-ledger.json
// Không chạy trong CI (CI không có ../ct02). Không chứa dữ liệu thật.
import { createStore } from '../../ct02/finance/store.js';
import { memoryAdapter } from '../../ct02/finance/db.js';
import { createEngine, ledger, accountValues } from '../../ct02/finance/engine.js';

function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20261223);
const pick = (xs) => xs[Math.floor(rnd() * xs.length)];
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const CATS = ['Ăn sáng', 'Ăn trưa', 'Ăn tối', 'Nước', 'Cầu lông', 'Nhà', 'TD', 'GD', 'Linh tinh'];
const addDays = (s, k) =>
  new Date(Date.parse(s + 'T00:00:00Z') + k * 864e5).toISOString().slice(0, 10);

let cur = '';
const store = createStore(memoryAdapter(), { now: () => cur });
await store.load();
const eng = createEngine(store, { today: () => cur.slice(0, 10) });

const ops = [];
const ids = [];
let n = 0;
async function run(op, args, day, minute) {
  cur = `${day}T${String(1 + Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}:00.000Z`;
  const r = await eng.call(op, args);
  if (!r.ok) throw new Error(`${op} ${JSON.stringify(args)}: ${r.error}`);
  ops.push({ at: cur, op, args });
}

for (let day = '2026-06-01'; day <= '2027-01-31'; day = addDays(day, 1)) {
  let minute = 0;
  const next = () => (minute += int(1, 9));
  const d = +day.slice(8, 10);
  const month = day.slice(0, 7);
  if (d === 5) {
    await run(
      'add',
      { id: `k${++n}`, date: day, cat: 'Lương', amount: int(150, 200) * 100 },
      day,
      next(),
    );
    if (rnd() < 0.3)
      await run(
        'add',
        { id: `k${++n}`, date: day, cat: 'Lương', amount: int(5, 30) * 100 },
        day,
        next(),
      );
  }
  if (d === 7 && month !== '2026-08') {
    const a = { month, c: int(50, 70) * 100, e: int(10, 30) * 100, g: int(5, 20) * 100 };
    if (rnd() < 0.7) a.i = int(10, 40) * 100;
    await run('allocate', a, day, next());
  }
  if (day === '2026-09-28') {
    await run(
      'create',
      { start: '2026-10-05', weeks: 5, year: 2026, month: 10, carry: { e: false } },
      day,
      next(),
    );
  }
  if (day === '2026-07-15') await run('accountSet', { vtm: 12000, vcb: 3000 }, day, next());
  if (day === '2026-11-20') await run('accountSet', { vtm: 8000.5 }, day, next());
  for (let i = int(0, 3); i > 0; i--) {
    const cat = pick(CATS);
    const back = rnd() < 0.15 ? int(1, 4) : 0;
    const amount = rnd() < 0.2 ? int(10, 999) / 10 : int(5, 400);
    const args = {
      id: `k${++n}`,
      date: addDays(day, -back),
      cat,
      amount,
      note: rnd() < 0.3 ? `ghi ${n}` : '',
    };
    if (rnd() < 0.1) args.acct = pick(['VTM', 'VCB']);
    await run('add', args, day, next());
    ids.push(args.id);
  }
  if (rnd() < 0.1) {
    const from = pick(['VTM', 'VCB']);
    const id = `ck${++n}`;
    await run(
      'transfer',
      { id, date: day, from, to: from === 'VTM' ? 'VCB' : 'VTM', amount: int(5, 50) * 100 },
      day,
      next(),
    );
    ids.push(id + (rnd() < 0.5 ? '#a' : '#b'));
  }
  if (rnd() < 0.06 && ids.length) {
    const id = ids.splice(Math.floor(rnd() * ids.length), 1)[0];
    await run('void', { id }, day, next());
  }
}

const L = ledger(store).map((r) => ({
  id: r.p.id,
  start: r.p.start,
  end: r.p.end,
  weeks: r.p.weeks,
  auto: !!r.p.auto,
  thu: r.thu,
  chi: r.chi,
  spentCat: r.spentCat,
  open: r.open,
  alloc: r.alloc,
  close: r.close,
}));
const A = accountValues(store).map((a) => ({
  id: a.name,
  set: a.set,
  base: a.base,
  move: a.move,
  value: a.value,
}));
process.stdout.write(
  JSON.stringify({ seed: 20261223, ops, expect: { ledger: L, accounts: A } }, null, 1) + '\n',
);
