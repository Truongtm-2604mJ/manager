// Đọc và hiện số tiền (nghìn đồng). Dấu `,` hoặc `.` đều là dấu thập phân; khoảng trắng bỏ qua.

const NUM = /^\d+([.,]\d+)?$/;

/** Số tiền dương; `null` nếu rỗng, sai dạng, ≤ 0 hoặc có hơn một dấu phân cách. */
export function parseAmount(s: string): number | null {
  const v = parseSigned(s);
  return v != null && v > 0 ? v : null;
}

/** Số có dấu (số dư tài khoản có thể âm hoặc 0); `null` nếu sai dạng. */
export function parseSigned(s: string): number | null {
  const raw = s.replace(/\s+/g, '');
  const neg = /^[-−]/.test(raw);
  const body = neg ? raw.slice(1) : raw;
  if (!NUM.test(body)) return null;
  const v = Number(body.replace(',', '.'));
  return Number.isFinite(v) ? (neg ? -v : v) : null;
}

const group = (n: number, digits: number): string =>
  n.toLocaleString('vi-VN', { maximumFractionDigits: digits, minimumFractionDigits: 0 });

/** Nghìn đồng: `2950` → `2.950`, `-45.5` → `−45,5` (dấu trừ U+2212). */
export function fmtK(n: number): string {
  const s = group(Math.abs(n), 3);
  return n < 0 ? `−${s}` : s;
}

/** Ra đồng: `45` → `45.000 đ`. */
export function fmtVnd(n: number): string {
  const s = group(Math.round(Math.abs(n) * 1000), 0);
  return `${n < 0 ? '−' : ''}${s} đ`;
}
