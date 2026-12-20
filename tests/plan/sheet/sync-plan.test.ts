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
  schemaVersion: 2,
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
    // Cha chọn theo tên; cột phạm vi ảo do script ghi từ chuỗi cha.
    const goalRow = w.G.find('Mục tiêu 12 tuần', 'Mã', 'gl1');
    expect(w.G.value('Mục tiêu 12 tuần', goalRow, 'Chu kỳ')).toBe('Chu kỳ 1');
    expect(w.G.value('Mục tiêu 12 tuần', goalRow, 'Mục tiêu trung hạn')).toBe('Chạy 10 km');
    expect(w.G.value('Nhiệm vụ 12 tuần', 2, 'Mục tiêu')).toBe('Chạy đều');
    expect(w.G.value('Nhiệm vụ 12 tuần', 2, 'Chu kỳ')).toBe('Chu kỳ 1');
    expect(w.G.value('Nhiệm vụ tuần', 2, 'Mục tiêu')).toBe('Chạy đều');
    expect(w.G.value('Nhiệm vụ tuần', 2, 'Nhiệm vụ 12 tuần')).toBe('Chạy buổi sáng');
    expect(w.G.value('Việc ngày', 2, 'Chu kỳ')).toBe('Chu kỳ 1');
    expect(w.G.value('Việc ngày', 2, 'Tuần')).toBe(2);
    expect(w.G.value('Việc ngày', 2, 'Nhiệm vụ tuần')).toBe('Chạy buổi sáng');
    expect(w.G.headers('Mốc')).toContain('STT');
    expect(w.G.value('Nhiệm vụ 12 tuần', 2, 'Ưu tiên')).toBe('Cao');
    expect(
      w.G.value(
        'Lĩnh vực cuộc sống',
        w.G.find('Lĩnh vực cuộc sống', 'Mã', 'ar1'),
        'Khát vọng dài hạn',
      ),
    ).toBe('Khỏe và bình an');
    // Kế hoạch con ở lĩnh vực khác với cha: Lĩnh vực và Mục tiêu cha ghi theo tên.
    const lg2 = w.G.find('Mục tiêu trung hạn', 'Mã', 'lg2');
    expect(w.G.value('Mục tiêu trung hạn', lg2, 'Lĩnh vực')).toBe('Thể chất');
    expect(w.G.value('Mục tiêu trung hạn', lg2, 'Mục tiêu cha')).toBe('Làm việc có trọng tâm');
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
      ['Mốc', 'ms2', 'Số năm', 20, 'years', 20],
      ['Lĩnh vực cuộc sống', 'ar2', 'Khát vọng dài hạn', 'Làm việc vui', 'vision', 'Làm việc vui'],
      ['Mục tiêu trung hạn', 'lg2', 'Trạng thái', 'Đã đạt', 'status', 'achieved'],
      ['Chu kỳ', 'cy1', 'Ngưỡng Personal %', 70, 'thresholdSelf', 70],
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
    expect(r.fromSheet).toBe(13);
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
      'Mục tiêu': 'Chạy đều',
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

  it('cột phạm vi ảo không lưu: sửa tay hay xóa không đổi gì, không bị từ chối; sửa tên cha thì đổi cha', async () => {
    const w = await world();
    await w.run();
    w.tick();
    const row = w.G.find('Nhiệm vụ 12 tuần', 'Mã', 'tc1');
    const before = get(w.store, 'tactics', 'tc1');
    w.G.edit('Nhiệm vụ 12 tuần', row, 'Chu kỳ', 'Chu kỳ bậy bạ');
    w.G.edit('Nhiệm vụ tuần', w.G.find('Nhiệm vụ tuần', 'Mã', 'wt1'), 'Mục tiêu', '');
    w.tick();
    const r = await w.run();
    expect(r.rejected).toEqual([]);
    expect(get(w.store, 'tactics', 'tc1')).toEqual(before);
    expect(r.changedPhone).toBe(0);
    expect(w.G.value('Nhiệm vụ 12 tuần', row, 'Chu kỳ')).toBe('Chu kỳ 1'); // script ghi lại đúng
  });

  it('FR-DATA-03 sửa ô phạm vi (Chu kỳ) cùng ô khác của dòng → chuyển sang cha cùng tên ở chu kỳ đó, không bị hoàn lại', async () => {
    const seed = planSeed();
    seed.cycles.push({ ...seed.cycles[0], id: 'cy2', name: 'Chu kỳ 2', start: '2027-03-01' });
    seed.goals.push({ ...seed.goals[0], id: 'gl2', cycleId: 'cy2' }); // cùng tên "Chạy đều"
    const w = await world(seed);
    expect((await w.run()).rejected).toEqual([]);
    expect(get(w.store, 'tactics', 'tc1')?.goalId).toBe('gl1');
    w.tick();
    const row = w.G.find('Nhiệm vụ 12 tuần', 'Mã', 'tc1');
    w.G.edit('Nhiệm vụ 12 tuần', row, 'Chu kỳ', 'Chu kỳ 2');
    w.G.edit('Nhiệm vụ 12 tuần', row, 'Ưu tiên', 'Thấp');
    w.tick();
    const r = await w.run();
    expect(r.rejected).toEqual([]);
    expect(get(w.store, 'tactics', 'tc1')?.goalId).toBe('gl2');
    expect(w.G.value('Nhiệm vụ 12 tuần', row, 'Chu kỳ')).toBe('Chu kỳ 2');
  });

  it('FR-DATA-03 đổi tên chu kỳ trên máy, sửa ô khác của dòng con trên Sheet → giữ cha, không từ chối', async () => {
    const w = await world(planSeed());
    expect((await w.run()).rejected).toEqual([]);
    await w.store.put<Rec>('cycles', { ...get(w.store, 'cycles', 'cy1')!, name: 'Chu kỳ mới' });
    w.tick();
    const row = w.G.find('Nhiệm vụ 12 tuần', 'Mã', 'tc1');
    w.G.edit('Nhiệm vụ 12 tuần', row, 'Mô tả', 'Sửa sau đổi tên');
    w.tick();
    const r = await w.run();
    expect(r.rejected).toEqual([]);
    expect(get(w.store, 'tactics', 'tc1')).toMatchObject({
      goalId: 'gl1',
      desc: 'Sửa sau đổi tên',
    });
    expect(w.G.value('Nhiệm vụ 12 tuần', row, 'Chu kỳ')).toBe('Chu kỳ mới');
    w.tick();
    expect((await w.run()).rejected).toEqual([]);
  });

  it('Đang dùng để trống: dòng mới là đang dùng; dòng đã tạm dừng vẫn tạm dừng', async () => {
    const seed = planSeed();
    seed.tactics.push({ ...seed.tactics[0], id: 'tc9', name: 'Tạm nghỉ', active: false });
    const w = await world(seed);
    await w.run();
    w.tick();
    w.G.addRow('Nhiệm vụ 12 tuần', {
      'Mục tiêu': 'Chạy đều',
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

  it('đổi tên cha ở máy: ô tên ở các trang con cập nhật, con không đổi trên máy, lần sau không có thay đổi', async () => {
    const w = await world();
    await w.run();
    w.tick();
    const before = get(w.store, 'tactics', 'tc1');
    await w.store.put<Rec>('goals', { ...get(w.store, 'goals', 'gl1')!, name: 'Chạy bền' });
    w.tick();
    const r1 = await w.run();
    expect(r1.rejected).toEqual([]);
    expect(r1.fromSheet).toBe(0);
    const row = w.G.find('Nhiệm vụ 12 tuần', 'Mã', 'tc1');
    expect(w.G.value('Nhiệm vụ 12 tuần', row, 'Mục tiêu')).toBe('Chạy bền');
    expect(w.G.value('Nhiệm vụ tuần', 2, 'Mục tiêu')).toBe('Chạy bền'); // cột ảo cũng theo
    expect(get(w.store, 'tactics', 'tc1')).toEqual(before);
    w.tick();
    const r2 = await w.run();
    expect(r2).toMatchObject({ fromSheet: 0, changedPhone: 0, created: 0, deleted: 0 });
    expect(r2.rejected).toEqual([]);
  });

  it('đổi tên cha trên Sheet trong lúc con còn ghi tên cũ: con giữ cha, ô tên của con đổi theo', async () => {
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
    // Người dùng sửa luôn một ô khác của con trước khi đồng bộ: vẫn nhận, vẫn đúng cha.
    w.G.edit('Nhiệm vụ 12 tuần', w.G.find('Nhiệm vụ 12 tuần', 'Mã', 'tc1'), 'Mô tả', 'Đổi mô tả');
    w.tick();
    const r1 = await w.run();
    expect(r1.rejected).toEqual([]);
    expect(get(w.store, 'goals', 'gl1')?.name).toBe('Chạy bền');
    expect(get(w.store, 'tactics', 'tc1')).toMatchObject({ goalId: 'gl1', desc: 'Đổi mô tả' });
    expect(before?.goalId).toBe('gl1');
    const row = w.G.find('Nhiệm vụ 12 tuần', 'Mã', 'tc1');
    expect(w.G.value('Nhiệm vụ 12 tuần', row, 'Mục tiêu')).toBe('Chạy bền');
    w.tick();
    const r2 = await w.run();
    expect(r2).toMatchObject({ fromSheet: 0, changedPhone: 0, created: 0 });
    expect(r2.rejected).toEqual([]);
  });

  it('cùng tên mục tiêu ở hai chu kỳ: nhiệm vụ chọn đúng từng mục tiêu qua Chu kỳ + Mục tiêu', async () => {
    const seed = planSeed();
    seed.cycles.push({ ...seed.cycles[0], id: 'cy2', name: 'Chu kỳ 2', start: '2027-03-01' });
    seed.goals.push({ ...seed.goals[0], id: 'gl2', cycleId: 'cy2' }); // cùng tên "Chạy đều"
    const w = await world(seed);
    expect((await w.run()).rejected).toEqual([]);
    w.tick();
    const base = { Loại: 'Theo tuần', 'Ưu tiên': 'Vừa', 'Từ tuần': 1, 'Đến tuần': 2 };
    w.G.addRow('Nhiệm vụ 12 tuần', {
      'Chu kỳ': 'Chu kỳ 2',
      'Mục tiêu': 'Chạy đều',
      'Tên nhiệm vụ': 'Của chu kỳ 2',
      ...base,
    });
    w.G.addRow('Nhiệm vụ 12 tuần', {
      'Chu kỳ': 'Chu kỳ 1',
      'Mục tiêu': 'Chạy đều',
      'Tên nhiệm vụ': 'Của chu kỳ 1',
      ...base,
    });
    w.G.addRow('Nhiệm vụ 12 tuần', {
      'Mục tiêu': 'Chạy đều',
      'Tên nhiệm vụ': 'Quên chọn chu kỳ',
      ...base,
    });
    w.tick();
    const r = await w.run();
    const tc = (name: string) => w.store.all<Rec>('tactics').find((x) => x.name === name);
    expect(tc('Của chu kỳ 2')?.goalId).toBe('gl2');
    expect(tc('Của chu kỳ 1')?.goalId).toBe('gl1');
    expect(tc('Quên chọn chu kỳ')).toBeUndefined();
    expect(r.rejected).toHaveLength(1);
    expect(r.rejected[0].error).toContain('tên "Chạy đều" trùng, hãy chọn thêm Chu kỳ');
    // Ô phạm vi ảo của dòng nhận được ghi đúng từ cha.
    const row2 = w.G.find('Nhiệm vụ 12 tuần', 'Tên nhiệm vụ', 'Của chu kỳ 2');
    expect(w.G.value('Nhiệm vụ 12 tuần', row2, 'Chu kỳ')).toBe('Chu kỳ 2');
    expect(w.G.value('Nhiệm vụ 12 tuần', row2, 'Mã')).toBe(tc('Của chu kỳ 2')!.id);
  });

  it('tên cha không có → từ chối kèm lý do; Lĩnh vực của mục tiêu 12 tuần chọn theo tên', async () => {
    const w = await world();
    await w.run();
    w.tick();
    w.G.addRow('Nhiệm vụ 12 tuần', {
      'Mục tiêu': 'Không có mục tiêu này',
      Loại: 'Theo tuần',
      'Tên nhiệm vụ': 'Mồ côi',
      'Ưu tiên': 'Vừa',
      'Từ tuần': 1,
      'Đến tuần': 2,
    });
    w.G.addRow('Mục tiêu 12 tuần', {
      'Chu kỳ': 'Chu kỳ 1',
      Nhóm: 'Work',
      'Lĩnh vực': 'Sự nghiệp',
      'Tên mục tiêu': 'Mục tiêu mới',
    });
    w.G.addRow('Mục tiêu 12 tuần', {
      'Chu kỳ': 'Chu kỳ 1',
      Nhóm: 'Personal',
      'Lĩnh vực': 'Thể chất',
      'Tên mục tiêu': 'Mục tiêu khác',
    });
    w.G.addRow('Mục tiêu 12 tuần', {
      'Chu kỳ': 'Chu kỳ 1',
      Nhóm: 'Personal',
      'Lĩnh vực': 'Lĩnh vực không có',
      'Tên mục tiêu': 'Mục tiêu lạc lĩnh vực',
    });
    w.tick();
    const r = await w.run();
    expect(r.rejected.map((x) => x.sheet).sort()).toEqual(['Mục tiêu 12 tuần', 'Nhiệm vụ 12 tuần']);
    expect(r.rejected.find((x) => x.sheet === 'Nhiệm vụ 12 tuần')?.error).toContain(
      'không tìm thấy Mục tiêu 12 tuần "Không có mục tiêu này"',
    );
    expect(r.rejected.find((x) => x.sheet === 'Mục tiêu 12 tuần')?.error).toContain(
      'Lĩnh vực không có',
    );
    const note = w.G.value(
      'Nhiệm vụ 12 tuần',
      w.G.find('Nhiệm vụ 12 tuần', 'Tên nhiệm vụ', 'Mồ côi'),
      'Ghi chú đồng bộ',
    );
    expect(String(note)).toContain('không tìm thấy');
    const gl = (n: string) => w.store.all<Rec>('goals').find((x) => x.name === n);
    expect(gl('Mục tiêu mới')?.areaId).toBe('ar2');
    expect(gl('Mục tiêu khác')?.areaId).toBe('ar1');
    expect(gl('Mục tiêu lạc lĩnh vực')).toBeUndefined();
  });

  it('chép dán dòng: bản chép thành bản ghi mới có Mã mới ghi ngay vào dòng chép, bản gốc giữ Mã', async () => {
    const w = await world();
    await w.run();
    w.tick();
    const row = w.G.find('Khối thời gian', 'Mã', 'bl1');
    const vals = w.G.rows('Khối thời gian')[0];
    const heads = w.G.headers('Khối thời gian');
    const copy: Record<string, string | number> = {};
    heads.forEach((h, j) => {
      if (
        !['Xóa', 'Sửa lúc', 'Ghi chú đồng bộ'].includes(h) &&
        vals[j] !== '' &&
        !(vals[j] instanceof Date)
      )
        copy[h] = vals[j] as string | number;
    });
    copy['Tên khối'] = 'Bản chép';
    const at = w.G.addRow('Khối thời gian', copy);
    expect(w.G.value('Khối thời gian', at, 'Mã')).toBe('bl1'); // dán kèm Mã
    w.tick();
    const r = await w.run();
    expect(r.rejected).toEqual([]);
    expect(r.created).toBe(1);
    expect(w.store.all('blocks')).toHaveLength(2);
    expect(get(w.store, 'blocks', 'bl1')?.name).toBe('Strategic');
    const copied = w.store.all<Rec>('blocks').find((x) => x.name === 'Bản chép')!;
    expect(copied.id).not.toBe('bl1');
    expect(w.G.value('Khối thời gian', at, 'Mã')).toBe(copied.id);
    expect(w.G.value('Khối thời gian', row, 'Mã')).toBe('bl1');
    w.tick();
    expect(await w.run()).toMatchObject({ created: 0, fromSheet: 0, changedPhone: 0 });
  });

  it('hai nhiệm vụ tuần cùng tên trong một nhiệm vụ 12 tuần và một tuần: đồng bộ bình thường; Việc ngày chọn trúng tên đó thì bị từ chối vì trùng', async () => {
    const seed = planSeed();
    seed.weekTasks.push({ ...seed.weekTasks[0], id: 'wt2' }); // cùng tên, cùng nhiệm vụ, cùng tuần
    const w = await world(seed);
    const r = await w.run();
    expect(r.rejected).toEqual([]);
    w.tick();
    w.G.edit('Nhiệm vụ tuần', w.G.find('Nhiệm vụ tuần', 'Mã', 'wt2'), 'Mô tả', 'đổi');
    w.G.addRow('Nhiệm vụ tuần', {
      'Nhiệm vụ 12 tuần': 'Chạy buổi sáng',
      Tuần: 2,
      'Tên nhiệm vụ': 'Chạy buổi sáng',
      'Ưu tiên': 'Vừa',
    });
    w.G.addRow('Việc ngày', {
      'Nhiệm vụ tuần': 'Chạy buổi sáng',
      Ngày: '2026-12-20',
      'Bắt đầu': '06:00',
      'Kết thúc': '06:30',
      'Ưu tiên': 'Vừa',
    });
    w.tick();
    const r2 = await w.run();
    expect(get(w.store, 'weekTasks', 'wt2')?.desc).toBe('đổi');
    expect(w.store.all('weekTasks')).toHaveLength(3);
    expect(r2.rejected).toHaveLength(1);
    expect(r2.rejected[0].sheet).toBe('Việc ngày');
    expect(r2.rejected[0].error).toContain('trùng, hãy chọn thêm');
  });

  it('cột Mã ẩn trên mọi trang sửa được; ô tên cha có danh sách thả xuống lấy từ cột tên của trang cha, vẫn cho dán', async () => {
    const w = await world();
    await w.run();
    for (const t of PLAN_TABLES) expect(w.G.isHidden(t.sheet, 'Mã'), t.sheet).toBe(true);
    const rule = w.G.validationRule('Nhiệm vụ 12 tuần', 2, 'Mục tiêu');
    expect(rule).toMatchObject({ range: 'Mục tiêu 12 tuần!F2:F', allowInvalid: true });
    expect(w.G.headers('Mục tiêu 12 tuần')[5]).toBe('Tên mục tiêu');
    // Cột ảo không có danh sách; cột thường (chọn Nhóm) vẫn là danh sách cố định.
    expect(w.G.validationRule('Nhiệm vụ 12 tuần', 2, 'Chu kỳ')).toBeNull();
    expect(w.G.validation('Mục tiêu 12 tuần', 2, 'Nhóm')).toEqual(['Work', 'Personal']);
    expect(w.G.validationRule('Việc ngày', 2, 'Nhiệm vụ tuần')).toMatchObject({
      range: 'Nhiệm vụ tuần!F2:F',
    });
    // Cột tên cha cùng trang (Mục tiêu cha) cũng có danh sách ngay từ lần dựng đầu.
    const self = w.G.validationRule('Mục tiêu trung hạn', 2, 'Mục tiêu cha');
    expect(self).toMatchObject({ allowInvalid: true });
    expect(self?.range).toMatch(/^Mục tiêu trung hạn!/);
  });

  it('FR-DATA-03 Xóa: dòng có Mã vào thùng rác, dòng rơi khỏi Sheet', async () => {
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

  it('FR-STEP-20 trang Việc ngày của Sheet cũ không có cột Các bước: việc ngày vẫn được gộp, steps trong máy giữ nguyên', async () => {
    const w = await world();
    await w.run();
    const before = get(w.store, 'dayTasks', 'dt1')?.steps;
    expect(before).toEqual(['Chạy 3 km']);
    const col = w.G.headers('Việc ngày').indexOf('Các bước');
    expect(col).toBeGreaterThanOrEqual(0);
    for (const g of [w.G.raw('Việc ngày')] as unknown as Record<string, unknown[][]>[])
      for (const k of ['vals', 'forms', 'fmts', 'dvs']) for (const row of g[k]) row?.splice(col, 1);
    expect(w.G.headers('Việc ngày')).not.toContain('Các bước');
    w.tick();
    w.G.edit('Việc ngày', w.G.find('Việc ngày', 'Mã', 'dt1'), 'Đánh giá %', 75);
    w.tick();
    const r = await w.run();
    expect(r.rejected).toEqual([]);
    expect(get(w.store, 'dayTasks', 'dt1')?.percent).toBe(75);
    expect(get(w.store, 'dayTasks', 'dt1')?.steps).toEqual(before);
  });
});
