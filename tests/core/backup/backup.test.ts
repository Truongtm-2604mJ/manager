import { describe, expect, it } from 'vitest';
import {
  backupFileName,
  backupText,
  exportBackup,
  parseBackup,
} from '../../../src/core/backup/backup';
import type { Migration } from '../../../src/core/migrate/migrate';
import { createRecordStore } from '../../../src/core/storage/record-store';
import { memoryAdapter } from '../../../src/core/storage/memory';
import type { BaseRecord } from '../../../src/core/storage/types';

interface Item extends BaseRecord {
  name: string;
}

const STORES = ['items', 'other'];
const FIXED = new Date('2026-12-12T01:02:03.000Z');
const opts = {
  format: 'manager-plan',
  schemaVersion: 1,
  migrations: [] as Migration[],
  stores: STORES,
};

async function seeded() {
  const store = await createRecordStore(memoryAdapter(STORES), { now: () => FIXED });
  await store.put<Item>('items', { id: 'it_000000000001', name: 'a' });
  await store.put<Item>('items', { id: 'it_000000000002', name: 'b' });
  await store.trash('items', 'it_000000000002');
  return store;
}
const text = async () =>
  exportBackup(await seeded(), { format: 'manager-plan', app: 'manager', now: () => FIXED });
const withEdit = async (f: (o: Record<string, unknown>) => void) => {
  const o = JSON.parse(await text());
  f(o);
  return JSON.stringify(o);
};
const code = (c: string) => expect.objectContaining({ code: c });

