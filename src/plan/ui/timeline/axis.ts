import type { Hm } from '../../../core/util/time';

/** HH:MM → phút từ 00:00; "24:00" → 1440. */
export function hm(s: Hm): number {
  return Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
}

/** Khoảng trục giờ: ít nhất 06:00–22:00, nới theo giờ tròn để chứa mọi việc; kẹp 0..1440. */
export function dayRange(items: { start: number; end: number }[]): { lo: number; hi: number } {
  let lo = 360;
  let hi = 1320;
  for (const it of items) {
    lo = Math.min(lo, Math.floor(it.start / 60) * 60);
    hi = Math.max(hi, Math.ceil(it.end / 60) * 60);
  }
  return { lo: Math.max(0, lo), hi: Math.min(1440, hi) };
}

/** Vạch giờ: mỗi 60 phút nếu khoảng ≤ 600 phút, ngược lại mỗi 120 phút. */
export function ticks(lo: number, hi: number): number[] {
  const step = hi - lo <= 600 ? 60 : 120;
  const out: number[] = [];
  for (let m = lo; m <= hi; m += step) out.push(m);
  return out;
}

/** Vị trí phần trăm của một phút trên trục, kẹp 0–100. */
export function pct(min: number, lo: number, hi: number): number {
  if (hi <= lo) return 0;
  return Math.max(0, Math.min(100, ((min - lo) / (hi - lo)) * 100));
}
