import { newId } from '../../../src/core/util/id';

describe('id', () => {
  test('DAT-02 newId có dạng prefix_12hex', () => {
    expect(newId('cy')).toMatch(/^cy_[0-9a-f]{12}$/);
  });
  test('DAT-02 newId dùng bộ ngẫu nhiên được truyền vào', () => {
    expect(newId('cy', () => new Uint8Array(6).fill(255))).toBe('cy_ffffffffffff');
  });
  test('DAT-02 prefix sai bị từ chối', () => {
    for (const p of ['Cy', '', 'abcde', 'a1', 'a_b']) {
      expect(() => newId(p)).toThrow(expect.objectContaining({ code: 'id.bad_prefix' }));
    }
  });
  test('DAT-02 10.000 mã không trùng', () => {
    const s = new Set(Array.from({ length: 10000 }, () => newId('cy')));
    expect(s.size).toBe(10000);
  });
});