describe('backup', () => {
  it('FR-DATA-07 xuất rồi nhập lại được đúng dữ liệu (kể cả thùng rác)', async () => {
    const store = await seeded();
    const t = exportBackup(store, { format: 'manager-plan', app: 'manager', now: () => FIXED });
    const snap = parseBackup(t, opts);
    expect(snap).toEqual({ schemaVersion: 1, stores: { ...store.snapshot().stores } });
    expect(snap.stores.items.find((r) => r.deletedAt)).toBeTruthy();
  });
  it('backupText ghi đúng một Snapshot bất kỳ, exportBackup dùng lại cùng hàm', async () => {
    const store = await seeded();
    const o = { format: 'manager-plan', app: 'manager', now: () => FIXED };
    expect(backupText(store.snapshot(), o)).toBe(exportBackup(store, o));
    const old = { schemaVersion: 0, stores: { items: [] } };
    expect(JSON.parse(backupText(old, o))).toMatchObject({ schemaVersion: 0, data: { items: [] } });
  });
  it('DAT-03 file là JSON đọc được, có format/schemaVersion/exportedAt', async () => {
    const t = await text();
    expect(t).toContain('\n  "format"');
    const o = JSON.parse(t);
    expect(o).toMatchObject({
      format: 'manager-plan',
      schemaVersion: 1,
      exportedAt: '2026-12-12T01:02:03.000Z',
      app: 'manager',
    });
  });
  it('DAT-05 file phiên bản cũ được chuyển lên phiên bản hiện tại', async () => {
    const t = await withEdit((o) => (o.schemaVersion = 0));
    const up: Migration = {
      to: 1,
      up: (s) => ({
        ...s,
        stores: { ...s.stores, other: [{ id: 'x_000000000001', createdAt: 'c', updatedAt: 'u' }] },
      }),
    };
    const snap = parseBackup(t, { ...opts, migrations: [up] });
    expect(snap.schemaVersion).toBe(1);
    expect(snap.stores.other).toHaveLength(1);
  });
  it('DAT-05 file mới hơn bị từ chối backup.too_new', async () => {
    const t = await withEdit((o) => (o.schemaVersion = 2));
    expect(() => parseBackup(t, opts)).toThrow(code('backup.too_new'));
  });
  it('DAT-05 JSON hỏng → backup.invalid_json', () => {
    expect(() => parseBackup('{oops', opts)).toThrow(code('backup.invalid_json'));
  });
  it('DAT-05 format khác → backup.wrong_format', async () => {
    const t = await withEdit((o) => (o.format = 'manager-finance'));
    expect(() => parseBackup(t, opts)).toThrow(code('backup.wrong_format'));
  });
  it('DAT-05 thiếu trường hoặc sai kiểu → backup.invalid_shape', async () => {
    expect(() => parseBackup('[]', opts)).toThrow(code('backup.invalid_shape'));
    expect(() => parseBackup('null', opts)).toThrow(code('backup.invalid_shape'));
    for (const edit of [
      (o: Record<string, unknown>) => delete o.data,
      (o: Record<string, unknown>) => (o.schemaVersion = '1'),
      (o: Record<string, unknown>) => (o.schemaVersion = 1.5),
      (o: Record<string, unknown>) => (o.exportedAt = 5),
      (o: Record<string, unknown>) => (o.data = { items: 'x' }),
    ]) {
      const t = await withEdit(edit);
      expect(() => parseBackup(t, opts)).toThrow(code('backup.invalid_shape'));
    }
  });
  it('DAT-05 bản ghi thiếu id/createdAt/updatedAt → backup.invalid_record', async () => {
    for (const k of ['id', 'createdAt', 'updatedAt']) {
      const t = await withEdit((o) => {
        delete (o.data as Record<string, Record<string, unknown>[]>).items[0][k];
      });
      expect(() => parseBackup(t, opts)).toThrow(code('backup.invalid_record'));
    }
    const t = await withEdit((o) => ((o.data as Record<string, unknown[]>).items[0] = 5));
    expect(() => parseBackup(t, opts)).toThrow(code('backup.invalid_shape'));
  });
  it('DAT-05 store lạ bị bỏ qua, store thiếu thành []', async () => {
    const t = await withEdit((o) => {
      const d = o.data as Record<string, unknown>;
      delete d.other;
      d.alien = [{ id: 'z' }];
    });
    const snap = parseBackup(t, opts);
    expect(snap.stores.other).toEqual([]);
    expect(snap.stores).not.toHaveProperty('alien');
  });
  it('DAT-05 file cũ không có đường chuyển → backup.migrate_failed', async () => {
    const t = await withEdit((o) => (o.schemaVersion = 0));
    expect(() => parseBackup(t, opts)).toThrow(code('backup.migrate_failed'));
  });
  it('DAT-05 bản ghi được kiểm tra sau khi chuyển phiên bản', () => {
    const old = JSON.stringify({
      format: 'manager-plan',
      schemaVersion: 1,
      exportedAt: 'x',
      app: 'manager',
      data: { oldTasks: [{ id: 't_000000000001', createdAt: 'c' }] },
    });
    const up: Migration = {
      to: 2,
      up: (s) => ({
        ...s,
        stores: {
          items: s.stores.oldTasks.map((r) => ({ ...r, updatedAt: r.createdAt })),
        },
      }),
    };
    const o2 = { ...opts, schemaVersion: 2, migrations: [up] };
    expect(parseBackup(old, o2).stores.items[0].updatedAt).toBe('c');
    const bad: Migration = {
      to: 2,
      up: (s) => ({ ...s, stores: { items: [{ createdAt: 'c', updatedAt: 'u' } as never] } }),
    };
    expect(() => parseBackup(old, { ...o2, migrations: [bad] })).toThrow(
      code('backup.invalid_record'),
    );
  });
  it('DAT-05 data dùng thuộc tính riêng, không đọc từ prototype', () => {
    const t = JSON.stringify({
      format: 'manager-plan',
      schemaVersion: 1,
      exportedAt: 'x',
      app: 'm',
      data: {},
    });
    const snap = parseBackup(t, { ...opts, stores: ['toString', 'items'] });
    expect(snap.stores.toString).toEqual([]);
  });
  it('DAT-03 backupFileName ghép tiền tố và ngày', () => {
    expect(backupFileName('manager-plan', new Date(2026, 11, 12))).toBe(
      'manager-plan-2026-12-12.json',
    );
  });
});
