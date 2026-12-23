// Trang chỉ xem của Sheet Chi tiêu: app ghi đè mỗi lượt đồng bộ, sửa trên trang này không có tác dụng.
import type { Cell } from '../../core/sheet/types';
import type { RecordStore } from '../../core/storage/record-store';
import { monday5 } from '../model/dates';
import { JAR_KEYS } from '../model/schema';
import { ledger } from '../service/ledger';

export const KY_SHEET = 'Kỳ';
const r2 = (x: number): number => Math.round(x * 100) / 100;

/** Một dòng mỗi kỳ, cùng các cột như trang Kỳ của v1 (bỏ phần đầu trang dành cho công thức). */
export function kyRows(store: RecordStore): Cell[][] {
  const head: Cell[] = [
    'Kỳ',
    'Năm',
    'Tháng',
    'Thứ Hai gần ngày 5',
    'Bắt đầu',
    'Kết thúc',
    'Số tuần',
    'Thu',
    'Chi',
    'Tiết kiệm (lọ DH)',
    'Tỉ lệ tiết kiệm',
    'Chi trung bình / ngày',
    ...JAR_KEYS.map((k) => `Sd đầu Lọ ${k}`),
    ...JAR_KEYS.map((k) => `Phân bổ Lọ ${k}`),
    'Thu − chi',
    'Thu lũy kế',
    'Chi lũy kế',
    'Số dư lọ DH',
    'Tiết kiệm lũy kế',
  ];
  let cumT = 0;
  let cumC = 0;
  let cumDH = 0;
  const rows = ledger({ store, now: () => new Date() }).map((r): Cell[] => {
    const p = r.p;
    cumT += r.thu;
    cumC += r.chi;
    cumDH += r.alloc[4];
    return [
      p.id,
      p.year,
      p.month,
      monday5(p.year, p.month),
      p.start,
      p.end,
      p.weeks,
      r.thu,
      r.chi,
      r.alloc[4],
      r.thu > 0 ? r2((r.alloc[4] / r.thu) * 100) / 100 : '',
      r.chi > 0 ? r2(r.chi / r.days) : 0,
      ...JAR_KEYS.map((k) => r.open[k]),
      ...JAR_KEYS.map((k) => r.alloc[k]),
      r2(r.thu - r.chi),
      r2(cumT),
      r2(cumC),
      r.close[4],
      r2(cumDH),
    ];
  });
  return [head, ...rows];
}

export const financeViews = (store: RecordStore): Record<string, Cell[][]> => ({
  [KY_SHEET]: kyRows(store),
});
