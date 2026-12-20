// Nâng cấp Cuộc sống 7 lĩnh vực trên Sheet thật (script dựng bằng `.gs` trong Google giả lập): Sheet kiểu cũ → script mới,
// hai máy nâng cấp riêng, máy cài mới nối Sheet đã dọn lĩnh vực, và app cũ nối script mới.
import { gasFor, planGas } from '../../../scripts/build-gas';
import { migrate } from '../../../src/core/migrate/migrate';
import { memoryKv, type KeyValue } from '../../../src/core/storage/kv';
import { forgetBaseTables, SYNC_KEYS } from '../../../src/core/sync/engine';
import type { Snapshot } from '../../../src/core/storage/types';
import { toV2 } from '../../../src/plan/migrate/v2';
import { DEFAULT_AREAS } from '../../../src/plan/model/life-defaults';
import { PLAN_BACKUP, PLAN_DB_STORES } from '../../../src/plan/store';
import { PLAN_TABLES } from '../../../src/plan/sheet/tables';
import { makeWorld, snapshotOf, type Rec } from '../../helpers/gas-world';
import { legacySeed } from './legacy-seed';
import { LEGACY_STORES, LEGACY_TABLES } from './legacy-tables';
import { T0 } from './fixtures';

/** Script nạp lần hai vào cùng môi trường: hằng đầu dòng thành `var` để khai báo lại được (như dán đè script). */
const asVar = (code: string): string => code.replace(/^(const|let) /gm, 'var ');
const OLD_CODE = asVar(gasFor('plan', LEGACY_TABLES));
const NEW_CODE = asVar(planGas());
const OLD_BACKUP = {
  format: 'manager-plan',
  app: 'plan',
  schemaVersion: 1,
  migrations: [],
  stores: LEGACY_STORES,
};
const OLD_PAGES = ['Tầm nhìn', 'Lĩnh vực', 'Mục tiêu dài hạn'];
const NEW = { tables: PLAN_TABLES, stores: PLAN_DB_STORES, backup: PLAN_BACKUP };

/** Dữ liệu máy kiểu cũ sau khi chuyển bằng đúng bước của app. */
function upgraded(): Record<string, Rec[]> {
  const snap: Snapshot = snapshotOf(LEGACY_STORES, legacySeed(), 1);
  return migrate(snap, [toV2], 2).stores as unknown as Record<string, Rec[]>;
}

/**
 * Máy nâng cấp từ máy cũ: cùng kv (mốc đồng bộ của lần đồng bộ trước) nhưng đã bỏ mốc của ba bảng đổi cấu trúc,
 * đúng như `bootPlan` làm. Mỗi máy nhận một bản sao kv riêng.
 */
async function upgradedKv(from: KeyValue): Promise<KeyValue> {
  const kv = memoryKv();
  for (const key of Object.values(SYNC_KEYS)) {
    const v = await from.get(key);
    if (v !== undefined) await kv.set(key, structuredClone(v));
  }
  await forgetBaseTables(kv, ['areas', 'longGoals', 'visions']);
  return kv;
}

/** Sheet đã có dữ liệu kiểu cũ do app cũ + script cũ tạo ra. */
async function oldSheet() {
  const w = await makeWorld(
    { code: OLD_CODE, tables: LEGACY_TABLES, stores: LEGACY_STORES, backup: OLD_BACKUP },
    legacySeed(),
  );
  const first = await w.run();
  expect(first.rejected).toEqual([]);
  w.tick();
  return w;
}

const cells = (w: Awaited<ReturnType<typeof oldSheet>>, sheet: string) =>
  JSON.stringify(w.G.raw(sheet).vals);

