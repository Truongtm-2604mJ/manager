import {
  addDays,
  diffDays,
  isYmd,
  nowIso,
  startOfWeek,
  todayYmd,
  weekday,
} from '../../../src/core/util/date';

describe('date', () => {
  test('DAT-05 addDays qua tháng, năm nhuận, năm', () => {
    expect(addDays('2026-03-28', 1)).toBe('2026-03-29');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
  });
  test('DAT-05 diffDays = b - a', () => {
    expect(diffDays('2026-12-01', '2026-12-15')).toBe(14);
    expect(diffDays('2026-12-15', '2026-12-01')).toBe(-14);
  });
  test('DAT-05 weekday 1=Thứ Hai ... 7=Chủ Nhật', () => {
    expect(weekday('2026-12-14')).toBe(1);
    expect(weekday('2026-12-13')).toBe(7);
  });
  test('DAT-05 startOfWeek theo ngày đầu tuần', () => {
    expect(startOfWeek('2026-12-17', 1)).toBe('2026-12-14');
    expect(startOfWeek('2026-12-17', 7)).toBe('2026-12-13');
    expect(startOfWeek('2026-12-14', 1)).toBe('2026-12-14');
  });
  test('DAT-05 isYmd kiểm tra định dạng và ngày có thật', () => {
    expect(isYmd('2026-02-30')).toBe(false);
    expect(isYmd('2026-2-3')).toBe(false);
    expect(isYmd('2026-12-31')).toBe(true);
    expect(isYmd('2028-02-29')).toBe(true);
  });
  test('DAT-05 todayYmd theo giờ địa phương, nowIso là UTC', () => {
    expect(todayYmd(new Date(2026, 11, 12, 23, 59))).toBe('2026-12-12');
    expect(nowIso(new Date(Date.UTC(2026, 11, 12, 1, 2, 3)))).toBe('2026-12-12T01:02:03.000Z');
  });
});
