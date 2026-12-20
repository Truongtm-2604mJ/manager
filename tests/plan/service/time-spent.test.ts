import { addYears, cycleTime, timeSpent } from '../../../src/plan/service/time-spent';

test('FR-STAT-06 phần thời gian đã qua: kẹp 0–100, khoảng ngược thì null', () => {
  expect(timeSpent('2026-12-20', '2027-12-20', '2026-12-20')).toBe(0);
  expect(Math.round(timeSpent('2026-12-20', '2027-12-20', '2027-01-26')!)).toBe(10);
  expect(timeSpent('2026-12-20', '2027-12-20', '2026-01-01')).toBe(0);
  expect(timeSpent('2026-12-20', '2027-12-20', '2030-01-01')).toBe(100);
  expect(timeSpent('2026-12-20', '2026-12-20', '2026-12-20')).toBeNull();
});

test('FR-STAT-06 chu kỳ tính trên 84 ngày: tuần 13 đã là 100%', () => {
  const c = { start: '2026-01-05' };
  expect(cycleTime(c, '2026-01-05')).toBe(0);
  expect(cycleTime(c, '2026-02-16')).toBe(50);
  expect(cycleTime(c, '2026-03-30')).toBe(100);
  expect(cycleTime(c, '2026-04-05')).toBe(100);
});

test('cộng năm: 29/2 sang năm không nhuận là 28/2', () => {
  expect(addYears('2028-02-29', 1)).toBe('2029-02-28');
  expect(addYears('2028-02-29', 4)).toBe('2032-02-29');
  expect(addYears('2026-12-20', 3)).toBe('2029-12-20');
});
