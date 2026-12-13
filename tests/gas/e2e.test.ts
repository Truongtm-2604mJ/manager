// Đầu-cuối: createSync (app) ↔ transport ↔ bản dựng .gs thật chạy trên Google giả lập.
// Mang các tình huống của ../ct02/tests/plan-sync.test.mjs và sync-safety.test.mjs (trừ trang xem của v1).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { gasFor } from '../../scripts/build-gas';
import { SAMPLE_TABLES } from '../../scripts/gas-sample-tables';
import { exportBackup, parseBackup } from '../../src/core/backup/backup';
import { AppError } from '../../src/core/errors';
import { memoryAdapter } from '../../src/core/storage/memory';
import { createRecordStore, type RecordStore } from '../../src/core/storage/record-store';
import { SYNC_KEYS, type Safety } from '../../src/core/sync/engine';
import { callScript, parseConnection, type FetchFn } from '../../src/core/sync/transport';
import { FAKE_URL, type FakeGoogle } from '../helpers/fake-google';
import { makeWorld, type Rec } from '../helpers/gas-world';

const CODE = gasFor('plan', SAMPLE_TABLES);
const STORES = ['parents', 'children', 'days', 'kinds'];
const BACKUP = {
  format: 'manager-test',
  app: 'test',
  schemaVersion: 1,
  migrations: [],
  stores: STORES,
};
const T0 = '2026-12-01T00:00:00.000Z';

const rec = (id: string, fields: Record<string, unknown>): Rec => ({
  id,
  createdAt: T0,
  updatedAt: T0,
  ...fields,
});

function seed(): Record<string, Rec[]> {
  return {
    parents: [rec('p1', { name: 'A', note: '' }), rec('p2', { name: 'B', note: 'ghi chú B' })],
    children: [
      rec('c1', { parentId: 'p1', title: 'Viết đặc tả', day: '2026-12-10', at: '08:30' }),
      rec('c2', { parentId: 'p2', title: 'Chạy bộ', day: '2026-12-11', at: '' }),
    ],
    days: [rec('2026-12-05', { day: '2026-12-05', body: 'Ngày năm' })],
    kinds: [
      rec('k1', {
        name: 'Mẫu',
        level: 'low',
        done: false,
        count: 2,
        score: 1.5,
        days: [1, 3],
        steps: ['Một', 'Hai'],
        desc: 'Mô tả',
      }),
    ],
  };
}

/** Một Sheet giả lập (bảng mẫu) + các máy nối vào nó. */
function world(local: Record<string, Rec[]> = seed()) {
  return makeWorld(
    {
      code: CODE,
      tables: SAMPLE_TABLES,
      stores: STORES,
      backup: BACKUP,
      views: (st, today) => ({
        'Tổng quan': [
          ['Hôm nay', today],
          ['Số cha', st.all('parents').length],
        ],
      }),
      guide: () => [['Hướng dẫn'], ['Sửa ô rồi đồng bộ; dòng mới để trống Mã.']],
    },
    local,
  );
}

const get = <T = Rec>(store: RecordStore, s: string, id: string) =>
  store.get(s, id, { includeTrashed: true }) as T | undefined;
const field = (store: RecordStore, s: string, id: string, f: string) =>
  (store.get(s, id) as Rec | undefined)?.[f];
const ids = (G: FakeGoogle, sheet: string) => G.rows(sheet).map((r) => String(r[0]));

async function codeOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(AppError);
    return (e as AppError).code;
  }
  throw new Error('expected rejection');
}

/** Máy đồng bộ lần đầu, rồi Sheet có thêm 3 dòng ở trang Ngày và máy nhận. */
async function received() {
  const w = await world();
  await w.run();
  const early = w.store.snapshot();
  w.tick();
  for (const k of [1, 2, 3])
    w.G.addRow('Ngày', { Mã: `2026-12-0${k}`, 'Ngày viết': `2026-12-0${k}`, 'Nội dung': `n${k}` });
  w.tick();
  const r = await w.run();
  expect(r.created).toBe(3);
  return { ...w, early };
}
const mine = (store: RecordStore) =>
  store.all<Rec>('days').filter((d) => /^n\d$/.test(String(d.body)));

afterEach(() => {
  vi.useRealTimers();
});

