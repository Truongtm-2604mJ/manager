import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildGas, gasFor } from '../../scripts/build-gas';
import { CHILDREN, KINDS, PARENTS, SAMPLE_TABLES } from '../../scripts/gas-sample-tables';
import { headersOf } from '../../src/core/sheet/cells';
import type { Cell } from '../../src/core/sheet/types';
import { parseConnection } from '../../src/core/sync/transport';
import { FAKE_URL, makeGoogle, midnight, type FakeGoogleOptions } from '../helpers/fake-google';

const CODE = gasFor('plan', SAMPLE_TABLES);
const T = Date.parse('2026-12-12T03:00:00.000Z');

function boot(opts: FakeGoogleOptions = {}, code = CODE) {
  const clock = { t: T };
  const G = makeGoogle({ now: () => clock.t, ...opts });
  G.run(code);
  const conn = G.conn();
  const call = (body: Record<string, unknown>) => G.post({ key: conn.key, ...body });
  return { G, conn, call, clock };
}

type Tab = { headers: Cell[]; rows: Cell[][]; lines?: number[]; drop?: number[] };
const ids = (G: ReturnType<typeof makeGoogle>, sheet = 'Cha') =>
  G.rows(sheet).map((r) => String(r[0]));
const tab = (def: typeof PARENTS, rows: Cell[][]): Tab => ({ headers: headersOf(def), rows });
/** Dòng đủ cột kỹ thuật: Mã, dữ liệu…, Xóa, Sửa lúc, Ghi chú đồng bộ. */
const row = (id: string, ...cells: Cell[]): Cell[] => [id, ...cells, '', '', ''];

async function snap(
  call: (b: Record<string, unknown>) => Promise<Record<string, unknown>>,
  tables: Record<string, Tab>,
  extra: Record<string, unknown> = {},
) {
  const p = await call({ action: 'pull' });
  return call({
    action: 'snapshot',
    digest: p.digest,
    tables,
    backup: '{}',
    at: '2026-12-12T03:00:00.000Z',
    ...extra,
  });
}

/** Bảng Cha với cột Tên đổi thành "Họ tên" (tiêu đề cũ "Tên" khai trong `aka`). */
const RENAMED = SAMPLE_TABLES.map((t) =>
  t.key === 'parents'
    ? {
        ...t,
        cols: t.cols.map((c) =>
          c.field === 'name' ? { ...c, header: 'Họ tên', aka: ['Tên'] } : c,
        ),
      }
    : t,
);

