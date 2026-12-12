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
  test('addDays qua tháng, năm nhuận, năm', () => {
    expect(addDays('2026-03-28', 1)).toBe('2026-03-29');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
  });
  test('diffDays = b - a', () => {
    expect(diffDays('2026-12-01', '2026-12-15')).toBe(14);
    expect(diffDays('2026-12-15', '2026-12-01')).toBe(-14);
  });
  test('weekday 1=Thứ Hai ... 7=Chủ Nhật', () => {
    expect(weekday('2026-12-14')).toBe(1);
    expect(weekday('2026-12-13')).toBe(7);
  });
  test('startOfWeek theo ngày đầu tuần', () => {
    expect(startOfWeek('2026-12-17', 1)).toBe('2026-12-14');
    expect(startOfWeek('2026-12-17', 7)).toBe('2026-12-13');
    expect(startOfWeek('2026-12-14', 1)).toBe('2026-12-14');
  });
  test('isYmd kiểm tra định dạng và ngày có thật', () => {
    expect(isYmd('2026-02-30')).toBe(false);
    expect(isYmd('2026-2-3')).toBe(false);
    expect(isYmd('2026-12-31')).toBe(true);
    expect(isYmd('2028-02-29')).toBe(true);
  });
  test('todayYmd theo giờ địa phương, nowIso là UTC', () => {
    expect(todayYmd(new Date(2026, 11, 12, 23, 59))).toBe('2026-12-12');
    expect(nowIso(new Date(Date.UTC(2026, 11, 12, 1, 2, 3)))).toBe('2026-12-12T01:02:03.000Z');
  });

  test('không phụ thuộc múi giờ máy (gồm ranh giới DST)', () => {
    const old = process.env.TZ;
    const offsets = new Set<number>();
    try {
      for (const tz of ['America/Sao_Paulo', 'Pacific/Kiritimati', 'Asia/Ho_Chi_Minh', 'UTC']) {
        process.env.TZ = tz;
        offsets.add(new Date(2026, 0, 1).getTimezoneOffset());
        // 2018-11-04: Sao Paulo chuyển giờ mùa hè lúc nửa đêm; 2026-03-08: Mỹ chuyển giờ
        expect(addDays('2018-11-03', 1)).toBe('2018-11-04');
        expect(addDays('2018-11-04', 1)).toBe('2018-11-05');
        expect(addDays('2026-03-07', 1)).toBe('2026-03-08');
        expect(addDays('2026-03-08', 1)).toBe('2026-03-09');
        expect(diffDays('2018-11-01', '2018-11-10')).toBe(9);
        expect(diffDays('2026-03-01', '2026-04-01')).toBe(31);
        expect(weekday('2026-12-14')).toBe(1);
        expect(weekday('2018-11-04')).toBe(7);
        expect(startOfWeek('2018-11-07', 1)).toBe('2018-11-05');
        expect(startOfWeek('2026-03-10', 7)).toBe('2026-03-08');
      }
    } finally {
      if (old === undefined) delete process.env.TZ;
      else process.env.TZ = old;
    }
    expect(offsets.size).toBeGreaterThan(1); // TZ thật sự có hiệu lực
  });
});