describe('đầu-cuối: app ↔ Apps Script giả lập', () => {
  it('FR-DATA-02 lần đầu gửi đủ các trang và cột Mã/Xóa/Sửa lúc/Ghi chú đồng bộ', async () => {
    const w = await world();
    const r = await w.run();
    for (const n of ['Cha', 'Con', 'Ngày', 'Loại', 'Tổng quan', 'Hướng dẫn', '_Sao lưu']) {
      expect(w.G.sh(n), n).toBeTruthy();
    }
    expect(w.G.headers('Con')).toEqual([
      'Mã',
      'Cha',
      'Tiêu đề',
      'Ngày',
      'Giờ',
      'Xóa',
      'Sửa lúc',
      'Ghi chú đồng bộ',
    ]);
    expect(w.G.rows('Con')).toHaveLength(2);
    expect(w.G.value('Con', w.G.find('Con', 'Mã', 'c1'), 'Cha')).toBe('A');
    expect(r.toSheet).toBe(6);
    expect(r.fromSheet + r.rejected.length).toBe(0);
    expect((await w.sync.status()).dirty).toBe(false);
    expect(await w.kv.get(SYNC_KEYS.base)).toBeTruthy();
    expect(w.G.raw('_Sao lưu').hidden).toBe(true);
    expect(w.G.raw('Tổng quan').vals[1]).toEqual(['Số cha', 2]);
  });

  it('đồng bộ lần hai không đổi gì → skipped, không gửi snapshot', async () => {
    const w = await world();
    await w.run();
    const r = await w.run();
    expect(r.skipped).toBe(true);
    expect(r.changedPhone + r.fromSheet + r.created).toBe(0);
    expect(w.snaps()).toHaveLength(2);
  });

  it('FR-DATA-03 Sheet sửa, máy không sửa → máy nhận', async () => {
    const w = await world();
    await w.run();
    w.tick();
    w.G.edit('Cha', w.G.find('Cha', 'Mã', 'p1'), 'Tên', 'A mới');
    w.tick();
    const r = await w.run();
    expect(r.fromSheet).toBe(1);
    expect(field(w.store, 'parents', 'p1', 'name')).toBe('A mới');
    expect(w.G.value('Con', w.G.find('Con', 'Mã', 'c1'), 'Cha')).toBe('A mới');
  });

  it('FR-DATA-03 máy sửa, Sheet không sửa → Sheet nhận; tên cha ở trang con cập nhật theo', async () => {
    const w = await world();
    await w.run();
    w.tick();
    await w.store.put<Rec>('parents', { ...get(w.store, 'parents', 'p1')!, name: 'A (đổi tên)' });
    await w.run();
    expect(w.G.find('Cha', 'Tên', 'A (đổi tên)')).toBeGreaterThan(0);
    expect(w.G.value('Con', w.G.find('Con', 'Mã', 'c1'), 'Cha')).toBe('A (đổi tên)');
  });

  it('FR-DATA-03 cả hai sửa → bên sửa sau thắng (máy sửa sau)', async () => {
    const w = await world();
    await w.run();
    w.tick();
    w.G.edit('Cha', w.G.find('Cha', 'Mã', 'p1'), 'Ghi chú', 'Sheet sửa trước');
    w.tick();
    await w.store.put<Rec>('parents', { ...get(w.store, 'parents', 'p1')!, note: 'Máy sửa sau' });
    w.tick();
    const r = await w.run();
    expect(r.overwrittenSheet).toBe(1);
    expect(field(w.store, 'parents', 'p1', 'note')).toBe('Máy sửa sau');
    expect(w.G.value('Cha', w.G.find('Cha', 'Mã', 'p1'), 'Ghi chú')).toBe('Máy sửa sau');
  });

  it('FR-DATA-03 cả hai sửa → bên sửa sau thắng (Sheet sửa sau, theo Sửa lúc)', async () => {
    const w = await world();
    await w.run();
    w.tick();
    await w.store.put<Rec>('parents', { ...get(w.store, 'parents', 'p1')!, note: 'Máy sửa trước' });
    w.tick();
    w.G.edit('Cha', w.G.find('Cha', 'Mã', 'p1'), 'Ghi chú', 'Sheet sửa sau');
    w.tick(60_000);
    const r = await w.run();
    expect(r.overwrittenPhone).toBe(1);
    expect(field(w.store, 'parents', 'p1', 'note')).toBe('Sheet sửa sau');
  });

  for (const mark of ['x', 'Xóa', 'có', ' TRUE ']) {
    it(`FR-DATA-03 đánh "${mark}" ở cột Xóa → máy chuyển vào thùng rác, dòng rơi khỏi Sheet`, async () => {
      const w = await world();
      await w.run();
      w.tick();
      w.G.edit('Con', w.G.find('Con', 'Mã', 'c2'), 'Xóa', mark);
      const r = await w.run();
      expect(r.deleted).toBe(1);
      expect(w.store.get('children', 'c2')).toBeUndefined();
      expect(get(w.store, 'children', 'c2')?.deletedAt).toBeTruthy();
      expect(w.G.find('Con', 'Mã', 'c2')).toBe(-1);
      expect(ids(w.G, 'Con')).toEqual(['c1']);
    });
  }

  it('FR-DATA-03 máy xóa → dòng bị bỏ khỏi Sheet', async () => {
    const w = await world();
    await w.run();
    w.tick();
    await w.store.trash('children', 'c1');
    await w.run();
    expect(w.G.find('Con', 'Mã', 'c1')).toBe(-1);
    expect(ids(w.G, 'Con')).toEqual(['c2']);
  });

  it('NFR-REL-01 xóa hẳn dòng trên Sheet bằng tay → máy ghi lại', async () => {
    const w = await world();
    await w.run();
    w.G.deleteRow('Cha', w.G.find('Cha', 'Mã', 'p1'));
    expect(w.G.find('Cha', 'Mã', 'p1')).toBe(-1);
    await w.run();
    expect(w.store.get('parents', 'p1')).toBeTruthy();
    expect(ids(w.G, 'Cha').sort()).toEqual(['p1', 'p2']);
  });

  it('FR-DATA-03 kéo sắp xếp lại và xóa tay dòng → không mất bản ghi, không sinh dòng trùng', async () => {
    const w = await world();
    await w.run();
    w.G.reverseRows('Con');
    w.G.reverseRows('Cha');
    let r = await w.run();
    expect(r.changedPhone + r.created + r.deleted + r.fromSheet).toBe(0);
    expect(ids(w.G, 'Con')).toEqual(['c2', 'c1']); // thứ tự người dùng sắp được giữ nguyên
    expect(ids(w.G, 'Cha')).toEqual(['p2', 'p1']);
    w.G.deleteRow('Con', w.G.find('Con', 'Mã', 'c2'));
    r = await w.run();
    expect(r.changedPhone + r.created + r.deleted).toBe(0);
    expect(ids(w.G, 'Con')).toEqual(['c1', 'c2']); // dòng bị xóa tay được ghi lại ở cuối
    expect(w.store.all('children')).toHaveLength(2);
  });

  it('dòng sai → giữ trên Sheet, Ghi chú đồng bộ có lý do; sửa lại đúng thì được nhận và hết ghi chú', async () => {
    const w = await world();
    await w.run();
    w.tick();
    w.G.edit('Con', w.G.find('Con', 'Mã', 'c1'), 'Giờ', '25:99');
    const r = await w.run();
    expect(r.rejected).toHaveLength(1);
    const at = () => w.G.find('Con', 'Mã', 'c1');
    expect(String(w.G.value('Con', at(), 'Ghi chú đồng bộ'))).toContain('Giờ');
    expect(w.G.value('Con', at(), 'Giờ')).toBe('25:99');
    expect(field(w.store, 'children', 'c1', 'at')).toBe('08:30');
    expect(ids(w.G, 'Con').filter((x) => x === 'c1')).toHaveLength(1);
    w.tick();
    w.G.edit('Con', at(), 'Giờ', '9:15');
    const r2 = await w.run();
    expect(r2.rejected).toHaveLength(0);
    expect(field(w.store, 'children', 'c1', 'at')).toBe('09:15');
    expect(w.G.value('Con', at(), 'Ghi chú đồng bộ')).toBe('');
  });

  it('trang thiếu cột bắt buộc → bỏ qua cả trang, không ghi đè', async () => {
    const w = await world();
    await w.run();
    w.G.edit('Cha', 1, 'Tên', 'Tên khác');
    w.G.edit('Cha', w.G.find('Cha', 'Mã', 'p1'), 3, 'sửa ở trang hỏng');
    const r = await w.run();
    expect(r.ignoredSheets).toEqual(['Cha']);
    expect(w.store.all('parents')).toHaveLength(2);
    expect(field(w.store, 'parents', 'p1', 'note')).toBe('');
    expect(w.G.headers('Cha')[1]).toBe('Tên khác');
    expect(w.G.value('Cha', w.G.find('Cha', 'Mã', 'p1'), 3)).toBe('sửa ở trang hỏng');
  });

  it('NFR-REL-01 máy mới chưa có mốc → Sheet thắng, không xóa gì trên Sheet', async () => {
    const w = await world();
    await w.run();
    const copy = w.store.snapshot().stores as Record<string, Rec[]>;
    w.tick();
    w.G.edit('Cha', w.G.find('Cha', 'Mã', 'p1'), 'Tên', 'Tên trên Sheet');
    w.tick();
    const b = await w.device(copy);
    await b.store.trash('children', 'c2'); // máy B đã xóa, nhưng chưa có mốc: không được xóa trên Sheet
    w.tick();
    await b.run();
    expect(field(b.store, 'parents', 'p1', 'name')).toBe('Tên trên Sheet');
    expect(ids(w.G, 'Con').sort()).toEqual(['c1', 'c2']);
    expect(b.store.get('children', 'c2')).toBeTruthy();
  });

  it('danh sách chọn đúng cột (enum, bool), cột khác không có', async () => {
    const w = await world();
    await w.run();
    expect(w.G.validation('Loại', 2, 'Mức')).toEqual(['Thấp', 'Cao']);
    expect(w.G.validation('Loại', 2, 'Xong')).toEqual(['Có']);
    expect(w.G.validation('Loại', 2, 'Tên')).toBeNull();
    expect(w.G.validation('Cha', 2, 'Tên')).toBeNull();
  });

  it('cột Mã ẩn sau mỗi snapshot (cả khi người dùng bỏ ẩn); ô cha chọn theo tên có danh sách thả xuống từ cột tên trang cha, cho dán', async () => {
    const w = await world();
    await w.run();
    for (const n of ['Cha', 'Con', 'Ngày', 'Loại']) expect(w.G.isHidden(n, 'Mã'), n).toBe(true);
    const rule = w.G.validationRule('Con', 2, 'Cha');
    expect(rule).toMatchObject({ range: 'Cha!B2:B', allowInvalid: true, list: [] });
    expect(w.G.validationRule('Con', 2, 'Tiêu đề')).toBeNull();
    // Người dùng bỏ ẩn rồi máy sửa: lần ghi sau ẩn lại.
    w.G.raw('Cha').hiddenCols.clear();
    w.tick();
    await w.store.put<Rec>('parents', { ...get(w.store, 'parents', 'p1')!, note: 'đổi' });
    await w.run();
    expect(w.G.isHidden('Cha', 'Mã')).toBe(true);
  });

  it('chép dán dòng (cùng Mã): dòng chép thành bản ghi mới, Mã mới ghi vào đúng dòng chép; gốc giữ Mã', async () => {
    const w = await world();
    await w.run();
    w.tick();
    const at = w.G.addRow('Con', { Mã: 'c1', Cha: 'A', 'Tiêu đề': 'Bản chép', Giờ: '08:30' });
    w.tick();
    const r = await w.run();
    expect(r.rejected).toEqual([]);
    expect(r.created).toBe(1);
    const copy = w.store.all<Rec>('children').find((x) => x.title === 'Bản chép')!;
    expect(copy.id).not.toBe('c1');
    expect(copy.parentId).toBe('p1');
    expect(field(w.store, 'children', 'c1', 'title')).toBe('Viết đặc tả');
    expect(w.G.value('Con', at, 'Mã')).toBe(copy.id);
    expect(w.G.value('Con', w.G.find('Con', 'Tiêu đề', 'Viết đặc tả'), 'Mã')).toBe('c1');
    expect(ids(w.G, 'Con').sort()).toEqual(['c1', 'c2', copy.id].sort());
    w.tick();
    expect(await w.run()).toMatchObject({ created: 0, fromSheet: 0, changedPhone: 0 });
  });

  it('bản chép nằm trước dòng gốc: dòng gốc vẫn giữ Mã (dòng giống bản ghi), Mã mới vào dòng chép', async () => {
    const w = await world();
    await w.run();
    w.tick();
    // Chèn bản chép lên trên dòng c1 bằng cách đảo thứ tự dòng rồi thêm dòng chép ở cuối (đứng sau dòng gốc c1 nay ở cuối).
    w.G.reverseRows('Con'); // c2, c1
    const at = w.G.addRow('Con', { Mã: 'c2', Cha: 'B', 'Tiêu đề': 'Chép của c2' });
    w.G.reverseRows('Con'); // c1, c2, chép -> chép, c2, c1
    w.tick();
    const r = await w.run();
    expect(r.rejected).toEqual([]);
    expect(field(w.store, 'children', 'c2', 'title')).toBe('Chạy bộ');
    const copy = w.store.all<Rec>('children').find((x) => x.title === 'Chép của c2')!;
    expect(copy.id).not.toBe('c2');
    expect(w.G.value('Con', w.G.find('Con', 'Tiêu đề', 'Chạy bộ'), 'Mã')).toBe('c2');
    expect(w.G.value('Con', w.G.find('Con', 'Tiêu đề', 'Chép của c2'), 'Mã')).toBe(copy.id);
    expect(at).toBeGreaterThan(0);
  });

  it('sửa ô số/văn bản/chọn ở Sheet về máy; Sửa lúc được xóa sau đồng bộ', async () => {
    const w = await world();
    await w.run();
    w.tick();
    const at = w.G.find('Loại', 'Mã', 'k1');
    w.G.edit('Loại', at, 'Số lần', 7);
    w.G.edit('Loại', at, 'Điểm', '2.75');
    w.G.edit('Loại', at, 'Mức', 'Cao');
    w.G.edit('Loại', at, 'Xong', 'Có');
    w.G.edit('Loại', at, 'Thứ', 'T7 CN');
    w.G.edit('Loại', at, 'Các bước', 'Một\nHai\nBa');
    expect(w.G.value('Loại', at, 'Sửa lúc')).not.toBe('');
    const r = await w.run();
    expect(r.fromSheet).toBe(1);
    expect(w.store.get('kinds', 'k1')).toMatchObject({
      count: 7,
      score: 2.75,
      level: 'high',
      done: true,
      days: [6, 7],
      steps: ['Một', 'Hai', 'Ba'],
    });
    expect(w.G.value('Loại', w.G.find('Loại', 'Mã', 'k1'), 'Sửa lúc')).toBe('');
    expect((await w.run()).skipped).toBe(true);
  });

  it('ô ngày người dùng gõ thành ngày thật vẫn về máy đúng; số ngoài khoảng bị từ chối', async () => {
    const w = await world();
    await w.run();
    w.tick();
    w.G.edit('Con', w.G.find('Con', 'Mã', 'c1'), 'Ngày', '2026-12-24');
    expect(w.G.value('Con', w.G.find('Con', 'Mã', 'c1'), 'Ngày')).toBeInstanceOf(Date);
    w.G.edit('Loại', w.G.find('Loại', 'Mã', 'k1'), 'Số lần', 500);
    const r = await w.run();
    expect(field(w.store, 'children', 'c1', 'day')).toBe('2026-12-24');
    expect(r.rejected).toEqual([expect.objectContaining({ sheet: 'Loại' })]);
    expect(field(w.store, 'kinds', 'k1', 'count')).toBe(2);
  });

  it('dòng mới trong Sheet: tạo bản ghi, điền mã; dòng con mới tham chiếu cha mới theo tên', async () => {
    const w = await world();
    await w.run();
    w.tick();
    w.G.addRow('Cha', { Tên: 'Cha mới', 'Ghi chú': 'gõ tay' });
    w.G.addRow('Con', {
      Cha: 'Cha mới',
      'Tiêu đề': 'Việc của cha mới',
      Ngày: '2026-12-20',
      Giờ: '6:05',
    });
    const r = await w.run();
    expect(r.created).toBe(2);
    expect(r.rejected).toEqual([]);
    const p = w.store.all<Rec>('parents').find((x) => x.name === 'Cha mới')!;
    const c = w.store.all<Rec>('children').find((x) => x.title === 'Việc của cha mới')!;
    expect(c).toMatchObject({ parentId: p.id, day: '2026-12-20', at: '06:05' });
    expect(w.G.value('Cha', w.G.find('Cha', 'Tên', 'Cha mới'), 'Mã')).toBe(p.id);
    expect(w.G.value('Con', w.G.find('Con', 'Tiêu đề', 'Việc của cha mới'), 'Mã')).toBe(c.id);
    expect((await w.run()).created).toBe(0);
  });

  it('trang có idFrom: dòng mới lấy mã từ ngày (cả dd/mm/yyyy); thiếu ngày bị từ chối', async () => {
    const w = await world();
    await w.run();
    w.tick();
    w.G.addRow('Ngày', { 'Ngày viết': '2026-12-04', 'Nội dung': 'Viết bù' });
    w.G.addRow('Ngày', { 'Ngày viết': '03/12/2026', 'Nội dung': 'Ngày kiểu Việt' });
    w.G.addRow('Ngày', { 'Nội dung': 'Không có ngày' });
    const r = await w.run();
    expect(r.created).toBe(2);
    expect(r.rejected).toHaveLength(1);
    expect(field(w.store, 'days', '2026-12-04', 'body')).toBe('Viết bù');
    expect(w.G.value('Ngày', w.G.find('Ngày', 'Mã', '2026-12-04'), 'Mã')).toBe('2026-12-04');
    const bad = w.G.find('Ngày', 'Nội dung', 'Không có ngày');
    expect(String(w.G.value('Ngày', bad, 'Ghi chú đồng bộ'))).not.toBe('');
    expect(field(w.store, 'days', '2026-12-03', 'body')).toBe('Ngày kiểu Việt');
    expect(w.store.all('days')).toHaveLength(3);
  });

  it('mục cha đổi tên ở máy, dòng con sửa ở Sheet vẫn được nhận', async () => {
    const w = await world();
    await w.run();
    w.tick();
    w.G.edit('Con', w.G.find('Con', 'Mã', 'c1'), 'Tiêu đề', 'Tiêu đề mới từ Sheet');
    await w.store.put<Rec>('parents', { ...get(w.store, 'parents', 'p1')!, name: 'A (đổi tên)' });
    w.tick();
    const r = await w.run();
    expect(r.rejected).toHaveLength(0);
    expect(w.store.get('children', 'c1')).toMatchObject({
      parentId: 'p1',
      title: 'Tiêu đề mới từ Sheet',
    });
    expect(w.G.value('Con', w.G.find('Con', 'Mã', 'c1'), 'Cha')).toBe('A (đổi tên)');
  });

  it('Sheet bị sửa giữa lúc đồng bộ: script báo conflict, app làm lại và nhận bản sửa, không ghi đè', async () => {
    const w = await world();
    await w.run();
    w.tick();
    await w.store.put<Rec>('days', { ...get(w.store, 'days', '2026-12-05')!, body: 'máy sửa' });
    let injected = 0;
    w.hooks.before = (req) => {
      if (req.action === 'snapshot' && injected++ === 0) {
        w.G.edit('Cha', w.G.find('Cha', 'Mã', 'p2'), 'Ghi chú', 'sửa giữa chừng');
      }
    };
    w.tick();
    await w.run();
    expect(w.snaps()).toHaveLength(4); // lần đầu (gói không kèm bản sao lưu → need_backup, gửi lại), lần bị conflict, lần làm lại
    expect(w.G.value('Cha', w.G.find('Cha', 'Mã', 'p2'), 'Ghi chú')).toBe('sửa giữa chừng');
    expect(field(w.store, 'parents', 'p2', 'note')).toBe('sửa giữa chừng');
    expect(w.G.value('Ngày', 2, 'Nội dung')).toBe('máy sửa');
  });

  it('FR-DATA-06 hoàn tác lần nhận: máy về như cũ; Sheet giữ bản sửa, lần sau nhận lại', async () => {
    const w = await world();
    await w.run();
    w.tick();
    w.G.edit('Cha', w.G.find('Cha', 'Mã', 'p1'), 'Ghi chú', 'sửa nhầm');
    w.tick();
    await w.run();
    expect(field(w.store, 'parents', 'p1', 'note')).toBe('sửa nhầm');
    await w.sync.undoLastSync();
    expect(field(w.store, 'parents', 'p1', 'note')).toBe('');
    w.tick();
    await w.run();
    expect(w.G.value('Cha', w.G.find('Cha', 'Mã', 'p1'), 'Ghi chú')).toBe('sửa nhầm');
    expect(field(w.store, 'parents', 'p1', 'note')).toBe('sửa nhầm');
  });

  it('FR-DATA-02 máy mới trống kéo đủ dữ liệu từ Sheet, giữ nguyên mã', async () => {
    const w = await world();
    await w.run();
    const b = await w.device();
    await b.run();
    for (const s of STORES) {
      expect(
        b.store
          .all(s)
          .map((r) => r.id)
          .sort(),
      ).toEqual(
        w.store
          .all(s)
          .map((r) => r.id)
          .sort(),
      );
    }
    expect(b.store.get('kinds', 'k1')).toMatchObject({
      days: [1, 3],
      steps: ['Một', 'Hai'],
      score: 1.5,
    });
    expect(b.store.get('children', 'c1')).toMatchObject({
      parentId: 'p1',
      day: '2026-12-10',
      at: '08:30',
    });
  });

  it('NFR-SEC-02 kết nối: mã trong hộp thoại đúng dạng app nhận; ping đúng khóa; sai khóa bị từ chối', async () => {
    const w = await world();
    w.G.answers.push(FAKE_URL);
    w.G.call('showConnection');
    const m = /https:\/\/script\.google\.com\/[^\s#<]+\/exec#[A-Za-z0-9_-]+/.exec(
      w.G.dialogs[0].html,
    );
    const conn = parseConnection(m![0])!;
    expect(conn).toEqual({ url: FAKE_URL, key: w.conn.key });
    expect(parseConnection('https://evil.example/exec#' + w.conn.key)).toBeNull();
    const fetch: FetchFn = async (_u, init) => {
      const out = await w.G.post(init.body);
      return { ok: true, status: 200, text: async () => JSON.stringify(out) };
    };
    expect(await callScript(conn, { action: 'ping' }, { fetch })).toMatchObject({ ok: true });
    expect(
      await codeOf(callScript({ ...conn, key: 'z'.repeat(32) }, { action: 'ping' }, { fetch })),
    ).toBe('sync.auth');
  });

  it('FR-DATA-08 bản sao lưu dài chia nhiều phần, trang ẩn; khôi phục về máy trống đủ dữ liệu', async () => {
    const data = seed();
    data.parents[0].note = '=HYPERLINK("x")';
    for (let i = 1; i <= 60; i++) {
      const d = `2027-01-${String((i % 28) + 1).padStart(2, '0')}`;
      data.days.push(rec(`${d}-${i}`, { day: d, body: 'x'.repeat(2000) + i }));
    }
    const w = await world(data);
    await w.run();
    expect(Number(w.G.value('_Sao lưu', 2, 3))).toBeGreaterThan(1);
    expect(w.G.raw('_Sao lưu').hidden).toBe(true);
    const b = await w.device();
    await b.sync.restoreFromSheet(w.conn);
    expect(b.store.all('days')).toHaveLength(61);
    expect(field(b.store, 'parents', 'p1', 'note')).toBe('=HYPERLINK("x")');
    expect(w.G.value('Cha', w.G.find('Cha', 'Mã', 'p1'), 'Ghi chú')).toBe('=HYPERLINK("x")');
    w.G.sheets.delete('_Sao lưu');
    expect(await codeOf((await w.device()).sync.restoreFromSheet(w.conn))).toBe('sync.no_backup');
  });

  it('FR-DATA-05 mất mạng: báo lỗi, giữ cờ cần đồng bộ', async () => {
    const w = await world();
    await w.sync.markDirty();
    w.hooks.before = () => {
      throw new Error('mất mạng');
    };
    expect(await codeOf(w.run())).toBe('sync.network');
    const st = await w.sync.status();
    expect(st.dirty).toBe(true);
    expect(st.lastError?.message).toContain('mất mạng');
    w.hooks.before = undefined;
    await w.run();
    expect(await w.sync.status()).toMatchObject({ dirty: false });
  });

  it('Sheet đang bận: tự thử lại sau 7 giây; bận mãi thì báo lỗi và giữ cờ', async () => {
    const w = await world();
    await w.sync.markDirty();
    w.G.state.busy = 2;
    await w.run();
    expect(w.sleeps).toEqual([7000, 7000]);
    expect((await w.sync.status()).dirty).toBe(false);
    const w2 = await world();
    await w2.sync.markDirty();
    w2.G.state.busy = 99;
    expect(await codeOf(w2.run())).toBe('sync.busy');
    expect((await w2.sync.status()).dirty).toBe(true);
  });

  it('Google không trả lời: hết 100 giây chờ, giữ cờ; sau đó đồng bộ lại bình thường', async () => {
    const w = await world();
    await w.sync.markDirty();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    w.hooks.before = () => new Promise(() => {});
    const p = codeOf(w.run());
    await vi.advanceTimersByTimeAsync(100_000);
    expect(await p).toBe('sync.timeout');
    vi.useRealTimers();
    expect((await w.sync.status()).dirty).toBe(true);
    w.hooks.before = undefined;
    await w.run();
    const st = await w.sync.status();
    expect(st.dirty).toBe(false);
    expect(st.lastError).toBeUndefined();
  });

  it('không có gì đổi: chỉ hỏi digest, không gửi lại; sang ngày mới thì cập nhật trang xem', async () => {
    const w = await world();
    expect((await w.run()).skipped).toBeFalsy();
    expect((await w.run()).skipped).toBe(true);
    expect(w.sent.at(-1)?.action).toBe('digest');
    await w.store.put<Rec>('days', {
      ...get(w.store, 'days', '2026-12-05')!,
      body: 'đổi trên máy',
    });
    expect((await w.run()).skipped).toBeFalsy();
    expect(w.snaps()).toHaveLength(3);
    w.tick();
    w.G.addRow('Ngày', { 'Ngày viết': '2026-12-06', 'Nội dung': 'sửa trên Sheet' });
    const r4 = await w.run();
    expect(r4.changedPhone).toBeGreaterThan(0);
    expect((await w.run()).skipped).toBe(true);
    const before = w.G.raw('Tổng quan').vals[0][1];
    w.tick(24 * 3600 * 1000);
    expect((await w.run()).skipped).toBeFalsy();
    expect(w.G.raw('Tổng quan').vals[0][1]).not.toBe(before);
  });

  it('gói gửi đi được nén gzip và script giải được', async () => {
    const w = await world();
    let gz = 0;
    const orig = w.G.decode.bind(w.G);
    w.G.decode = (body: string) => {
      if ('gz' in JSON.parse(body)) gz++;
      return orig(body);
    };
    await w.run();
    expect(gz).toBeGreaterThan(0);
    expect(ids(w.G, 'Cha')).toEqual(['p1', 'p2']);
  });

  it("DAT-04 nội dung có =, +, -, @, ' ở đầu lên Sheet (kèm dấu ' đầu) là chữ, về máy nguyên văn, lần hai không đổi", async () => {
    const data = seed();
    data.days[0].body = '=công thức\nDòng hai có "ngoặc"';
    data.parents[0].note = '+84 912 345';
    data.parents[1].note = '-5';
    data.kinds[0].desc = '@mention';
    data.kinds[0].steps = ['- việc 1', "'trích"];
    data.children[0].title = "'quoted";
    const w = await world(data);
    const r1 = await w.run();
    expect(r1.rejected).toHaveLength(0);
    expect(w.G.value('Ngày', 2, 'Nội dung')).toBe('=công thức\nDòng hai có "ngoặc"');
    expect(w.G.value('Cha', w.G.find('Cha', 'Mã', 'p2'), 'Ghi chú')).toBe('-5');
    expect(w.G.value('Con', w.G.find('Con', 'Mã', 'c1'), 'Tiêu đề')).toBe("'quoted");
    expect(w.G.value('Loại', 2, 'Các bước')).toBe("- việc 1\n'trích");
    const r2 = await w.run();
    expect(r2.skipped).toBe(true);
    const r3 = await w.run({ manual: true });
    expect(r3.changedPhone + r3.fromSheet).toBe(0);
    const b = await w.device();
    await b.run();
    expect(field(b.store, 'days', '2026-12-05', 'body')).toBe('=công thức\nDòng hai có "ngoặc"');
    expect(field(b.store, 'parents', 'p1', 'note')).toBe('+84 912 345');
    expect(field(b.store, 'kinds', 'k1', 'desc')).toBe('@mention');
    expect(field(b.store, 'kinds', 'k1', 'steps')).toEqual(['- việc 1', "'trích"]);
    expect(field(b.store, 'children', 'c1', 'title')).toBe("'quoted");
  });

  it('I1 cột người dùng tự thêm trên Sheet không mất qua các lần đồng bộ, đi theo bản ghi', async () => {
    const w = await world();
    await w.run();
    w.tick();
    w.G.edit('Cha', 1, 8, 'Riêng của tôi');
    w.G.edit('Cha', w.G.find('Cha', 'Mã', 'p2'), 8, 'ghi tay cho B');
    w.tick();
    await w.store.put<Rec>('parents', { id: 'p0', name: '0 đứng đầu', note: '' });
    w.G.edit('Cha', w.G.find('Cha', 'Mã', 'p1'), 'Ghi chú', 'Sheet sửa');
    w.tick();
    const r = await w.run();
    expect(r.ignoredSheets).toEqual([]);
    expect(field(w.store, 'parents', 'p1', 'note')).toBe('Sheet sửa');
    expect(ids(w.G, 'Cha')).toEqual(['p1', 'p2', 'p0']); // bản ghi mới thêm ở cuối
    expect(w.G.value('Cha', w.G.find('Cha', 'Mã', 'p2'), 'Riêng của tôi')).toBe('ghi tay cho B');
    await w.store.put<Rec>('parents', { ...get(w.store, 'parents', 'p2')!, name: 'B mới' });
    await w.run();
    expect(w.G.value('Cha', w.G.find('Cha', 'Mã', 'p2'), 'Riêng của tôi')).toBe('ghi tay cho B');
    expect(w.store.all('parents')).toHaveLength(3);
  });

  it('bản chép có dấu Xóa nằm TRƯỚC dòng giữ Mã: bản chép bị xóa, mọi ghi vào đúng dòng giữ Mã, cột người dùng không lệch', async () => {
    const w = await world();
    await w.run();
    w.tick();
    const userCol = w.G.headers('Con').length + 1;
    w.G.edit('Con', 1, userCol, 'Riêng');
    w.G.edit('Con', w.G.find('Con', 'Mã', 'c1'), userCol, 'ghi của c1');
    w.G.edit('Con', w.G.find('Con', 'Mã', 'c2'), userCol, 'ghi của c2');
    const at = w.G.addRow('Con', { Mã: 'c1', Cha: 'A', 'Tiêu đề': 'Bản chép', Xóa: 'x' });
    w.G.edit('Con', at, userCol, 'ghi của bản chép');
    w.G.reverseRows('Con'); // bản chép, c2, c1
    expect(w.G.value('Con', 2, 'Tiêu đề')).toBe('Bản chép');
    w.tick();
    await w.store.put<Rec>('children', { ...get(w.store, 'children', 'c1')!, title: 'Máy đổi' });
    const r = await w.run();
    expect(r.rejected).toEqual([]);
    expect(r.created).toBe(0);
    expect(w.store.all('children')).toHaveLength(2);
    expect(field(w.store, 'children', 'c1', 'title')).toBe('Máy đổi');
    expect(ids(w.G, 'Con')).toEqual(['c2', 'c1']);
    const r1 = w.G.find('Con', 'Mã', 'c1');
    expect(w.G.value('Con', r1, 'Tiêu đề')).toBe('Máy đổi');
    expect(w.G.value('Con', r1, 'Riêng')).toBe('ghi của c1');
    expect(w.G.value('Con', w.G.find('Con', 'Mã', 'c2'), 'Riêng')).toBe('ghi của c2');
    w.tick();
    expect(await w.run()).toMatchObject({ created: 0, fromSheet: 0, changedPhone: 0 });
  });

  it('dòng giữ Mã sửa sai kèm bản chép có dấu Xóa: dòng giữ Mã ở yên cùng ghi chú và cột người dùng, bản chép bị xóa, lần sau ổn định', async () => {
    const w = await world();
    await w.run();
    w.tick();
    const userCol = w.G.headers('Con').length + 1;
    w.G.edit('Con', 1, userCol, 'Riêng');
    w.G.edit('Con', w.G.find('Con', 'Mã', 'c1'), userCol, 'ghi của c1');
    const at = w.G.addRow('Con', { Mã: 'c1', Cha: 'A', 'Tiêu đề': 'Bản chép', Xóa: 'x' });
    w.G.edit('Con', at, userCol, 'ghi của bản chép');
    // Sửa sai ở dòng c1 (dòng đầu theo thứ tự Sheet nên giữ Mã); bản chép đứng sau.
    w.G.edit('Con', w.G.find('Con', 'Mã', 'c1'), 'Ngày', 'không phải ngày');
    w.tick();
    const r = await w.run();
    expect(r.rejected).toHaveLength(1);
    expect(r.created).toBe(0);
    expect(ids(w.G, 'Con')).toEqual(['c1', 'c2']);
    const r1 = w.G.find('Con', 'Mã', 'c1');
    expect(w.G.value('Con', r1, 'Riêng')).toBe('ghi của c1');
    expect(w.G.value('Con', r1, 'Tiêu đề')).toBe('Viết đặc tả');
    expect(String(w.G.value('Con', r1, 'Ghi chú đồng bộ'))).toContain('Ngày');
    expect(w.G.rows('Con').some((x) => x.includes('ghi của bản chép'))).toBe(false);
    w.tick();
    const r2 = await w.run();
    expect(r2).toMatchObject({ created: 0, fromSheet: 0, changedPhone: 0 });
    expect(ids(w.G, 'Con')).toEqual(['c1', 'c2']);
    expect(w.G.value('Con', w.G.find('Con', 'Mã', 'c1'), 'Riêng')).toBe('ghi của c1');
  });

  it("N1 công thức và chữ '007 ở cột người dùng thêm không bị đóng băng hay đổi kiểu qua các lần đồng bộ", async () => {
    const w = await world();
    await w.run();
    w.tick();
    w.G.edit('Cha', 1, 8, 'Phụ');
    const r1 = w.G.find('Cha', 'Mã', 'p1');
    const r2 = w.G.find('Cha', 'Mã', 'p2');
    w.G.edit('Cha', r1, 8, `=LEN(B${r1})`);
    w.G.edit('Cha', r2, 8, "'007");
    w.G.edit('Cha', r2, 'Ghi chú', 'Sheet sửa'); // buộc pull thật
    w.tick();
    await w.run();
    expect(field(w.store, 'parents', 'p2', 'note')).toBe('Sheet sửa');
    expect(w.G.formula('Cha', w.G.find('Cha', 'Mã', 'p1'), 8)).toBe(`=LEN(B${r1})`);
    w.tick();
    await w.store.put<Rec>('parents', { id: 'p0', name: '0 đứng đầu', note: '' });
    await w.run();
    const n1 = w.G.find('Cha', 'Mã', 'p1');
    expect(n1).toBe(r1); // không dòng nào dời: bản ghi mới ở cuối
    expect(w.G.formula('Cha', n1, 8)).toBe(`=LEN(B${r1})`);
    // Máy xóa p1: cả dòng đi, chữ của p2 vẫn cùng dòng với p2.
    await w.store.trash('parents', 'p1');
    await w.run();
    expect(w.G.find('Cha', 'Mã', 'p1')).toBe(-1);
    expect(w.G.value('Cha', w.G.find('Cha', 'Mã', 'p2'), 8)).toBe('007');
    expect(w.store.all('parents')).toHaveLength(2);
  });

  it('DAT-04 2026-11, 0012, 1 ở cột chữ: ghi, đọc lại hai lần, lần hai không có thay đổi', async () => {
    const data = seed();
    data.parents = [
      rec('2026-11', { name: '2026-11', note: '0012' }),
      rec('0012', { name: '0012', note: '1' }),
      rec('1', { name: '1', note: '2026-11' }),
    ];
    data.children = [rec('c1', { parentId: '0012', title: '1', day: '', at: '' })];
    const w = await world(data);
    await w.run();
    expect(w.G.format('Cha', 2, 'Mã')).toBe('@');
    const r1 = await w.run(); // đọc lại lần một
    const r2 = await w.run({ manual: true }); // đọc lại lần hai
    for (const r of [r1, r2]) {
      expect(r.changedPhone + r.fromSheet + r.created + r.deleted + r.rejected.length).toBe(0);
    }
    expect(r2.skipped).toBe(true);
    const b = await w.device();
    await b.run();
    expect(
      b.store
        .all<Rec>('parents')
        .map((p) => [p.id, p.name, p.note])
        .sort(),
    ).toEqual([
      ['0012', '0012', '1'],
      ['1', '1', '2026-11'],
      ['2026-11', '2026-11', '0012'],
    ]);
    expect(b.store.get('children', 'c1')).toMatchObject({ parentId: '0012', title: '1' });
    const r3 = await b.run();
    expect(r3.skipped).toBe(true);
  });

  it('thùng rác không lên Sheet nhưng nằm trong bản sao lưu; lấy lại thì dòng quay lại; Xóa ở Sheet là vào thùng rác', async () => {
    const w = await world();
    await w.run();
    await w.store.trash('days', '2026-12-05');
    await w.run({ manual: true });
    expect(w.G.find('Ngày', 'Mã', '2026-12-05')).toBe(-1);
    const j = await w.G.post({ key: w.conn.key, action: 'restore' });
    const backup = JSON.parse(String(j.backup)) as { data: Record<string, Rec[]> };
    expect(backup.data.days.some((d) => d.id === '2026-12-05' && d.deletedAt)).toBe(true);
    await w.store.restore('days', '2026-12-05');
    await w.run();
    expect(w.G.value('Ngày', w.G.find('Ngày', 'Mã', '2026-12-05'), 'Nội dung')).toBe('Ngày năm');
    w.tick();
    w.G.edit('Ngày', w.G.find('Ngày', 'Mã', '2026-12-05'), 'Xóa', 'x');
    const r = await w.run();
    expect(r.deleted).toBe(1);
    expect(get(w.store, 'days', '2026-12-05')).toMatchObject({ body: 'Ngày năm' });
    expect(get(w.store, 'days', '2026-12-05')?.deletedAt).toBeTruthy();
  });

  it('trang dài: thêm/sửa/xóa một dòng chỉ đụng dòng đó, giữ thứ tự dòng cũ, chỉ gửi trang đổi', async () => {
    const data = seed();
    data.days = [];
    for (let d = 1; d <= 120; d++) {
      const day = new Date(Date.UTC(2026, 7, d)).toISOString().slice(0, 10);
      data.days.push(rec(day, { day, body: `Dòng nhật ký dài số ${d}. `.repeat(40) }));
    }
    const w = await world(data);
    await w.run();
    const tablesOf = (i: number) => Object.keys(w.snaps().at(i)!.tables as object);
    expect(tablesOf(-1)).toContain('Ngày');
    const body = (k: string) => w.G.value('Ngày', w.G.find('Ngày', 'Mã', k), 'Nội dung');
    w.tick();
    await w.store.put<Rec>(
      'days',
      rec('2026-12-06', { day: '2026-12-06', body: 'Bài mới hôm nay' }),
    );
    await w.run();
    expect(tablesOf(-1)).toEqual(['Ngày']);
    expect(w.G.rows('Ngày')).toHaveLength(121);
    expect(body('2026-12-06')).toBe('Bài mới hôm nay');
    w.tick();
    await w.store.put<Rec>('days', {
      ...get(w.store, 'days', '2026-09-15')!,
      body: 'Sửa giữa chừng',
    });
    await w.run();
    expect(body('2026-09-15')).toBe('Sửa giữa chừng');
    await w.store.trash('days', '2026-09-15');
    await w.run();
    expect(w.G.find('Ngày', 'Mã', '2026-09-15')).toBe(-1);
    expect(w.G.rows('Ngày')).toHaveLength(120);
    await w.store.put<Rec>('days', rec('2026-09-15', { day: '2026-09-15', body: 'Viết bù' }));
    await w.run({ manual: true });
    const order = ids(w.G, 'Ngày');
    expect(order).toHaveLength(121);
    expect(new Set(order).size).toBe(121);
    expect(order.at(-1)).toBe('2026-09-15'); // ghi lại ở cuối, thứ tự dòng cũ giữ nguyên
    expect(order.slice(0, 120)).toEqual([...order.slice(0, 120)].sort());
    expect(body('2026-09-15')).toBe('Viết bù');
    const b = await w.device();
    await b.sync.restoreFromSheet(w.conn);
    expect(b.store.all('days')).toHaveLength(121);
    expect(field(b.store, 'days', '2026-09-15', 'body')).toBe('Viết bù');
  });

  it('gói rút gọn: không đổi thì không gửi lại bản sao lưu; Sheet mất bản sao lưu thì script đòi gửi lại', async () => {
    const w = await world();
    await w.run();
    expect(typeof w.snaps().at(-1)!.backup).toBe('string');
    await w.sync.markDirty();
    await w.run();
    expect(w.snaps().at(-1)!.backup).toBeUndefined();
    expect(Object.keys(w.snaps().at(-1)!.tables as object)).toEqual([]);
    w.G.sheets.delete('_Sao lưu');
    await w.sync.markDirty();
    const n = w.snaps().length;
    await w.run();
    expect(w.snaps()).toHaveLength(n + 2);
    expect(w.snaps()[n].backup).toBeUndefined();
    expect(typeof w.snaps()[n + 1].backup).toBe('string');
    const b = await w.device();
    await b.sync.restoreFromSheet(w.conn);
    expect(b.store.all('parents')).toHaveLength(2);
  });

  it('dòng có mã lạ, nội dung sai, đánh Xóa → rơi khỏi Sheet, không bị từ chối', async () => {
    const w = await world();
    await w.run();
    w.G.addRow('Con', { Mã: 'c_khong_co', Ngày: '2026-12-09', Giờ: '25:99', Xóa: 'x' });
    expect(w.G.find('Con', 'Mã', 'c_khong_co')).toBeGreaterThan(0);
    const r = await w.run();
    expect(r.rejected).toEqual([]);
    expect(w.G.find('Con', 'Mã', 'c_khong_co')).toBe(-1);
  });

  it('dòng mới không mã đánh Xóa rơi khỏi Sheet', async () => {
    const w = await world();
    await w.run();
    w.G.addRow('Con', { Ngày: '2026-12-09', Giờ: '25:99', Xóa: 'x' });
    expect(w.G.rows('Con')).toHaveLength(3);
    const r = await w.run();
    expect(r.rejected).toEqual([]);
    expect(w.G.rows('Con')).toHaveLength(2);
  });

  it('Review Focus 4: NFR-REL-03 mất mạng sau khi script đã ghi → lần sau không sinh dòng trùng', async () => {
    const w = await world();
    await w.run();
    w.tick();
    w.G.addRow('Cha', { Tên: 'Cha gõ tay' });
    w.hooks.after = (req) => {
      if (req.action === 'snapshot') {
        w.hooks.after = undefined;
        throw new Error('mất mạng khi nhận trả lời');
      }
    };
    expect(await codeOf(w.run())).toBe('sync.network');
    expect(w.G.find('Cha', 'Tên', 'Cha gõ tay')).toBeGreaterThan(0);
    w.tick();
    await w.run();
    const made = w.store.all<Rec>('parents').filter((p) => p.name === 'Cha gõ tay');
    expect(made).toHaveLength(1);
    expect(w.G.rows('Cha').filter((r) => r[1] === 'Cha gõ tay')).toHaveLength(1);
    expect(w.G.value('Cha', w.G.find('Cha', 'Tên', 'Cha gõ tay'), 'Mã')).toBe(made[0].id);
  });

  it('R3-2 dòng gõ tay app chuẩn hóa khác (Mức gõ "high", Thứ "T2 T2"): nhận tại chỗ theo số dòng, giữ ô cột thêm, không nhân đôi', async () => {
    const w = await world();
    await w.run();
    w.G.edit('Loại', 1, 13, 'Phụ');
    w.G.edit('Loại', 2, 13, 'của k1');
    const at = w.G.addRow('Loại', {
      Tên: 'Gõ tay',
      Mức: 'high',
      Thứ: 'T2 T2',
      Phụ: 'của dòng gõ tay',
    });
    w.tick();
    const r = await w.run();
    expect(r.created).toBe(1);
    expect(r.rejected).toEqual([]);
    const id = w.G.value('Loại', at, 'Mã');
    expect(id).toMatch(/^k/);
    expect(w.G.value('Loại', at, 'Mức')).toBe('Cao');
    expect(w.G.value('Loại', at, 'Thứ')).toBe('T2');
    expect(w.G.value('Loại', at, 'Phụ')).toBe('của dòng gõ tay');
    expect(w.G.rows('Loại')).toHaveLength(2);
    expect(field(w.store, 'kinds', String(id), 'level')).toBe('high');
    w.tick();
    await w.run({ manual: true });
    expect(w.G.rows('Loại')).toHaveLength(2);
    expect(w.store.all('kinds')).toHaveLength(2);
    expect(w.G.value('Loại', w.G.find('Loại', 'Mã', String(id)), 'Phụ')).toBe('của dòng gõ tay');
  });

  it('dòng bị từ chối chưa có Mã: lần sau không dùng bản Sheet đã lưu (thứ tự trên đó khác Sheet thật), không nhân đôi', async () => {
    const w = await world();
    await w.run();
    w.G.addRow('Con', { Cha: 'Không có', 'Tiêu đề': 'Sai cha' });
    await w.store.put<Rec>(
      'children',
      rec('c0', { parentId: 'p1', title: 'Sớm', day: '2026-12-01', at: '' }),
    );
    w.tick();
    let r = await w.run();
    expect(r.rejected).toHaveLength(1);
    expect(w.G.rows('Con')).toHaveLength(4);
    await w.store.put<Rec>('children', { ...get(w.store, 'children', 'c1')!, title: 'Đổi' });
    w.tick();
    r = await w.run();
    expect(r.rejected).toHaveLength(1);
    expect(w.G.rows('Con')).toHaveLength(4);
    expect(w.G.rows('Con').filter((x) => x.includes('Sai cha'))).toHaveLength(1);
  });

  it('R3-2 dòng chưa có Mã mà app không nêu tên không bao giờ bị xóa; dòng gõ tay có dấu Xóa thì bị xóa', async () => {
    const w = await world();
    await w.run();
    w.G.edit('Cha', 1, 8, 'Phụ');
    // Dòng app không đọc (không có ô dữ liệu, chỉ ghi chú và cột thêm): không phải dòng của app.
    const loose = w.G.addRow('Cha', { 'Ghi chú đồng bộ': 'ghi tay', Phụ: 'giữ tôi' });
    const marked = w.G.addRow('Cha', { Tên: 'bỏ đi', Xóa: 'x', Phụ: 'đi theo dòng' });
    await w.store.trash('parents', 'p1');
    w.tick();
    await w.run();
    expect(w.G.find('Cha', 'Tên', 'bỏ đi')).toBe(-1);
    expect(w.G.find('Cha', 'Mã', 'p1')).toBe(-1);
    const at = w.G.find('Cha', 'Phụ', 'giữ tôi');
    expect(at).toBeGreaterThan(0);
    expect(w.G.value('Cha', at, 'Ghi chú đồng bộ')).toBe('ghi tay');
    expect(marked).toBe(loose + 1);
    expect(w.store.all('parents').map((p) => (p as Rec).name)).toEqual(['B']);
  });
});