describe('Apps Script v2 (bản dựng thật chạy trong vm)', () => {
  it('doGet trả dịch vụ và phiên bản', async () => {
    const { G } = boot();
    const r = await G.get();
    expect(r).toMatchObject({ ok: true, service: 'manager-plan' });
    expect(r.version).toMatch(/^2\.0\.0-[0-9a-f]{8}$/);
  });

  it('NFR-SEC-02 sai khóa bị từ chối sau 1 giây (đồng hồ giả)', async () => {
    const { G, conn } = boot();
    expect(conn.key).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(await G.post({ key: 'x'.repeat(32), action: 'ping' })).toEqual({
      ok: false,
      error: 'auth',
    });
    expect(G.sleeps).toEqual([1000]);
    expect(await G.post({ action: 'pull' })).toEqual({ ok: false, error: 'auth' });
    expect(await G.post({ key: conn.key.slice(0, 31), action: 'ping' })).toMatchObject({
      error: 'auth',
    });
    expect(G.sleeps).toEqual([1000, 1000, 1000]);
    expect(await G.post({ key: conn.key, action: 'ping' })).toMatchObject({ ok: true });
    expect(G.sleeps).toHaveLength(3);
  });

  it('NFR-SEC-02 chưa tạo khóa thì mọi lời gọi bị từ chối', async () => {
    const G = makeGoogle();
    G.run(CODE);
    expect(await G.post({ key: '', action: 'ping' })).toEqual({ ok: false, error: 'auth' });
    expect(G.props.APP_KEY).toBeUndefined();
  });

  it('ping trả phiên bản; nội dung hỏng → bad_request; hành động lạ bị từ chối', async () => {
    const { G, call } = boot();
    const v = (await G.get()).version;
    expect(await call({ action: 'ping' })).toEqual({
      ok: true,
      service: 'manager-plan',
      version: v,
    });
    expect(await G.post('{không phải json')).toEqual({ ok: false, error: 'bad_request' });
    expect(await call({ action: 'xoa-het' })).toMatchObject({ ok: false });
  });

  it('gz giải đúng; gói nén hỏng bị từ chối; sai khóa thì không giải', async () => {
    const { G, conn } = boot();
    const gz = (o: object) => gzipSync(Buffer.from(JSON.stringify(o), 'utf8')).toString('base64');
    expect(await G.post({ key: conn.key, gz: gz({ action: 'ping' }) })).toMatchObject({ ok: true });
    const tables = { Cha: tab(PARENTS, [row('p1', 'Tên có dấu ă', '')]) };
    const p = await G.post({ key: conn.key, gz: gz({ action: 'pull' }) });
    const s = await G.post({
      key: conn.key,
      gz: gz({ action: 'snapshot', digest: p.digest, tables, backup: '{}' }),
    });
    expect(s.ok).toBe(true);
    expect(G.value('Cha', 2, 'Tên')).toBe('Tên có dấu ă');
    expect(await G.post({ key: conn.key, gz: 'không-phải-gzip' })).toMatchObject({ ok: false });
    expect(await G.post({ key: 'y'.repeat(32), gz: gz({ action: 'ping' }) })).toEqual({
      ok: false,
      error: 'auth',
    });
  });

  it('busy khi đang khóa; khóa được nhả sau mỗi lời gọi', async () => {
    const { G, call } = boot();
    G.state.held = true;
    for (const action of ['pull', 'digest', 'snapshot', 'restore']) {
      expect(await call({ action, tables: {} })).toEqual({ ok: false, error: 'busy' });
    }
    G.state.held = false;
    expect(await call({ action: 'pull' })).toMatchObject({ ok: true });
    expect(G.state.held).toBe(false);
    expect(await snap(call, {})).toMatchObject({ ok: true });
    expect(G.state.held).toBe(false);
  });

  it('conflict khi digest khác: không ghi gì', async () => {
    const { G, call } = boot();
    await snap(call, { Cha: tab(PARENTS, [row('p1', 'A', '')]) });
    const p = await call({ action: 'pull' });
    G.edit('Cha', 2, 'Tên', 'Sửa tay');
    const r = await call({
      action: 'snapshot',
      digest: p.digest,
      tables: { Cha: tab(PARENTS, [row('p1', 'B', '')]) },
      backup: '{}',
    });
    expect(r).toEqual({ ok: false, error: 'conflict' });
    expect(G.value('Cha', 2, 'Tên')).toBe('Sửa tay');
  });

  it('digest khớp giữa digest, pull và snapshot; đổi khi Sheet đổi', async () => {
    const { G, call } = boot();
    const s = await snap(call, { Cha: tab(PARENTS, [row('p1', 'A', '')]) });
    const d = await call({ action: 'digest' });
    const p = await call({ action: 'pull' });
    expect(d.digest).toBe(s.digest);
    expect(p.digest).toBe(s.digest);
    expect(d.version).toBe(p.version);
    G.edit('Cha', 2, 'Ghi chú', 'mới');
    expect((await call({ action: 'digest' })).digest).not.toBe(s.digest);
  });

  it('digest chỉ phủ cột app đọc: ô cột người dùng đổi giữa pull và snapshot (NOW/RAND) không gây conflict', async () => {
    const { G, call } = boot();
    await snap(call, { Cha: tab(PARENTS, [row('p1', 'A', ''), row('p2', 'B', '')]) });
    G.edit('Cha', 1, 7, 'Lúc');
    G.edit('Cha', 2, 7, 'giá trị 1');
    expect(G.value('Cha', 2, 'Sửa lúc')).toBe(''); // sửa ở cột người dùng không đóng dấu
    const p = await call({ action: 'pull' });
    G.edit('Cha', 2, 7, 'giá trị 2'); // công thức tự tính lại
    G.edit('Cha', 9, 7, 'tràn xuống'); // kết quả mảng dài thêm
    const r = await call({
      action: 'snapshot',
      digest: p.digest,
      tables: { Cha: tab(PARENTS, [row('p1', 'A2', ''), row('p2', 'B', '')]) },
      backup: '{}',
    });
    expect(r).toMatchObject({ ok: true });
    expect(G.value('Cha', 2, 'Tên')).toBe('A2');
    expect(G.value('Cha', 2, 'Lúc')).toBe('giá trị 2');
    // Ô spec đổi giữa pull và snapshot thì vẫn xung đột.
    const p2 = await call({ action: 'pull' });
    G.edit('Cha', 3, 'Tên', 'Sửa tay');
    const r2 = await call({
      action: 'snapshot',
      digest: p2.digest,
      tables: { Cha: tab(PARENTS, [row('p1', 'A2', ''), row('p2', 'B', '')]) },
      backup: '{}',
    });
    expect(r2).toEqual({ ok: false, error: 'conflict' });
    expect(G.value('Cha', 3, 'Tên')).toBe('Sửa tay');
  });

  it('digest vẫn đổi khi ô spec, Mã, cột kỹ thuật đổi hoặc dòng thêm/bớt/đổi chỗ', async () => {
    const { G, call } = boot();
    await snap(call, { Cha: tab(PARENTS, [row('p1', 'A', ''), row('p2', 'B', '')]) });
    G.edit('Cha', 1, 7, 'Phụ');
    const d0 = (await call({ action: 'digest' })).digest;
    const changes: [string, () => void][] = [
      ['spec', () => G.edit('Cha', 2, 'Ghi chú', 'x')],
      ['Mã', () => G.edit('Cha', 3, 'Mã', 'p9')],
      ['Xóa', () => G.edit('Cha', 2, 'Xóa', 'x')],
      ['Sửa lúc', () => G.edit('Cha', 2, 'Sửa lúc', '2026-12-12T00:00:00Z')],
      ['thêm', () => G.addRow('Cha', { Tên: 'C' })],
      ['bớt', () => G.deleteRow('Cha', 3)],
      ['đổi chỗ', () => G.reverseRows('Cha')],
    ];
    for (const [name, change] of changes) {
      const saved = structuredClone(G.raw('Cha'));
      change();
      expect((await call({ action: 'digest' })).digest, name).not.toBe(d0);
      Object.assign(G.raw('Cha'), saved);
      expect((await call({ action: 'digest' })).digest, name).toBe(d0);
    }
  });

  it('pull chỉ đọc các trang trong SPEC, trả đủ cột và dòng trống ở giữa', async () => {
    const { G, call } = boot();
    await snap(
      call,
      { Cha: tab(PARENTS, [row('p1', 'A', ''), row('p2', 'B', '')]) },
      {
        sheets: { 'Tổng quan': [['Xem', 1]] },
      },
    );
    G.edit('Cha', 2, 'Tên', '');
    G.edit('Cha', 2, 'Mã', '');
    const p = await call({ action: 'pull', names: ['Cha', 'Tổng quan', '_Sao lưu'] });
    expect(Object.keys(p.tables as object)).toEqual(['Cha']);
    const t = (p.tables as Record<string, Tab>).Cha;
    expect(t.headers).toEqual(headersOf(PARENTS));
    expect(t.rows[1]).toEqual(['p2', 'B', '', '', '', '']);
    expect(t.rows[0][0]).toBe('');
  });

  it('DAT-04 cột ngày là ngày thật, giờ là chữ HH:MM, cột chữ định dạng @', async () => {
    const { G, call } = boot();
    const r = await snap(call, {
      Cha: tab(PARENTS, [row('p1', 'A', '')]),
      Con: tab(CHILDREN, [row('c1', 'A', 'Việc', '2026-12-01', '08:05')]),
      Loại: tab(KINDS, [row('k1', 'X', 'Cao', 'Có', 3, 2.5, 'T2 CN', 'a\nb', 'dài')]),
    });
    expect(r.ok).toBe(true);
    const day = G.value('Con', 2, 'Ngày');
    expect(day).toBeInstanceOf(Date);
    expect((day as Date).toISOString()).toBe('2026-11-30T17:00:00.000Z'); // nửa đêm giờ Việt Nam
    expect(G.format('Con', 2, 'Ngày')).toBe('yyyy-mm-dd');
    expect(G.value('Con', 2, 'Giờ')).toBe('08:05');
    expect(G.format('Con', 2, 'Giờ')).toBe('@');
    for (const h of ['Mã', 'Cha', 'Tiêu đề', 'Xóa', 'Sửa lúc', 'Ghi chú đồng bộ']) {
      expect(G.format('Con', 2, h)).toBe('@');
      expect(G.format('Con', 500, h)).toBe('@'); // cả dòng trống kẻ sẵn
    }
    expect(G.value('Loại', 2, 'Số lần')).toBe(3);
    expect(G.format('Loại', 2, 'Số lần')).toBe('General');
    expect(G.value('Loại', 2, 'Điểm')).toBe(2.5);
    for (const h of ['Mức', 'Xong', 'Thứ', 'Các bước', 'Mô tả'])
      expect(G.format('Loại', 2, h)).toBe('@');
    expect(G.validation('Loại', 2, 'Mức')).toEqual(['Thấp', 'Cao']);
    expect(G.validation('Loại', 40, 'Xong')).toEqual(['Có']);
    expect(G.validation('Loại', 2, 'Tên')).toBeNull();
    expect(G.validation('Con', 2, 'Giờ')).toBeNull();
    const p = await call({ action: 'pull' });
    const t = p.tables as Record<string, Tab>;
    expect(t.Con.rows[0]).toEqual(['c1', 'A', 'Việc', '2026-12-01', '08:05', '', '', '']);
    expect(t['Loại'].rows[0]).toEqual([
      'k1',
      'X',
      'Cao',
      'Có',
      3,
      2.5,
      'T2 CN',
      'a\nb',
      'dài',
      '',
      '',
      '',
    ]);
  });

  it('DAT-04 ngày đọc theo múi giờ của Sheet; ngày người dùng gõ cũng đọc ra YYYY-MM-DD', async () => {
    const { G, call } = boot({ tz: 'America/New_York' });
    await snap(call, {
      Cha: tab(PARENTS, [row('p1', 'A', '')]),
      Con: tab(CHILDREN, [row('c1', 'A', 'Việc', '2026-12-01', '')]),
    });
    expect((G.value('Con', 2, 'Ngày') as Date).toISOString()).toBe('2026-12-01T05:00:00.000Z');
    G.edit('Con', 2, 'Ngày', '2026-12-24');
    G.edit('Con', 2, 'Giờ', '7:30');
    const t = (await call({ action: 'pull' })).tables as Record<string, Tab>;
    expect(t.Con.rows[0].slice(3, 5)).toEqual(['2026-12-24', '7:30']);
  });

  it('múi giờ Sheet chưa có → đặt Asia/Ho_Chi_Minh', async () => {
    const { G, call } = boot({ tz: '' });
    await call({ action: 'pull' });
    expect(G.state.tz).toBe('Asia/Ho_Chi_Minh');
    const g2 = makeGoogle({ tz: '' });
    g2.run(CODE);
    g2.call('onOpen');
    expect(g2.state.tz).toBe('Asia/Ho_Chi_Minh');
  });

  it("DAT-04 chuỗi =1+1, +5, -x, @a, 'quoted ghi kèm dấu ' đầu, đọc lại nguyên văn, lần hai không đổi", async () => {
    const { G, call } = boot();
    const evil = ['=1+1', '+5', '-x', '@a', "'quoted", '=HYPERLINK("http://x")', '- việc 1'];
    const tables = {
      Cha: tab(
        PARENTS,
        evil.map((s, i) => row(`p${i}`, s, s)),
      ),
    };
    await snap(call, tables, { sheets: { 'Tổng quan': [evil] }, guide: [[evil[0]], ['Dòng hai']] });
    // Trên trang: đúng chuỗi người dùng gõ (Sheets bỏ dấu ' tiền tố), không thành công thức.
    expect(G.formula('Cha', 2, 'Tên')).toBe('');
    expect(G.rows('Cha').map((r) => r[1])).toEqual(evil);
    expect(G.rows('Cha').map((r) => r[2])).toEqual(evil);
    expect(G.format('Cha', 2, 'Tên')).toBe('@');
    const p1 = await call({ action: 'pull' });
    const t = (p1.tables as Record<string, Tab>).Cha;
    expect(t.rows.map((r) => r[1])).toEqual(evil);
    expect(t.rows.map((r) => r[2])).toEqual(evil);
    expect(G.raw('Tổng quan').vals[0]).toEqual(evil);
    expect(G.value('Hướng dẫn', 1, 1)).toBe('=1+1');
    expect(G.value('Hướng dẫn', 2, 1)).toBe('Dòng hai');
    // Lần hai gửi đúng bảng đọc về: không ghi gì, Sheet không đổi.
    const s2 = await snap(call, { Cha: t });
    expect(s2.digest).toBe(p1.digest);
    expect(G.rows('Cha').map((r) => r[1])).toEqual(evil);
  });

  it('chuỗi ở ô không phải chữ (cột số giữ dòng lỗi) vẫn chống công thức', async () => {
    const { G, call } = boot();
    await snap(call, { Loại: tab(KINDS, [row('k1', 'X', '', '', '=1+1', '', '', '', '')]) });
    expect(G.format('Loại', 2, 'Số lần')).toBe('General');
    expect(G.value('Loại', 2, 'Số lần')).toBe('=1+1');
  });

  it('DAT-04 2026-11, 0012, 1 ở cột chữ giữ nguyên, kể cả khi định dạng ô bị mất', async () => {
    const { G, call } = boot();
    const vals = ['2026-11', '0012', '1'];
    await snap(call, {
      Cha: tab(
        PARENTS,
        vals.map((v) => row(v, `Tên ${v}`, v)),
      ),
    });
    const read = async () =>
      ((await call({ action: 'pull' })).tables as Record<string, Tab>).Cha.rows;
    expect((await read()).map((r) => [r[0], r[2]])).toEqual(vals.map((v) => [v, v]));
    // Định dạng cả trang bị xóa (dán từ nơi khác): lần ghi sau đặt lại '@' trước khi ghi.
    G.clearFormats('Cha');
    const rows = vals.map((v, i) => row(v, `Tên ${v}`, i === 1 ? '0099' : v));
    await snap(call, { Cha: tab(PARENTS, rows) });
    const again = await read();
    expect(again[1][2]).toBe('0099');
    expect(again.map((r) => r[0])).toEqual(vals);
    expect(G.format('Cha', 3, 'Ghi chú')).toBe('@');
  });

  it('bố cục như cũ: chỉ ghi các dòng đổi; dòng thừa ở cuối được xóa', async () => {
    const { G, call } = boot();
    const many = Array.from({ length: 20 }, (_, i) =>
      row(`p${String(i).padStart(2, '0')}`, `T${i}`, ''),
    );
    await snap(call, { Cha: tab(PARENTS, many) });
    G.raw('Cha').fmts[9][2] = 'đánh dấu'; // dòng 10: không đổi nên không bị ghi lại
    const changed = many.map((r) => [...r]);
    changed[1][2] = 'đổi';
    await snap(call, { Cha: tab(PARENTS, changed) });
    expect(G.value('Cha', 3, 'Ghi chú')).toBe('đổi');
    expect(G.format('Cha', 10, 'Ghi chú')).toBe('đánh dấu');
    await snap(call, { Cha: tab(PARENTS, changed.slice(0, 3)) });
    expect(G.rows('Cha')).toHaveLength(3);
    expect(G.sh('Cha')!.getLastRow()).toBe(4);
  });

  it('dựng lại trang khi đổi bố cục xóa validation cũ', async () => {
    const { G, call } = boot();
    await snap(call, { Loại: tab(KINDS, [row('k1', 'X', 'Cao', 'Có', 1, 1, '', '', '')]) });
    expect(G.validation('Loại', 2, 3)).toEqual(['Thấp', 'Cao']);
    // App nâng cấp: thêm cột mới "Mới" (chưa có trên trang) ngay sau Tên → dựng lại.
    const h = headersOf(KINDS);
    const next = [h[0], h[1], 'Mới', ...h.slice(2)];
    const r = await snap(call, {
      Loại: {
        headers: next,
        rows: [['k1', 'X', 'chữ', 'Cao', 'Có', 1, 1, '', '', '', '', '', '']],
      },
    });
    expect(r.ok).toBe(true);
    expect(G.headers('Loại')).toEqual(next);
    expect(G.validation('Loại', 2, 3)).toBeNull(); // cột 3 giờ là "Mới": hết danh sách cũ
    expect(G.validation('Loại', 300, 3)).toBeNull();
    expect(G.validation('Loại', 2, 'Mức')).toEqual(['Thấp', 'Cao']);
    expect(G.validation('Loại', 2, 'Xong')).toEqual(['Có']);
    expect(G.validation('Loại', 2, 'Số lần')).toBeNull();
  });

  describe('cột người dùng tự thêm: script không đọc/ghi, Sheets tự dời theo dòng', () => {
    /** Trang Cha p1..p3 + hai cột người dùng: "Phụ" (công thức, '007, chữ) và cột có công thức mảng ở tiêu đề. */
    async function withUserCols() {
      const w = boot();
      const base = [row('p1', 'A', ''), row('p2', 'B', ''), row('p3', 'C', '')];
      await snap(w.call, { Cha: tab(PARENTS, base) });
      const { G } = w;
      G.edit('Cha', 1, 7, 'Phụ');
      G.edit('Cha', 2, 7, '=LEN(B2)');
      G.edit('Cha', 3, 7, "'007");
      G.edit('Cha', 4, 7, 'chữ thường');
      G.edit('Cha', 1, 8, '={"Mảng";ARRAYFORMULA(LEN(B2:B))}');
      G.raw('Cha').fmts[3][6] = 'định dạng của tôi';
      return { ...w, base };
    }
    function expectUserCells(G: ReturnType<typeof makeGoogle>, gone: string[] = []) {
      const at = (id: string) => G.find('Cha', 'Mã', id);
      if (!gone.includes('p1')) expect(G.formula('Cha', at('p1'), 'Phụ')).toBe('=LEN(B2)');
      if (!gone.includes('p2')) {
        expect(G.value('Cha', at('p2'), 'Phụ')).toBe('007');
        expect(G.formula('Cha', at('p2'), 'Phụ')).toBe('');
      }
      if (!gone.includes('p3')) {
        expect(G.value('Cha', at('p3'), 'Phụ')).toBe('chữ thường');
        expect(G.format('Cha', at('p3'), 'Phụ')).toBe('định dạng của tôi');
      }
      expect(G.formula('Cha', 1, G.headers('Cha').indexOf('Phụ') + 2)).toBe(
        '={"Mảng";ARRAYFORMULA(LEN(B2:B))}',
      );
    }

    it('đồng bộ thường và máy sửa một bản ghi: chỉ ô cột spec của dòng đó được ghi', async () => {
      const { G, call, base } = await withUserCols();
      await snap(call, { Cha: tab(PARENTS, base) });
      expectUserCells(G);
      const edited = base.map((r) => [...r]);
      edited[1][2] = 'máy sửa';
      await snap(call, { Cha: tab(PARENTS, edited) });
      expect(G.value('Cha', 3, 'Ghi chú')).toBe('máy sửa');
      expect(ids(G)).toEqual(['p1', 'p2', 'p3']);
      expectUserCells(G);
    });

    it('bản ghi mới thêm ở cuối, thứ tự dòng trên Sheet giữ nguyên', async () => {
      const { G, call, base } = await withUserCols();
      await snap(call, { Cha: tab(PARENTS, [row('p0', '0', ''), ...base]) });
      expect(ids(G)).toEqual(['p1', 'p2', 'p3', 'p0']);
      expectUserCells(G);
    });

    it('người dùng tự sắp lại dòng: script không dời gì, chữ cột thêm vẫn cùng dòng với Mã', async () => {
      const { G, call, base } = await withUserCols();
      G.reverseRows('Cha');
      const r = await snap(call, { Cha: tab(PARENTS, base) });
      expect(r.ok).toBe(true);
      expect(ids(G)).toEqual(['p3', 'p2', 'p1']);
      expect(G.value('Cha', G.find('Cha', 'Mã', 'p3'), 'Phụ')).toBe('chữ thường');
      expect(G.value('Cha', G.find('Cha', 'Mã', 'p2'), 'Phụ')).toBe('007');
    });

    it('máy xóa bản ghi: cả dòng biến mất, các dòng khác giữ chữ cột thêm theo Mã', async () => {
      const { G, call, base } = await withUserCols();
      await snap(call, { Cha: tab(PARENTS, [base[0], base[2]]) });
      expect(ids(G)).toEqual(['p1', 'p3']);
      expectUserCells(G, ['p2']);
      expect(G.find('Cha', 'Phụ', '007')).toBe(-1); // đi cùng dòng của bản ghi đã xóa
    });

    it('đổi bố cục thêm cột spec: chèn cột bằng thao tác của Sheets, cột người dùng dời sang phải nguyên vẹn', async () => {
      const { G, call } = await withUserCols();
      const h = headersOf(PARENTS);
      const next = [h[0], h[1], 'Mới', ...h.slice(2)];
      const r = await snap(call, {
        Cha: {
          headers: next,
          rows: [
            ['p1', 'A', 'm1', '', '', '', ''],
            ['p2', 'B', 'm2', '', '', '', ''],
            ['p3', 'C', 'm3', '', '', '', ''],
          ],
        },
      });
      expect(r.ok).toBe(true);
      expect(G.headers('Cha').slice(0, 8)).toEqual([...next, 'Phụ']);
      expect(G.value('Cha', G.find('Cha', 'Mã', 'p2'), 'Mới')).toBe('m2');
      expect(G.format('Cha', 2, 'Mới')).toBe('@');
      expectUserCells(G);
    });
  });

  it('dòng gõ tay chưa có Mã được nhận tại chỗ: ghi Mã và ô đã chuẩn hóa (9:00 → 09:00), giữ chữ cột thêm', async () => {
    const { G, call } = boot();
    await snap(call, {
      Cha: tab(PARENTS, [row('p1', 'A', '')]),
      Con: tab(CHILDREN, [row('c1', 'A', 'Một', '2026-12-01', '08:00')]),
    });
    G.edit('Con', 1, 9, 'Riêng');
    const at = G.addRow('Con', {
      Cha: 'A',
      'Tiêu đề': 'Hai',
      Ngày: '02/12/2026',
      Giờ: '9:00',
      Riêng: 'của dòng hai',
    });
    await snap(call, {
      Con: {
        ...tab(CHILDREN, [
          row('c0', 'A', 'Không', '2026-11-30', ''),
          row('c1', 'A', 'Một', '2026-12-01', '08:00'),
          row('c2', 'A', 'Hai', '2026-12-02', '09:00'),
        ]),
        lines: [0, 0, at],
      },
    });
    expect(G.find('Con', 'Mã', 'c2')).toBe(at);
    expect(G.value('Con', at, 'Giờ')).toBe('09:00');
    expect(G.value('Con', at, 'Riêng')).toBe('của dòng hai');
    expect(G.find('Con', 'Mã', 'c0')).toBe(at + 1);
    expect(G.rows('Con')).toHaveLength(3);
  });

  it('dòng gõ tay có dấu Xóa và dòng có mã lạ: cả dòng bị xóa, dòng khác không dời sai', async () => {
    const { G, call } = boot();
    const base = [row('p1', 'A', ''), row('p2', 'B', '')];
    await snap(call, { Cha: tab(PARENTS, base) });
    G.edit('Cha', 1, 7, 'Phụ');
    G.edit('Cha', 3, 7, 'của B');
    G.edit('Cha', 2, 'Xóa', 'x');
    await snap(call, { Cha: tab(PARENTS, [base[1]]) });
    expect(ids(G)).toEqual(['p2']);
    expect(G.value('Cha', 2, 'Phụ')).toBe('của B');
  });

  it('dòng chưa có Mã: chỉ xóa khi app nêu tên trong drop; dòng không được nêu tên không bao giờ bị xóa', async () => {
    const { G, call } = boot();
    const base = [row('p1', 'A', '')];
    await snap(call, { Cha: tab(PARENTS, base) });
    G.edit('Cha', 1, 7, 'Phụ');
    const named = G.addRow('Cha', { Tên: 'gõ tay bỏ', Xóa: 'x', Phụ: 'đi theo dòng' });
    const other = G.addRow('Cha', { Tên: 'gõ tay khác', Phụ: 'của tôi' });
    await snap(call, { Cha: { ...tab(PARENTS, base), drop: [named] } });
    expect(G.find('Cha', 'Tên', 'gõ tay bỏ')).toBe(-1);
    const at = G.find('Cha', 'Tên', 'gõ tay khác');
    expect(at).toBe(other - 1);
    expect(G.value('Cha', at, 'Phụ')).toBe('của tôi');
    // Không có drop: dòng chưa có Mã nào cũng ở lại.
    await snap(call, { Cha: tab(PARENTS, base) });
    expect(G.find('Cha', 'Tên', 'gõ tay khác')).toBe(at);
  });

  it('FR-DATA-03 công thức mảng ở cột người dùng tràn tới cuối trang: bản ghi mới thêm ngay dưới dữ liệu, trang không phình', async () => {
    const { G, call } = boot();
    let rows = [row('p1', 'A', '')];
    await snap(call, { Cha: tab(PARENTS, rows) });
    G.edit('Cha', 1, 7, '={"Mảng";ARRAYFORMULA(LEN(B2:B))}');
    const spill = () => {
      const s = G.raw('Cha');
      for (let r = 1; r < s.maxR; r++) (s.vals[r] ??= [])[6] = 0; // kết quả tràn xuống mọi dòng
    };
    spill();
    const max0 = G.sh('Cha')!.getMaxRows();
    for (let n = 2; n <= 6; n++) {
      rows = [...rows, row(`p${n}`, `T${n}`, '')];
      await snap(call, { Cha: tab(PARENTS, rows) });
      spill();
    }
    expect(ids(G).slice(0, 6)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p6']);
    expect(G.sh('Cha')!.getMaxRows()).toBe(max0);
  });

  it('FR-DATA-03 dòng bị từ chối nằm giữa hai dòng đổi không bị ghi lại (chữ =x ở cột số giữ nguyên là chữ)', async () => {
    const { G, call } = boot();
    const k = (id: string, name: string, n: Cell) => row(id, name, 'Cao', '', n, '', '', '', '');
    await snap(call, { Loại: tab(KINDS, [k('k1', 'A', 1), k('k2', 'B', '=x'), k('k3', 'C', 3)]) });
    const before = G.raw('Loại').vals[2].slice();
    expect(G.formula('Loại', 3, 'Số lần')).toBe('');
    await snap(call, {
      Loại: tab(KINDS, [k('k1', 'A2', 1), k('k2', 'B', '=x'), k('k3', 'C2', 3)]),
    });
    expect(G.formula('Loại', 3, 'Số lần')).toBe('');
    expect(G.raw('Loại').vals[2]).toEqual(before);
  });

  it('bố cục đổi (bản script khác): xóa danh sách chọn cũ trên đúng cột spec, không đụng cột người dùng', async () => {
    const { G, call } = boot();
    await snap(call, { Loại: tab(KINDS, [row('k1', 'X', 'Cao', 'Có', 1, 1, '', '', '')]) });
    const old = { list: ['cũ'], allowInvalid: false };
    G.raw('Loại').dvs[1][1] = old; // cột Tên: danh sách của bố cục cũ
    G.raw('Loại').dvs[1][13] = old; // cột người dùng (N)
    G.props['L_Loại'] = 'bố cục cũ';
    await snap(call, { Loại: tab(KINDS, [row('k1', 'Y', 'Cao', 'Có', 1, 1, '', '', '')]) });
    expect(G.validation('Loại', 2, 'Tên')).toBeNull();
    expect(G.validation('Loại', 2, 'Mức')).toEqual(['Thấp', 'Cao']);
    expect(G.validation('Loại', 2, 14)).toEqual(['cũ']);
  });

  it('trang thiếu cột bắt buộc mà có dữ liệu → snapshot không ghi đè trang đó', async () => {
    const { G, call } = boot();
    await snap(call, { Cha: tab(PARENTS, [row('p1', 'A', '')]) });
    G.edit('Cha', 1, 'Tên', 'Tên khác');
    G.edit('Cha', 2, 'Ghi chú', 'của người dùng');
    const before = JSON.stringify(G.raw('Cha').vals);
    const r = await snap(call, { Cha: tab(PARENTS, [row('p1', 'A', 'máy')]) });
    expect(r.ok).toBe(true);
    expect((r.counts as Record<string, number>).Cha).toBe(-1);
    expect(JSON.stringify(G.raw('Cha').vals)).toBe(before);
  });

  it('ghi trang xem và Hướng dẫn chỉ là giá trị, không đụng trang sửa được', async () => {
    const { G, call } = boot();
    await snap(
      call,
      { Cha: tab(PARENTS, [row('p1', 'A', '')]) },
      {
        sheets: {
          'Tổng quan': [
            ['Tổng', 3],
            ['2026-11', 'x'],
          ],
          Cha: [['ghi đè?']],
        },
        guide: [['Hướng dẫn'], ['Sửa ô rồi đồng bộ']],
      },
    );
    expect(G.raw('Tổng quan').vals).toEqual([
      ['Tổng', 3],
      ['2026-11', 'x'],
    ]);
    expect(G.value('Cha', 2, 'Tên')).toBe('A');
    expect(G.value('Hướng dẫn', 2, 1)).toBe('Sửa ô rồi đồng bộ');
  });

  it('bản sao lưu dài chia nhiều ô, trang ẩn, restore ghép lại đúng', async () => {
    const { G, call } = boot();
    expect(await call({ action: 'restore' })).toEqual({ ok: true, version: expect.any(String) });
    const big = JSON.stringify({ a: '-'.repeat(39999), b: '=HYPERLINK("x")'.repeat(4000), c: 'ă' });
    const r = await snap(call, {}, { backup: big, backupHash: 'h1' });
    expect(r.ok).toBe(true);
    expect(r.chunks).toBe(Math.ceil(big.length / 40000));
    expect(r.chunks).toBeGreaterThan(1);
    expect(G.raw('_Sao lưu').hidden).toBe(true);
    for (let i = 2; i <= (r.chunks as number) + 1; i++) {
      expect(String(G.value('_Sao lưu', i, 2)).length).toBeLessThanOrEqual(40001);
    }
    const back = await call({ action: 'restore' });
    expect(back.backup).toBe(big);
    expect(back.at).toBe('2026-12-12T03:00:00.000Z');
    // Bản ngắn hơn: phần thừa cũ bị xóa.
    await snap(call, {}, { backup: '{"ngắn":1}' });
    expect((await call({ action: 'restore' })).backup).toBe('{"ngắn":1}');
    expect(G.value('_Sao lưu', 3, 2)).toBe('');
  });

  it('I2 bản sao lưu không cắt đôi emoji ở ranh giới 40.000 ký tự', async () => {
    const { G, call } = boot();
    for (const at of [39998, 39999, 40000]) {
      const big = 'a'.repeat(at) + '😀' + 'ă'.repeat(50000) + '👨‍👩‍👧' + 'z';
      const r = await snap(call, {}, { backup: big });
      expect(r.ok).toBe(true);
      for (let i = 2; i <= (r.chunks as number) + 1; i++) {
        expect(String(G.value('_Sao lưu', i, 2))).not.toContain('�');
      }
      expect((await call({ action: 'restore' })).backup).toBe(big);
    }
  });

  it('need_backup khi Sheet mất bản sao lưu mà gói không kèm; không ghi gì', async () => {
    const { G, call } = boot();
    const t = { Cha: tab(PARENTS, [row('p1', 'A', '')]) };
    expect(await snap(call, t, { backup: undefined, keepBackup: true })).toEqual({
      ok: false,
      error: 'need_backup',
    });
    expect(G.sh('Cha')).toBeUndefined();
    expect((await snap(call, t)).ok).toBe(true);
    expect((await snap(call, t, { backup: undefined, keepBackup: true })).ok).toBe(true);
    G.sheets.delete('_Sao lưu');
    expect((await snap(call, t, { backup: undefined, keepBackup: true })).error).toBe(
      'need_backup',
    );
  });

  it('onEdit ghi Sửa lúc khi sửa tay ô dữ liệu', async () => {
    const { G, call, clock } = boot();
    await snap(call, { Cha: tab(PARENTS, [row('p1', 'A', '')]) });
    clock.t = Date.parse('2026-12-12T05:06:07.000Z');
    G.edit('Cha', 2, 'Tên', 'B');
    expect(G.value('Cha', 2, 'Sửa lúc')).toBe('2026-12-12T05:06:07.000Z');
    expect(G.format('Cha', 2, 'Sửa lúc')).toBe('@');
    clock.t += 60_000;
    G.edit('Cha', 2, 'Sửa lúc', 'tay');
    G.edit('Cha', 2, 'Ghi chú đồng bộ', '');
    expect(G.value('Cha', 2, 'Sửa lúc')).toBe('tay');
    G.edit('Cha', 1, 'Tên', 'Tên');
    expect(G.value('Cha', 1, 'Sửa lúc')).toBe('Sửa lúc');
    G.edit('Cha', 2, 'Xóa', 'x');
    expect(G.value('Cha', 2, 'Sửa lúc')).toBe('2026-12-12T05:07:07.000Z');
    await snap(call, {}, { sheets: { 'Tổng quan': [['a']] } });
    G.edit('Tổng quan', 1, 1, 'b');
    expect(G.raw('Tổng quan').vals[0]).toEqual(['b']);
  });

  it("fake nghiêm: không có dấu ' đầu thì =1+1 thành công thức, kể cả ô @; có dấu thì là chữ", async () => {
    const { G } = boot();
    G.evaluate("SpreadsheetApp.getActiveSpreadsheet().insertSheet('T')");
    const rg = G.sh('T')!.getRange(1, 1, 1, 3);
    rg.setNumberFormat('@');
    rg.setValues([['=1+1', "'=1+1", "'x"]]);
    expect(G.formula('T', 1, 1)).toBe('=1+1');
    expect(G.formula('T', 1, 2)).toBe('');
    expect(G.raw('T').vals[0].slice(1)).toEqual(['=1+1', 'x']);
  });

  it('menu có Mã kết nối và Đổi URL; lần đầu hỏi URL, sai bị từ chối, đúng được lưu và hiện <url>#<key>', () => {
    const { G, conn } = boot();
    G.call('onOpen');
    expect(G.menus).toHaveLength(1);
    expect(G.menus[0].name).toBe('Manager');
    expect(G.menus[0].items).toContainEqual(['Mã kết nối cho điện thoại', 'showConnection']);
    expect(G.menus[0].items).toContainEqual(['Đổi URL ứng dụng web', 'changeWebAppUrl']);
    for (const bad of [
      'http://script.google.com/macros/s/X/exec',
      'https://evil.example/exec',
      'https://script.google.com/macros/s/X/dev',
      '',
    ]) {
      G.answers.push(bad);
      G.call('showConnection');
    }
    G.answers.push(null); // Hủy
    G.call('showConnection');
    expect(G.dialogs).toHaveLength(0);
    expect(G.props.WEBAPP_URL).toBeUndefined();
    expect(G.alerts).toHaveLength(4);
    expect(G.prompts[0].text).toContain(
      'Triển khai → Quản lý các bản triển khai → URL ứng dụng web',
    );
    G.answers.push(` ${FAKE_URL} `);
    G.call('showConnection');
    expect(G.props.WEBAPP_URL).toBe(FAKE_URL);
    const code = `${FAKE_URL}#${conn.key}`;
    expect(G.dialogs[0].html).toContain(code);
    expect(parseConnection(code)).toEqual({ url: FAKE_URL, key: conn.key });
    // Đã có URL: không hỏi lại.
    const asked = G.prompts.length;
    G.call('showConnection');
    expect(G.prompts).toHaveLength(asked);
    G.call('resetKey');
    expect(G.props.APP_KEY).not.toBe(conn.key);
    expect(G.dialogs[2].html).toContain(`${FAKE_URL}#${G.props.APP_KEY}`);
    // Nhập lại URL khác.
    const other = 'https://script.google.com/macros/s/FAKE2/exec';
    G.answers.push(other);
    G.call('changeWebAppUrl');
    expect(G.props.WEBAPP_URL).toBe(other);
    expect(G.dialogs[3].html).toContain(`${other}#${G.props.APP_KEY}`);
    G.answers.push('rác');
    G.call('changeWebAppUrl');
    expect(G.props.WEBAPP_URL).toBe(other);
  });

  it('bản dựng: SPEC đúng bảng mẫu, không import/export, từ chối tên trang trùng hoặc dành riêng', () => {
    expect(CODE).not.toMatch(/^\s*(import|export)\s/m);
    const G = makeGoogle();
    G.run(CODE);
    const spec = G.evaluate('SPEC') as { sheets: { name: string; headers: string[] }[] };
    expect(spec.sheets.map((s) => s.name)).toEqual(SAMPLE_TABLES.map((t) => t.sheet));
    expect(spec.sheets[0].headers).toEqual(headersOf(PARENTS));
    expect(() => buildGas({ module: 'plan', tables: [PARENTS, PARENTS], version: 'x' })).toThrow(
      /trùng/,
    );
    expect(() =>
      buildGas({ module: 'plan', tables: [{ ...PARENTS, sheet: '_Sao lưu' }], version: 'x' }),
    ).toThrow(/dành riêng/);
    expect(midnight(2026, 12, 1, 'Asia/Ho_Chi_Minh').toISOString()).toBe(
      '2026-11-30T17:00:00.000Z',
    );
  });

  describe('đổi tiêu đề cột tại chỗ (aka)', () => {
    const NEW_CODE = gasFor('plan', RENAMED);
    const PARENTS2 = RENAMED.find((t) => t.key === 'parents')!;

    /** Trang Cha kiểu cũ do người dùng giữ: Mã, Tên, [Phụ tự thêm], Ghi chú, Xóa, Sửa lúc, Ghi chú đồng bộ. */
    function legacy(head: string[]) {
      const w = boot({}, NEW_CODE);
      const { G } = w;
      G.evaluate("SpreadsheetApp.getActiveSpreadsheet().insertSheet('Cha')");
      head.forEach((h, j) => G.edit('Cha', 1, j + 1, h));
      const body = [
        ['p1', 'A', 'x1', 'n1'],
        ['p2', 'B', 'x2', 'n2'],
        ['p3', 'C', 'x3', 'n3'],
      ];
      body.forEach((r, i) => r.forEach((v, j) => G.edit('Cha', i + 2, j + 1, v)));
      return w;
    }
    const OLD = ['Mã', 'Tên', 'Phụ', 'Ghi chú', 'Xóa', 'Sửa lúc', 'Ghi chú đồng bộ'];

    it('SPEC mang aka của cột', () => {
      const { G } = boot({}, NEW_CODE);
      const spec = G.evaluate('SPEC') as {
        sheets: { name: string; cols: { header: string; aka?: string[] }[] }[];
      };
      const cols = spec.sheets.find((x) => x.name === 'Cha')!.cols;
      expect(cols.find((c) => c.header === 'Họ tên')?.aka).toEqual(['Tên']);
      expect(cols.find((c) => c.header === 'Ghi chú')).not.toHaveProperty('aka');
    });

    it('pull trả tiêu đề mới kèm đủ dữ liệu; snapshot đổi chữ ô tiêu đề, cột tự thêm giữ nguyên chỗ và giá trị', async () => {
      const { G, call } = legacy(OLD);
      const p = await call({ action: 'pull' });
      const pulled = (p.tables as Record<string, Tab>).Cha;
      expect(pulled.headers).toEqual([
        'Mã',
        'Họ tên',
        'Phụ',
        'Ghi chú',
        'Xóa',
        'Sửa lúc',
        'Ghi chú đồng bộ',
      ]);
      expect(pulled.rows.map((r) => r.slice(0, 4))).toEqual([
        ['p1', 'A', 'x1', 'n1'],
        ['p2', 'B', 'x2', 'n2'],
        ['p3', 'C', 'x3', 'n3'],
      ]);
      expect(G.headers('Cha')).toEqual(OLD); // pull không ghi gì

      const r = await call({
        action: 'snapshot',
        digest: p.digest,
        tables: {
          Cha: tab(PARENTS2, [row('p1', 'A', 'n1'), row('p2', 'B2', 'n2'), row('p3', 'C', 'n3')]),
        },
        backup: '{}',
      });
      expect(r).toMatchObject({ ok: true });
      expect(G.headers('Cha')).toEqual([
        'Mã',
        'Họ tên',
        'Phụ',
        'Ghi chú',
        'Xóa',
        'Sửa lúc',
        'Ghi chú đồng bộ',
      ]);
      expect(G.rows('Cha').map((x) => [x[0], x[1], x[2], x[3]])).toEqual([
        ['p1', 'A', 'x1', 'n1'],
        ['p2', 'B2', 'x2', 'n2'],
        ['p3', 'C', 'x3', 'n3'],
      ]);
      // digest sau khi ghi khớp lần pull kế tiếp
      expect((await call({ action: 'pull' })).digest).toBe(r.digest);
    });

    it('trang có cả tiêu đề cũ lẫn mới: cột cũ là cột người dùng, không bị đổi tên hay ghi đè', async () => {
      const head = ['Mã', 'Tên', 'Họ tên', 'Ghi chú', 'Xóa', 'Sửa lúc', 'Ghi chú đồng bộ'];
      const { G, call } = legacy(head);
      const p = await call({ action: 'pull' });
      expect((p.tables as Record<string, Tab>).Cha.headers).toEqual(head);
      await call({
        action: 'snapshot',
        digest: p.digest,
        tables: {
          Cha: tab(PARENTS2, [row('p1', 'M1', 'n1'), row('p2', 'M2', 'n2'), row('p3', 'M3', 'n3')]),
        },
        backup: '{}',
      });
      expect(G.headers('Cha')).toEqual(head);
      expect(G.rows('Cha').map((x) => [x[1], x[2]])).toEqual([
        ['A', 'M1'],
        ['B', 'M2'],
        ['C', 'M3'],
      ]);
    });
  });
});
