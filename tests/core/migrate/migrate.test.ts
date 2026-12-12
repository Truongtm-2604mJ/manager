import { describe, expect, it } from 'vitest';
import { migrate, type Migration } from '../../../src/core/migrate/migrate';
import type { Snapshot } from '../../../src/core/storage/types';

const rec = {
  id: 'a_000000000001',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};
const base = (v: number): Snapshot => ({ schemaVersion: v, stores: { items: [{ ...rec }] } });
const tag = (to: number): Migration => ({
  to,
  up: (s) => ({
    ...s,
    stores: { ...s.stores, log: [...(s.stores.log ?? []), { ...rec, id: `v_${to}` }] },
  }),
});

describe('migrate', () => {
  it('DAT-05 chạy 1→3 qua hai bước theo thứ tự', () => {
    const out = migrate(base(1), [tag(3), tag(2)], 3);
    expect(out.schemaVersion).toBe(3);
    expect(out.stores.log.map((r) => r.id)).toEqual(['v_2', 'v_3']);
  });
  it('DAT-05 đã ở phiên bản đích thì trả nguyên', () => {
    const s = base(3);
    expect(migrate(s, [tag(2), tag(3)], 3)).toEqual(s);
  });
  it('DAT-05 phiên bản mới hơn đích → migrate.too_new', () => {
    expect(() => migrate(base(4), [], 3)).toThrow(
      expect.objectContaining({ code: 'migrate.too_new' }),
    );
  });
  it('DAT-05 thiếu bước nối liền → migrate.gap', () => {
    expect(() => migrate(base(1), [tag(2), tag(4)], 4)).toThrow(
      expect.objectContaining({ code: 'migrate.gap' }),
    );
    expect(() => migrate(base(1), [], 2)).toThrow(expect.objectContaining({ code: 'migrate.gap' }));
  });
  it('DAT-05 hai bước cùng đích → migrate.duplicate', () => {
    expect(() => migrate(base(1), [tag(2), tag(2)], 2)).toThrow(
      expect.objectContaining({ code: 'migrate.duplicate' }),
    );
  });
  it('DAT-05 không sửa đối tượng đầu vào', () => {
    const s = base(1);
    const copy = structuredClone(s);
    migrate(s, [tag(2)], 2);
    expect(s).toEqual(copy);
  });
});