describe('đầu-cuối: an toàn khi hoàn tác, nhập file, khôi phục', () => {
  it('FR-DATA-06 hoàn tác lần nhận rồi đồng bộ: 3 dòng vẫn còn trên Sheet', async () => {
    const w = await received();
    const before = w.G.rows('Ngày').length;
    await w.sync.undoLastSync();
    expect(mine(w.store)).toHaveLength(0);
    await w.run();
    expect(w.G.rows('Ngày')).toHaveLength(before);
    expect(mine(w.store)).toHaveLength(3);
  });

  it('FR-DATA-06 bản an toàn không có mốc: hoàn tác rồi đồng bộ không xóa dòng trên Sheet', async () => {
    const w = await received();
    const before = w.G.rows('Ngày').length;
    const sf = (await w.kv.get<Safety>(SYNC_KEYS.safety))!;
    await w.kv.set(SYNC_KEYS.safety, { ...sf, base: null });
    await w.sync.undoLastSync();
    expect(await w.kv.get(SYNC_KEYS.base)).toBeUndefined();
    await w.run();
    expect(w.G.rows('Ngày')).toHaveLength(before);
  });

  it('FR-DATA-06 hoàn tác sau lần đồng bộ chỉ gửi vẫn giữ dòng trên Sheet', async () => {
    const w = await received();
    await w.store.put<Rec>('parents', { id: 'p9', name: 'Mới' });
    const r1 = await w.run();
    expect(r1.changedPhone).toBe(0);
    const before = w.G.rows('Ngày').length;
    await w.sync.undoLastSync();
    await w.run();
    expect(w.G.rows('Ngày')).toHaveLength(before);
    expect(w.G.find('Cha', 'Tên', 'Mới')).toBeGreaterThan(0);
  });

  it('FR-DATA-08 khôi phục từ _Sao lưu rồi đồng bộ không xóa dòng trên Sheet', async () => {
    const w = await received();
    await w.run({ manual: true });
    w.tick();
    w.G.addRow('Ngày', { 'Ngày viết': '2026-12-04', 'Nội dung': 'n4' });
    await w.sync.restoreFromSheet(w.conn);
    await w.run();
    for (const k of [1, 2, 3, 4])
      expect(w.G.find('Ngày', 'Mã', `2026-12-0${k}`)).toBeGreaterThan(0);
    expect(mine(w.store)).toHaveLength(4);
  });

  it('FR-DATA-07 nhập file rồi đồng bộ không xóa dòng trên Sheet', async () => {
    const w = await received();
    const file = exportBackup(await createRecordStore(memoryAdapter(STORES, w.early)), BACKUP);
    await w.store.replaceAll(parseBackup(file, BACKUP));
    await w.sync.forgetSyncState();
    expect(mine(w.store)).toHaveLength(0);
    await w.run();
    for (const k of [1, 2, 3]) expect(w.G.find('Ngày', 'Mã', `2026-12-0${k}`)).toBeGreaterThan(0);
    expect(mine(w.store)).toHaveLength(3);
  });

  /** Đồng bộ đang chờ lệnh snapshot thì người dùng làm `action`. */
  async function midSync(w: Awaited<ReturnType<typeof received>>, action: () => Promise<unknown>) {
    await w.store.put<Rec>('days', { id: '2026-12-09', day: '2026-12-09', body: 'đổi' }); // để có việc gửi
    let fired = false;
    w.hooks.before = async (req) => {
      if (req.action === 'snapshot' && !fired) {
        fired = true;
        await action();
      }
    };
    const r = await w.run();
    w.hooks.before = undefined;
    expect(fired).toBe(true);
    return r;
  }

  it('Review Focus 1: NFR-REL-01 hoàn tác trong lúc đang đồng bộ không làm xóa dòng trên Sheet', async () => {
    const w = await received();
    // Hoàn tác chờ lượt đang chạy xong rồi mới chạy (không thay dữ liệu giữa chừng).
    let undo!: Promise<string>;
    const order: string[] = [];
    const r = await midSync(w, async () => {
      undo = w.sync.undoLastSync().then((at) => {
        order.push('undo');
        return at;
      });
    });
    order.push('sync'); // lượt đồng bộ đã trả kết quả
    expect(r.superseded).toBeUndefined();
    expect(order).toEqual(['sync']); // hoàn tác chưa chạy trước khi lượt đồng bộ xong
    await undo;
    expect(order).toEqual(['sync', 'undo']);
    await w.run();
    for (const k of [1, 2, 3]) expect(w.G.find('Ngày', 'Mã', `2026-12-0${k}`)).toBeGreaterThan(0);
    expect(mine(w.store)).toHaveLength(3);
  });

  it('Review Focus 1: NFR-REL-01 nhập file trong lúc đang đồng bộ không làm xóa dòng trên Sheet', async () => {
    const w = await received();
    await midSync(w, async () => {
      await w.store.replaceAll(w.early);
      await w.sync.forgetSyncState();
    });
    await w.run();
    for (const k of [1, 2, 3]) expect(w.G.find('Ngày', 'Mã', `2026-12-0${k}`)).toBeGreaterThan(0);
    expect(mine(w.store)).toHaveLength(3);
  });

  it('Review Focus 1: đồng bộ bị thay thế giữa chừng không ghi mốc, không ghi lô, giữ cờ', async () => {
    const w = await received();
    const r = await midSync(w, async () => {
      await w.store.replaceAll(w.early);
      await w.sync.forgetSyncState();
    });
    expect(r.superseded).toBe(true);
    expect(await w.kv.get(SYNC_KEYS.base)).toBeUndefined();
    expect((await w.sync.status()).dirty).toBe(true);
    expect(w.store.get('days', '2026-12-09')).toBeUndefined();
  });
});
