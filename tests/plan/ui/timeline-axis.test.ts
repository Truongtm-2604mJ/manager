import { dayRange, hm, pct, ticks } from '../../../src/plan/ui/timeline/axis';

test('FR-DAY-05 hm đổi giờ ra phút, 24:00 là 1440', () => {
  expect(hm('00:00')).toBe(0);
  expect(hm('09:30')).toBe(570);
  expect(hm('24:00')).toBe(1440);
});

test('FR-DAY-05 dayRange mặc định 06:00–22:00 và nới theo giờ tròn', () => {
  expect(dayRange([])).toEqual({ lo: 360, hi: 1320 });
  expect(dayRange([{ start: 330, end: 420 }]).lo).toBe(300);
  expect(dayRange([{ start: 1320, end: 1440 }]).hi).toBe(1440);
  expect(dayRange([{ start: 0, end: 30 }])).toEqual({ lo: 0, hi: 1320 });
});

test('FR-DAY-05 ticks mỗi 120 phút khi dài, 60 phút khi ≤ 600', () => {
  expect(ticks(360, 1320)).toEqual([360, 480, 600, 720, 840, 960, 1080, 1200, 1320]);
  expect(ticks(480, 1080)).toEqual([480, 540, 600, 660, 720, 780, 840, 900, 960, 1020, 1080]);
});

test('FR-DAY-05 pct kẹp trong 0–100', () => {
  expect(pct(360, 360, 1320)).toBe(0);
  expect(pct(840, 360, 1320)).toBe(50);
  expect(pct(0, 360, 1320)).toBe(0);
  expect(pct(1440, 360, 1320)).toBe(100);
});
