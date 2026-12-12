export type Ymd = string;
export type FirstDay = 1 | 2 | 3 | 4 | 5 | 6 | 7;

const DAY_MS = 86400000;

function parse(d: Ymd): number {
  const [y, m, day] = d.split('-').map(Number);
  return Date.UTC(y, m - 1, day);
}

function format(ms: number): Ymd {
  const dt = new Date(ms);
  const y = String(dt.getUTCFullYear()).padStart(4, '0');
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isYmd(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return format(parse(s)) === s;
}

export function addDays(d: Ymd, n: number): Ymd {
  return format(parse(d) + n * DAY_MS);
}

export function diffDays(a: Ymd, b: Ymd): number {
  return Math.round((parse(b) - parse(a)) / DAY_MS);
}

export function weekday(d: Ymd): 1 | 2 | 3 | 4 | 5 | 6 | 7 {
  const w = new Date(parse(d)).getUTCDay();
  return (w === 0 ? 7 : w) as 1 | 2 | 3 | 4 | 5 | 6 | 7;
}

export function startOfWeek(d: Ymd, firstDay: FirstDay): Ymd {
  return addDays(d, -((weekday(d) - firstDay + 7) % 7));
}

export function todayYmd(now: Date = new Date()): Ymd {
  const y = String(now.getFullYear()).padStart(4, '0');
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function nowIso(now: Date = new Date()): string {
  return now.toISOString();
}
