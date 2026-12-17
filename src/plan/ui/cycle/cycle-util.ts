import { signal } from '@preact/signals';
import type { Ymd } from '../../../core/util/date';
import type { Cycle } from '../../model/types';
import type { CycleStatus } from '../../service/cycle';

/** Chu kỳ đã kết thúc chỉ xem (FR-CYC-06): màn Mục tiêu và Nhiệm vụ dùng cùng hàm này để ẩn nút sửa. */
export const isReadOnly = (c: Pick<Cycle, 'closedAt'>): boolean => c.closedAt != null;

export const STATUS_ORDER: CycleStatus[] = ['running', 'review', 'upcoming', 'closed'];

export const fmtDate = (d: Ymd, opts: Intl.DateTimeFormatOptions): string =>
  new Date(d + 'T12:00:00').toLocaleDateString(document.documentElement.lang, opts);

export const SHORT: Intl.DateTimeFormatOptions = {
  day: 'numeric',
  month: 'numeric',
  year: 'numeric',
};

/** Câu cho số con cháu, ví dụ "2 mục tiêu, 5 việc ngày". */
export function countsText(
  counts: Record<string, number>,
  tr: (k: string, p: { n: number }) => string | undefined,
): string {
  return Object.entries(counts)
    .filter(([, n]) => n > 0)
    .map(([table, n]) => tr(`plan.cycle.count.${table}`, { n }) ?? `${n} ${table}`)
    .join(', ');
}

/** Yêu cầu mở biểu mẫu tạo chu kỳ với ngày bắt đầu gợi ý (sau tổng kết chu kỳ); CyclesScreen đọc rồi tự xóa khi gỡ. */
export const newCycleRequest = signal<Ymd | null>(null);
