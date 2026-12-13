// Đầu-cuối Kế hoạch: bảng thật (PLAN_TABLES) ↔ `dist-gas/Plan.gs` thật trên Google giả lập.
import { planGas } from '../../../scripts/build-gas';
import type { RecordStore } from '../../../src/core/storage/record-store';
import { planGuideRows } from '../../../src/plan/sheet/guide';
import { PLAN_STORES, PLAN_TABLES } from '../../../src/plan/sheet/tables';
import { makeWorld, type Rec } from '../../helpers/gas-world';
import { planSeed } from './fixtures';

const CODE = planGas();
const BACKUP = {
  format: 'manager-plan',
  app: 'plan',
  schemaVersion: 1,
  migrations: [],
  stores: PLAN_STORES,
};

const world = (local: Record<string, Rec[]> = planSeed()) =>
  makeWorld(
    { code: CODE, tables: PLAN_TABLES, stores: PLAN_STORES, backup: BACKUP, guide: planGuideRows },
    local,
  );

const sorted = (store: RecordStore, s: string) =>
  [...store.all<Rec>(s)].sort((a, b) => (a.id < b.id ? -1 : 1));
/** Chỉ các trường có cột trên Sheet. */
const fieldsOf = (s: string, r: Rec) =>
  Object.fromEntries(
    PLAN_TABLES.find((t) => t.key === s)!.cols.map((c) => [c.field, r[c.field]] as const),
  );
const get = (store: RecordStore, s: string, id: string) => store.get(s, id) as Rec | undefined;

