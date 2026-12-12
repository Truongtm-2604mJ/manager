import { AppError } from '../errors';

export type Hm = string;

export function isHm(s: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

export function toMinutes(h: Hm): number {
  const [hh, mm] = h.split(':').map(Number);
  return hh * 60 + mm;
}

export function fromMinutes(m: number): Hm {
  if (!Number.isInteger(m) || m < 0 || m >= 1440) throw new AppError('time.out_of_range');
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
