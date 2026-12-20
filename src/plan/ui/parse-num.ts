/** Số nhập dạng chữ: trống = null; không phải số = undefined (báo lỗi). */
export function parseNum(s: string): number | null | undefined {
  const v = s.trim().replace(',', '.');
  if (v === '') return null;
  return /^-?\d+([.]\d+)?$/.test(v) ? Number(v) : undefined;
}

export const showNum = (n: number | null | undefined): string => (n == null ? '' : String(n));