describe('đồng bộ Kế hoạch với Plan.gs (giả lập)', () => {
  it('FR-DATA-02 dữ liệu mẫu đủ 14 loại lên Sheet, đúng tiêu đề, đúng số dòng, cột ngày là ngày thật', async () => {
    const w = await world();
    const r = await w.run();
    expect(r.rejected).toEqual([]);
    expect(r.ignoredSheets).toEqual([]);
    const seed = planSeed();
    for (const t of PLAN_TABLES) {
      expect(w.G.sh(t.sheet), t.sheet).toBeTruthy();
      expect(w.G.rows(t.sheet), t.sheet).toHaveLength(seed[t.key].length);
    }
    expect(r.toSheet).toBe(Object.values(seed).flat().length);
    expect(w.G.value('Hướng dẫn', 1, 1)).toBe('Hướng dẫn sửa Sheet Kế hoạch');
    // Cha theo tên / theo mã.
    const goalRow = w.G.find('Mục tiêu 12 tuần', 'Mã', 'gl1');
    expect(w.G.value('Mục tiêu 12 tuần', goalRow, 'Chu kỳ')).toBe('Chu kỳ 1');
    expect(w.G.value('Mục tiêu 12 tuần', goalRow, 'Mã mục tiêu dài hạn')).toBe('lg2');
    expect(w.G.value('Nhiệm vụ 12 tuần', 2, 'Mã mục tiêu')).toBe('gl1');
    expect(w.G.value('Nhiệm vụ 12 tuần', 2, 'Tên mục tiêu')).toBe('Chạy đều');
    expect(w.G.value('Nhiệm vụ 12 tuần', 2, 'Ưu tiên')).toBe('Cao');
    expect(w.G.value('Tầm nhìn', w.G.find('Tầm nhìn', 'Mã', 'vs1'), 'Nhóm')).toBe('Công việc');
    // DAT-04: ngày là ngày thật, giờ là chữ HH:MM.
    expect(w.G.value('Việc ngày', 2, 'Ngày')).toBeInstanceOf(Date);
    expect(w.G.value('Việc ngày', 2, 'Bắt đầu')).toBe('06:00');
    expect(w.G.value('Nhật ký', 2, 'Nội dung')).toBe('=Không phải công thức');
    expect(w.G.formula('Nhật ký', 2, 'Nội dung')).toBe('');
  });

  it('FR-DATA-08 máy trống khôi phục từ Sheet khớp từng bản ghi', async () => {
    const w = await world();
    await w.run();
    const b = await w.device();
    await b.sync.restoreFromSheet(w.conn);
    for (const s of PLAN_STORES) expect(sorted(b.store, s), s).toEqual(sorted(w.store, s));
  });

  it('FR-DATA-03 máy trống đồng bộ lần đầu (Sheet thắng) nhận đúng mọi trường có trên Sheet', async () => {
    const w = await world();
    await w.run();
    w.tick();
    const b = await w.device();
    const r = await b.run();
    expect(r.rejected).toEqual([]);
    for (const s of PLAN_STORES) {
      const mine = sorted(w.store, s).map((x) => [x.id, fieldsOf(s, x)]);
      const got = sorted(b.store, s).map((x) => [x.id, fieldsOf(s, x)]);
      expect(got, s).toEqual(mine);
    }
  });

  it('FR-DATA-02 sửa ở Sheet một ô mỗi loại → máy nhận đúng', async () => {
    const w = await world();
    await w.run();
    w.tick();
    const edits: [string, string, string, string | number, string, unknown][] = [
      ['Tầm nhìn', 'vs1', 'Tầm nhìn', 'Tầm nhìn mới', 'text', 'Tầm nhìn mới'],
      ['Mốc', 'ms2', 'Số năm', 20, 'years', 20],
      ['Lĩnh vực', 'ar2', 'Tên lĩnh vực', 'Sức khỏe nghề', 'name', 'Sức khỏe nghề'],
      ['Mục tiêu dài hạn', 'lg2', 'Trạng thái', 'Đã đạt', 'status', 'achieved'],
      ['Chu kỳ', 'cy1', 'Ngưỡng Bản thân %', 70, 'thresholdSelf', 70],
      ['Mục tiêu 12 tuần', 'gl1', 'Hiện tại', 7.5, 'current', 7.5],
      ['Nhiệm vụ 12 tuần', 'tc1', 'Các ngày', 't2, cn', 'days', [1, 7]],
      [
        'Nhiệm vụ tuần',
        'wt1',
        'Các bước',
        '[x] Mua giày\n[x] Chạy 3 km',
        'steps',
        ['[x] Mua giày', '[x] Chạy 3 km'],
      ],
      ['Việc ngày', 'dt1', 'Đánh giá %', 75, 'percent', 75],
      ['Khối thời gian', 'bl1', 'Màu', 'Đỏ', 'color', 'red'],
      ['Tổng kết ngày', '2026-12-13', 'Rảnh từ', '21:15', 'freeFrom', '21:15'],
      ['Tổng kết tuần', 'cy1:1', 'Cản trở', 'Mưa', 'obstacles', 'Mưa'],
      ['Tổng kết chu kỳ', 'cy1', 'Bài học', 'Đều hơn nhanh', 'lessons', 'Đều hơn nhanh'],
      ['Nhật ký', '2026-12-12', 'Tiêu đề', 'Ngày đầu', 'title', 'Ngày đầu'],
    ];
    for (const [sheet, id, header, value] of edits)
      w.G.edit(sheet, w.G.find(sheet, 'Mã', id), header, value);
    w.tick();
    const r = await w.run();
    expect(r.rejected).toEqual([]);
    expect(r.fromSheet).toBe(14);
    for (const [sheet, id, , , field, want] of edits) {
      const t = PLAN_TABLES.find((x) => x.sheet === sheet)!;
      expect(get(w.store, t.key, id)?.[field], `${sheet}.${field}`).toEqual(want);
    }
  });

  it('dòng mới không Mã ở bảng idFrom lấy mã từ nội dung; trùng thì bị từ chối', async () => {
    const w = await world();
    await w.run();
    w.tick();
    w.G.addRow('Nhật ký', { Ngày: '2026-12-20', 'Tiêu đề': 'Bài mới' });
    w.G.addRow('Tổng kết tuần', { 'Chu kỳ': 'Chu kỳ 1', Tuần: 2, 'Làm tốt': 'Ổn' });
    w.G.addRow('Nhật ký', { Ngày: '2026-12-12', 'Tiêu đề': 'Trùng ngày' });
    w.tick();
    const r = await w.run();
    expect(get(w.store, 'diary', '2026-12-20')?.title).toBe('Bài mới');
    expect(get(w.store, 'weekReviews', 'cy1:2')?.good).toBe('Ổn');
    expect(w.G.find('Nhật ký', 'Mã', '2026-12-20')).toBeGreaterThan(0);
    expect(get(w.store, 'diary', '2026-12-12')?.title).toBe('Bắt đầu');
    expect(r.rejected).toHaveLength(1);
    expect(r.rejected[0]).toMatchObject({ sheet: 'Nhật ký' });
  });

  it('cha theo tên: tên trùng bị chặn; dòng con gõ tên cha thì nhận đúng mã', async () => {
    const w = await world();
    await w.run();
    w.tick();
    w.G.addRow('Chu kỳ', { 'Tên chu kỳ': 'Chu kỳ 1', 'Bắt đầu': '2027-03-01' });
    w.G.addRow('Nhiệm vụ 12 tuần', {
      'Mã mục tiêu': 'gl1',
      Loại: 'Theo tuần',
      'Tên nhiệm vụ': 'Leo dốc',
      'Ưu tiên': 'Vừa',
      'Từ tuần': 3,
      'Đến tuần': 6,
      'Đang dùng': 'Có',
    });
    w.tick();
    const r = await w.run();
    expect(r.rejected.map((x) => x.sheet)).toEqual(['Chu kỳ']);
    expect(r.rejected[0].error).toMatch(/trùng/);
    expect(w.store.all('cycles')).toHaveLength(1);
    const tc = w.store.all<Rec>('tactics').find((x) => x.name === 'Leo dốc');
    expect(tc).toMatchObject({ goalId: 'gl1', kind: 'weekly', active: true, days: [] });
  });

  it('mục tiêu trùng tên ở hai chu kỳ: đồng bộ không từ chối, sửa ô khác của nhiệm vụ vẫn nhận', async () => {
    const seed = planSeed();
    const cy = { ...seed.cycles[0], id: 'cy2', name: 'Chu kỳ 2', start: '2027-03-01' };
    const gl = { ...seed.goals[0], id: 'gl2', cycleId: 'cy2' }; // cùng tên "Chạy đều"
    const tc = { ...seed.tactics[0], id: 'tc2', goalId: 'gl2' };
    seed.cycles.push(cy);
    seed.goals.push(gl);
    seed.tactics.push(tc);
    const w = await world(seed);
    const first = await w.run();
    expect(first.rejected).toEqual([]);
    w.tick();
    for (const id of ['tc1', 'tc2'])
      w.G.edit('Nhiệm vụ 12 tuần', w.G.find('Nhiệm vụ 12 tuần', 'Mã', id), 'Mô tả', `Sửa ${id}`);
    w.tick();
    const r = await w.run();
    expect(r.rejected).toEqual([]);
    expect(get(w.store, 'tactics', 'tc1')).toMatchObject({ desc: 'Sửa tc1', goalId: 'gl1' });
    expect(get(w.store, 'tactics', 'tc2')).toMatchObject({ desc: 'Sửa tc2', goalId: 'gl2' });
    expect(w.store.all('goals')).toHaveLength(2);
  });

  it('cột tên cha chỉ để xem: sửa hay xóa tay không gây từ chối hay đổi gì; đổi Mã cha thì nhận', async () => {
    const w = await world();
    await w.run();
    w.tick();
    const row = w.G.find('Nhiệm vụ 12 tuần', 'Mã', 'tc1');
    expect(w.G.value('Nhiệm vụ 12 tuần', row, 'Tên mục tiêu')).toBe('Chạy đều');
    const before = get(w.store, 'tactics', 'tc1');
    w.G.edit('Nhiệm vụ 12 tuần', row, 'Tên mục tiêu', 'Tên bậy bạ không có thật');
    w.G.edit('Nhiệm vụ tuần', w.G.find('Nhiệm vụ tuần', 'Mã', 'wt1'), 'Tên nhiệm vụ 12 tuần', '');
    w.tick();
    const r = await w.run();
    expect(r.rejected).toEqual([]);
    expect(get(w.store, 'tactics', 'tc1')).toEqual(before);
    expect(w.G.value('Nhiệm vụ 12 tuần', row, 'Tên mục tiêu')).toBe('Chạy đều');
  });

  it('Đang dùng để trống: dòng mới là đang dùng; dòng đã tạm dừng vẫn tạm dừng', async () => {
    const seed = planSeed();
    seed.tactics.push({ ...seed.tactics[0], id: 'tc9', name: 'Tạm nghỉ', active: false });
    const w = await world(seed);
    await w.run();
    w.tick();
    w.G.addRow('Nhiệm vụ 12 tuần', {
      'Mã mục tiêu': 'gl1',
      Loại: 'Theo tuần',
      'Tên nhiệm vụ': 'Mới',
      'Ưu tiên': 'Vừa',
      'Từ tuần': 1,
      'Đến tuần': 2,
    });
    w.G.edit('Nhiệm vụ 12 tuần', w.G.find('Nhiệm vụ 12 tuần', 'Mã', 'tc9'), 'Mô tả', 'đổi');
    w.tick();
    const r = await w.run();
    expect(r.rejected).toEqual([]);
    expect(w.store.all<Rec>('tactics').find((x) => x.name === 'Mới')?.active).toBe(true);
    expect(get(w.store, 'tactics', 'tc9')).toMatchObject({ active: false, desc: 'đổi' });
  });

  it('nhiệm vụ tạm dừng có Mã rõ ràng khôi phục lên máy trống vẫn tạm dừng', async () => {
    const seed = planSeed();
    seed.tactics.push({ ...seed.tactics[0], id: 'tc9', name: 'Tạm nghỉ', active: false });
    const w = await world(seed);
    await w.run();
    const b = await w.device();
    await b.sync.restoreFromSheet(w.conn);
    expect(get(b.store, 'tactics', 'tc9')?.active).toBe(false);
    expect(get(b.store, 'tactics', 'tc1')?.active).toBe(true);
  });

  it('đổi tên cha: cột tên chỉ đọc của con cập nhật trên Sheet, con không đổi trên máy, lần sau không có thay đổi', async () => {
    const w = await world();
    await w.run();
    w.tick();
    const before = get(w.store, 'tactics', 'tc1');
    w.G.edit(
      'Mục tiêu 12 tuần',
      w.G.find('Mục tiêu 12 tuần', 'Mã', 'gl1'),
      'Tên mục tiêu',
      'Chạy bền',
    );
    w.tick();
    const r1 = await w.run();
    expect(r1.rejected).toEqual([]);
    const row = w.G.find('Nhiệm vụ 12 tuần', 'Mã', 'tc1');
    expect(w.G.value('Nhiệm vụ 12 tuần', row, 'Tên mục tiêu')).toBe('Chạy bền');
    expect(get(w.store, 'tactics', 'tc1')).toEqual(before);
    w.tick();
    const r2 = await w.run();
    expect(r2.rejected).toEqual([]);
    expect(r2).toMatchObject({
      fromSheet: 0,
      changedPhone: 0,
      created: 0,
      deleted: 0,
      skipped: true,
    });
  });

  it('Xóa: dòng có Mã vào thùng rác, dòng rơi khỏi Sheet', async () => {
    const w = await world();
    await w.run();
    w.tick();
    w.G.edit('Khối thời gian', w.G.find('Khối thời gian', 'Mã', 'bl1'), 'Xóa', 'x');
    w.tick();
    const r = await w.run();
    expect(r.deleted).toBe(1);
    expect(get(w.store, 'blocks', 'bl1')).toBeUndefined();
    expect(w.G.rows('Khối thời gian')).toHaveLength(0);
  });
});