describe('nâng cấp Cuộc sống 7 lĩnh vực: Sheet', () => {
  it('Sheet kiểu cũ có dữ liệu + script mới + máy đã nâng cấp: hai trang mới đủ dòng, ba trang cũ nguyên từng ô, mục tiêu 12 tuần giữ liên kết', async () => {
    const w = await oldSheet();
    const before = Object.fromEntries(OLD_PAGES.map((n) => [n, cells(w, n)]));
    expect(w.G.rows('Mục tiêu 12 tuần')[0]).toContain('Chạy 10 km');
    w.G.run(NEW_CODE);
    const dev = await w.device(upgraded(), await upgradedKv(w.kv), NEW);
    const r = await dev.run();
    expect(r.rejected).toEqual([]);
    expect(r.ignoredSheets).toEqual([]);

    // Hai trang mới đủ dòng: 7 lĩnh vực mặc định + 2 lĩnh vực riêng ("Sức khỏe" nhập hai lĩnh vực trùng tên, "Kỹ năng"), 3 kế hoạch.
    const areas = dev.store.all<Rec>('areas');
    expect(areas).toHaveLength(9);
    expect(w.G.rows('Lĩnh vực cuộc sống')).toHaveLength(9);
    expect(w.G.rows('Mục tiêu trung hạn')).toHaveLength(3);
    // Tên trùng giữa hai nhóm được đổi để không trùng: Sheet có hai kế hoạch khác tên.
    const names = dev.store.all<Rec>('longGoals').map((g) => g.name);
    expect(new Set(names).size).toBe(3);
    expect(names).toContain('Chạy 10 km (Work)');
    expect(names).toContain('Chạy 10 km (Personal)');

    // Ba trang cũ nguyên từng ô.
    for (const n of OLD_PAGES) expect(cells(w, n), n).toBe(before[n]);

    // Mục tiêu 12 tuần: tiêu đề đổi tại chỗ, giữ nguyên liên kết, lĩnh vực gắn trực tiếp bị bỏ vì đã gắn kế hoạch.
    const head = w.G.headers('Mục tiêu 12 tuần');
    expect(head).toContain('Mục tiêu trung hạn');
    expect(head).toContain('Lĩnh vực');
    expect(head).not.toContain('Mục tiêu dài hạn');
    const gl = dev.store.all<Rec>('goals')[0];
    expect(gl.longGoalId).toBe('lg2');
    expect(gl.areaId).toBeUndefined();
    const row = w.G.find('Mục tiêu 12 tuần', 'Mã', 'gl1');
    expect(w.G.value('Mục tiêu 12 tuần', row, 'Mục tiêu trung hạn')).toBe('Chạy 10 km (Personal)');
    expect(w.G.value('Mục tiêu 12 tuần', row, 'Lĩnh vực')).toBe('');

    // Lần sau: yên lặng, không dòng nào bị từ chối, không đổi gì.
    w.tick();
    const again = await dev.run();
    expect(again).toMatchObject({ fromSheet: 0, changedPhone: 0, created: 0, deleted: 0 });
    expect(again.rejected).toEqual([]);
    for (const n of OLD_PAGES) expect(cells(w, n), n).toBe(before[n]);
  });

  it('Sheet của app v2.0.5: hai trang đổi tên tại chỗ, không mất dòng, cột mới thêm vào cuối, không tính là có sửa', async () => {
    // Bảng và script như v2.0.5: tên cũ của trang và cột, chưa có các cột mới.
    const V205 = PLAN_TABLES.map((t) => ({
      ...t,
      sheet: t.aka?.[0] ?? t.sheet,
      cols: t.cols
        .filter((c) => !(c.optional && !c.virtual && ['longGoals', 'goals'].includes(t.key)))
        .map((c) =>
          ['areas', 'longGoals', 'goals'].includes(t.key) && c.aka
            ? { ...c, header: c.aka[0], aka: undefined }
            : c,
        ),
    }));
    const stamp = { createdAt: T0, updatedAt: T0 };
    const w = await makeWorld(
      { code: asVar(gasFor('plan', V205)), ...NEW, tables: V205 },
      {
        areas: [{ id: 'ar-the-chat', name: 'Thể chất', vision: 'Khỏe', order: 1, ...stamp }],
        milestones: [{ id: 'ms-1-nam', name: '1 năm', years: 1, order: 1, ...stamp }],
        longGoals: [
          {
            id: 'lg1',
            areaId: 'ar-the-chat',
            milestoneId: 'ms-1-nam',
            name: 'Chạy 10 km',
            why: 'Khỏe',
            status: 'active',
            ...stamp,
          },
        ],
      },
    );
    expect((await w.run()).rejected).toEqual([]);
    expect(w.G.rows('Mặt cuộc sống')).toHaveLength(1);
    w.tick();
    w.G.run(asVar(planGas()));
    const local = {
      areas: w.store.all<Rec>('areas'),
      milestones: w.store.all<Rec>('milestones'),
      longGoals: w.store
        .all<Rec>('longGoals')
        // Vừa điền ô mới vừa sửa ô cũ trước lần đồng bộ đầu: sửa đổi trên máy phải được giữ.
        .map((g) => ({ ...g, why: 'Sống lâu', startOn: '2026-12-20', tradeoff: 'Bớt xem phim' })),
    };
    const dev = await w.device(local, w.kv, NEW);
    const r = await dev.run();
    expect(r.rejected).toEqual([]);
    expect(r.ignoredSheets).toEqual([]);
    expect(r).toMatchObject({ fromSheet: 0, created: 0, deleted: 0, overwrittenPhone: 0 });
    expect(() => w.G.raw('Mặt cuộc sống')).toThrow('không có trang');
    expect(() => w.G.raw('Kế hoạch dài hạn')).toThrow('không có trang');
    expect(w.G.rows('Lĩnh vực cuộc sống')).toHaveLength(1);
    const row = w.G.find('Mục tiêu trung hạn', 'Mã', 'lg1');
    expect(w.G.value('Mục tiêu trung hạn', row, 'Lý do')).toBe('Sống lâu');
    expect(w.G.value('Mục tiêu trung hạn', row, 'Thời hạn')).toBe('1 năm');
    expect(w.G.value('Mục tiêu trung hạn', row, 'Đánh đổi')).toBe('Bớt xem phim');
    expect(w.G.headers('Mục tiêu trung hạn')).not.toContain('Vì sao');
    expect(dev.store.get<Rec>('longGoals', 'lg1')).toMatchObject({
      startOn: '2026-12-20',
      why: 'Sống lâu',
    });
    w.tick();
    expect(await dev.run()).toMatchObject({ fromSheet: 0, changedPhone: 0, rejected: [] });
  });

  it('mốc và Sheet cùng ghi nhãn nhóm cũ, máy ghi nhãn mới: không xung đột, không tính sửa ở Sheet, Sheet ghi lại nhãn mới; ngưỡng đã đặt còn nguyên', async () => {
    const w = await oldSheet();
    const row = w.G.find('Mục tiêu 12 tuần', 'Mã', 'gl1');
    expect(w.G.value('Mục tiêu 12 tuần', row, 'Nhóm')).toBe('Bản thân');
    const cyc = w.G.find('Chu kỳ', 'Mã', 'cy1');
    const threshold = w.G.value('Chu kỳ', cyc, 'Ngưỡng Công việc %');
    expect(threshold).toBe(80);
    w.G.run(NEW_CODE);
    const dev = await w.device(upgraded(), await upgradedKv(w.kv), NEW);
    expect(dev.store.get<Rec>('goals', 'gl1')?.group).toBe('self');
    const r = await dev.run();
    expect(r.rejected).toEqual([]);
    expect(r).toMatchObject({ fromSheet: 0, overwrittenPhone: 0, overwrittenSheet: 0 });
    expect(w.G.value('Mục tiêu 12 tuần', row, 'Nhóm')).toBe('Personal');
    // Tiêu đề ngưỡng đổi tại chỗ, giá trị còn nguyên.
    expect(w.G.headers('Chu kỳ')).toContain('Ngưỡng Work %');
    expect(w.G.headers('Chu kỳ')).not.toContain('Ngưỡng Công việc %');
    expect(w.G.value('Chu kỳ', cyc, 'Ngưỡng Work %')).toBe(threshold);
    expect(dev.store.get<Rec>('cycles', 'cy1')?.thresholdWork).toBe(threshold);
    w.tick();
    expect(await dev.run()).toMatchObject({ fromSheet: 0, changedPhone: 0, rejected: [] });
  });

  it('người dùng gõ "Bản thân" vào một dòng sau khi đổi script: dòng vẫn được nhận thành Personal', async () => {
    const w = await oldSheet();
    w.G.run(NEW_CODE);
    const dev = await w.device(upgraded(), await upgradedKv(w.kv), NEW);
    expect((await dev.run()).rejected).toEqual([]);
    w.tick();
    w.G.addRow('Mục tiêu 12 tuần', {
      'Chu kỳ': 'Chu kỳ 1',
      Nhóm: 'Bản thân',
      'Tên mục tiêu': 'Ngủ sớm',
    });
    w.tick();
    const r = await dev.run();
    expect(r.rejected).toEqual([]);
    expect(r.created).toBe(1);
    expect(dev.store.all<Rec>('goals').find((g) => g.name === 'Ngủ sớm')?.group).toBe('self');
    const row = w.G.find('Mục tiêu 12 tuần', 'Tên mục tiêu', 'Ngủ sớm');
    expect(w.G.value('Mục tiêu 12 tuần', row, 'Nhóm')).toBe('Personal');
  });

  it('hai máy nâng cấp riêng từ cùng dữ liệu rồi cùng đồng bộ: lĩnh vực, kế hoạch, mốc không nhân đôi', async () => {
    const w = await oldSheet();
    w.G.run(NEW_CODE);
    const a = await w.device(upgraded(), await upgradedKv(w.kv), NEW);
    const b = await w.device(upgraded(), await upgradedKv(w.kv), NEW);
    expect((await a.run()).rejected).toEqual([]);
    w.tick();
    expect((await b.run()).rejected).toEqual([]);
    w.tick();
    expect((await a.run()).rejected).toEqual([]);
    for (const d of [a, b]) {
      expect(d.store.all('areas'), 'areas').toHaveLength(9);
      expect(d.store.all('longGoals'), 'longGoals').toHaveLength(3);
      expect(d.store.all('milestones'), 'milestones').toHaveLength(4); // 1, 3, 5 năm + Cả đời
      expect(d.store.all('goals')).toHaveLength(1);
    }
    expect(w.G.rows('Lĩnh vực cuộc sống')).toHaveLength(9);
    expect(w.G.rows('Mục tiêu trung hạn')).toHaveLength(3);
    expect(w.G.rows('Mốc')).toHaveLength(4);
    const ids = (d: typeof a, s: string) =>
      d.store
        .all<Rec>(s)
        .map((r) => r.id)
        .sort();
    for (const s of ['areas', 'longGoals', 'milestones']) expect(ids(a, s)).toEqual(ids(b, s));
  });

  it('máy cài mới nối Sheet đã bỏ lĩnh vực "Cá nhân" và có mốc "1 năm" mã khác: không hiện lại lĩnh vực, chỉ một mốc "1 năm", không dòng nào bị từ chối', async () => {
    const stamp = { createdAt: T0, updatedAt: T0 };
    const sheetData: Record<string, Rec[]> = {
      areas: DEFAULT_AREAS.filter((a) => a.id !== 'ar-ca-nhan').map((a) => ({
        id: a.id,
        name: a.name,
        vision: a.id === 'ar-the-chat' ? 'Khỏe' : '',
        order: a.order,
        ...stamp,
      })),
      milestones: [
        { id: 'ms-cu-1', name: '1 năm', years: 1, order: 1, ...stamp },
        { id: 'ms-cu-3', name: '3 năm', years: 3, order: 2, ...stamp },
      ],
    };
    const w = await makeWorld({ code: asVar(planGas()), ...NEW }, sheetData);
    expect((await w.run()).rejected).toEqual([]);
    w.tick();

    // Máy mới: đúng 7 lĩnh vực và 3 mốc mặc định do seedLife thêm.
    const seeded: Record<string, Rec[]> = {
      areas: DEFAULT_AREAS.map((a) => ({ ...a, vision: '', ...stamp })),
      milestones: [
        { id: 'ms-1-nam', name: '1 năm', years: 1, order: 1, ...stamp },
        { id: 'ms-3-nam', name: '3 năm', years: 3, order: 2, ...stamp },
        { id: 'ms-5-nam', name: '5 năm', years: 5, order: 3, ...stamp },
      ],
    };
    const fresh = await w.device(seeded, memoryKv());
    const r = await fresh.run();
    expect(r.rejected).toEqual([]);
    expect(
      fresh.store
        .all<Rec>('areas')
        .map((a) => a.id)
        .sort(),
    ).toEqual(sheetData.areas.map((a) => a.id).sort());
    expect(fresh.store.get('areas', 'ar-ca-nhan')).toBeUndefined();
    expect(fresh.store.get('areas', 'ar-the-chat', { includeTrashed: true })).toMatchObject({
      vision: 'Khỏe',
    });
    // Mốc theo Sheet; mặc định chưa đụng mà Sheet không có thì bỏ, không thành dấu xóa.
    expect(
      fresh.store
        .all<Rec>('milestones')
        .map((m) => m.id)
        .sort(),
    ).toEqual(['ms-cu-1', 'ms-cu-3']);
    expect(fresh.store.all('milestones', { includeTrashed: true })).toHaveLength(2);
    // Sheet không bị thêm dòng nào và lĩnh vực đã xóa không được ghi lại.
    expect(w.G.rows('Lĩnh vực cuộc sống')).toHaveLength(6);
    expect(w.G.rows('Mốc')).toHaveLength(2);
    w.tick();
    expect((await fresh.run()).rejected).toEqual([]);
    expect(w.G.rows('Lĩnh vực cuộc sống')).toHaveLength(6);
  });

  it('máy cài mới đã viết mong muốn vào lĩnh vực mặc định, hay đã gắn kế hoạch: lĩnh vực đó được giữ và lên Sheet', async () => {
    const stamp = { createdAt: T0, updatedAt: T0 };
    const w = await makeWorld(
      { code: asVar(planGas()), ...NEW },
      {
        areas: [{ id: 'ar-the-chat', name: 'Thể chất', vision: '', order: 1, ...stamp }],
        milestones: [{ id: 'ms-cu-1', name: '1 năm', years: 1, order: 1, ...stamp }],
      },
    );
    await w.run();
    w.tick();
    const seeded: Record<string, Rec[]> = {
      areas: DEFAULT_AREAS.map((a) => ({
        ...a,
        vision: a.id === 'ar-tai-chinh' ? 'Đủ dùng' : '',
        ...stamp,
      })),
      milestones: [{ id: 'ms-5-nam', name: '5 năm', years: 5, order: 3, ...stamp }],
      longGoals: [
        {
          id: 'lg-moi',
          areaId: 'ar-tri-tue',
          milestoneId: 'ms-5-nam',
          name: 'Đọc 100 cuốn',
          why: '',
          status: 'active',
          ...stamp,
        },
      ],
    };
    const fresh = await w.device(seeded, memoryKv());
    const r = await fresh.run();
    expect(r.rejected).toEqual([]);
    expect(
      fresh.store
        .all<Rec>('areas')
        .map((a) => a.id)
        .sort(),
    ).toEqual(['ar-tai-chinh', 'ar-the-chat', 'ar-tri-tue']);
    expect(fresh.store.get('milestones', 'ms-5-nam')).toBeDefined();
    expect(w.G.rows('Lĩnh vực cuộc sống')).toHaveLength(3);
    expect(w.G.rows('Mục tiêu trung hạn')).toHaveLength(1);
  });

  it('app cũ (bộ bảng bản cũ) đồng bộ với script mới: Chu kỳ và Mục tiêu 12 tuần không mất dòng trên Sheet, máy không mất bản ghi', async () => {
    const w = await oldSheet();
    const pages = ['Chu kỳ', 'Mục tiêu 12 tuần', 'Nhiệm vụ 12 tuần'];
    const rows = (n: string) => JSON.stringify(w.G.rows(n));
    const before = Object.fromEntries(pages.map((n) => [n, rows(n)]));
    const local = Object.fromEntries(LEGACY_STORES.map((s) => [s, w.store.all<Rec>(s).length]));
    w.G.run(NEW_CODE);

    // Script mới đổi tiêu đề của Chu kỳ (ngưỡng) và Mục tiêu 12 tuần: app cũ không thấy cột của mình thì để nguyên trang, không ghi đè.
    const r1 = await w.run();
    expect(r1.ignoredSheets).toEqual(['Chu kỳ', 'Mục tiêu 12 tuần']);
    expect(r1.rejected).toEqual([]);
    for (const n of pages) expect(rows(n), n).toBe(before[n]);

    // Máy cũ sửa mục tiêu 12 tuần rồi đồng bộ lại: sửa nằm lại trong máy, Sheet không mất dòng, không bản ghi nào mất.
    const gl = w.store.get<Rec>('goals', 'gl1')!;
    await w.store.put<Rec>('goals', { ...gl, current: 9 });
    w.tick();
    const r2 = await w.run();
    expect(r2.rejected).toEqual([]);
    for (const n of pages) expect(rows(n), n).toBe(before[n]);
    expect(w.store.get<Rec>('goals', 'gl1')?.current).toBe(9);
    for (const s of LEGACY_STORES) expect(w.store.all(s).length, `máy ${s}`).toBe(local[s]);
    for (const n of OLD_PAGES) expect(w.G.rows(n).length, n).toBeGreaterThan(0);
  });

  it('app mới nối script cũ: dừng bằng sync.script_old, không ghi gì lên Sheet, dữ liệu trong máy nguyên', async () => {
    const w = await oldSheet();
    const pages = [...OLD_PAGES, 'Chu kỳ', 'Mục tiêu 12 tuần'];
    const before = Object.fromEntries(pages.map((n) => [n, cells(w, n)]));
    const dev = await w.device(upgraded(), await upgradedKv(w.kv), NEW); // script trên Sheet vẫn là bản cũ
    const writes = w.snaps().length;
    await expect(dev.run()).rejects.toMatchObject({ code: 'sync.script_old' });
    expect(w.snaps()).toHaveLength(writes);
    for (const n of pages) expect(cells(w, n), n).toBe(before[n]);
    expect(dev.store.all('areas')).toHaveLength(9);
  });
});
