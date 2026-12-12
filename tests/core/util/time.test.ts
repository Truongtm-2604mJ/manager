import { fromMinutes, isHm, toMinutes } from '../../../src/core/util/time';

describe('time', () => {
  test('DAT-05 isHm', () => {
    expect(isHm('24:00')).toBe(false);
    expect(isHm('00:00')).toBe(true);
    expect(isHm('23:59')).toBe(true);
    expect(isHm('8:30')).toBe(false);
  });
  test('DAT-05 toMinutes và fromMinutes', () => {
    expect(toMinutes('08:30')).toBe(510);
    expect(fromMinutes(1439)).toBe('23:59');
    expect(fromMinutes(0)).toBe('00:00');
  });
  test('DAT-05 fromMinutes ngoài khoảng ném lỗi', () => {
    expect(() => fromMinutes(1440)).toThrow(expect.objectContaining({ code: 'time.out_of_range' }));
    expect(() => fromMinutes(-1)).toThrow(expect.objectContaining({ code: 'time.out_of_range' }));
  });
});
