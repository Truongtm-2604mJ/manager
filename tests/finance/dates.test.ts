import { describe, expect, it } from 'vitest';
import { dow0, monday5, monthForStart } from '../../src/finance/model/dates';

describe('FIN-DATE ngày kỳ', () => {
  it('FIN-DATE monday5 là Thứ Hai gần ngày 5', () => {
    expect(monday5(2026, 12)).toBe('2026-12-07');
    expect(monday5(2027, 1)).toBe('2027-01-04');
    expect(dow0(monday5(2026, 6))).toBe(0);
  });
  it('FIN-DATE monthForStart lấy tháng gần nhất', () => {
    expect(monthForStart('2027-01-04')).toEqual({ year: 2027, month: 1 });
    expect(monthForStart('2026-12-28')).toEqual({ year: 2027, month: 1 });
    expect(monthForStart('2026-12-07')).toEqual({ year: 2026, month: 12 });
  });
});
