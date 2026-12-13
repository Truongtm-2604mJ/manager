import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildGas, PLAN_GAS_TABLES, planGas } from '../../scripts/build-gas';
import { CHILDREN, KINDS, PARENTS } from '../../scripts/gas-sample-tables';
import { headersOf } from '../../src/core/sheet/cells';
import type { Cell } from '../../src/core/sheet/types';
import { parseConnection } from '../../src/core/sync/transport';
import { FAKE_URL, makeGoogle, midnight, type FakeGoogleOptions } from '../helpers/fake-google';

const CODE = planGas();
const T = Date.parse('2026-12-12T03:00:00.000Z');

function boot(opts: FakeGoogleOptions = {}) {
  const clock = { t: T };
  const G = makeGoogle({ now: () => clock.t, ...opts });
  G.run(CODE);
  const conn = G.conn();
  const call = (body: Record<string, unknown>) => G.post({ key: conn.key, ...body });
  return { G, conn, call, clock };
}

type Tab = { headers: Cell[]; rows: Cell[][] };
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
    expect(G.format('Loại', 2, 'Số lần')).toBe('0');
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

  it("Review Focus 5: chuỗi =1+1, +5, -x, @a, 'quoted ở cột chữ ghi nguyên văn, đọc lại nguyên văn, lần hai không đổi", async () => {
    const { G, call } = boot();
    const evil = ['=1+1', '+5', '-x', '@a', "'quoted", '=HYPERLINK("http://x")', '- việc 1'];
    const tables = {
      Cha: tab(
        PARENTS,
        evil.map((s, i) => row(`p${i}`, s, s)),
      ),
    };
    await snap(call, tables, { sheets: { 'Tổng quan': [evil] }, guide: [[evil[0]], ['Dòng hai']] });
    // Trên trang: đúng chuỗi người dùng gõ, không dấu nháy thêm, không thành công thức.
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
    expect(G.format('Loại', 2, 'Số lần')).toBe('0');
    expect(G.value('Loại', 2, 'Số lần')).toBe('=1+1');
  });

  it('Review Focus 2: 2026-11, 0012, 1 ở cột chữ giữ nguyên, kể cả khi định dạng ô bị mất', async () => {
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

  it('I1 cột người dùng tự thêm có dữ liệu không mất khi đồng bộ thường; đi theo dòng (theo Mã)', async () => {
    const { G, call } = boot();
    await snap(call, { Cha: tab(PARENTS, [row('p1', 'A', ''), row('p2', 'B', '')]) });
    // Người dùng thêm cột "Riêng" ở cuối và một cột không tiêu đề.
    G.edit('Cha', 1, 8, 'Riêng');
    G.edit('Cha', G.find('Cha', 'Mã', 'p2'), 8, 'của B');
    G.edit('Cha', G.find('Cha', 'Mã', 'p1'), 9, 'lề A');
    // App chèn dòng mới đứng trước và sửa p2: các dòng dời xuống.
    const r = await snap(call, {
      Cha: tab(PARENTS, [row('p0', '0', ''), row('p1', 'A', ''), row('p2', 'B', 'sửa')]),
    });
    expect(r.ok).toBe(true);
    expect(G.headers('Cha')).toEqual([...headersOf(PARENTS), '', 'Riêng']);
    expect(G.value('Cha', G.find('Cha', 'Mã', 'p2'), 8)).toBe('của B');
    expect(G.value('Cha', G.find('Cha', 'Mã', 'p2'), 'Ghi chú')).toBe('sửa');
    expect(G.value('Cha', G.find('Cha', 'Mã', 'p1'), 9)).toBe('lề A');
    expect(G.value('Cha', G.find('Cha', 'Mã', 'p0'), 8)).toBe('');
    // Máy xóa p2: chữ ở cột thêm không mất, giữ ở dòng cuối (cột dữ liệu trống, app bỏ qua).
    await snap(call, { Cha: tab(PARENTS, [row('p0', '0', ''), row('p1', 'A', '')]) });
    expect(G.find('Cha', 'Mã', 'p2')).toBe(-1);
    expect(G.find('Cha', 'Riêng', 'của B')).toBeGreaterThan(0);
    expect(G.value('Cha', G.find('Cha', 'Mã', 'p1'), 9)).toBe('lề A');
  });

  it('I1 cột người dùng tự thêm không mất khi bố cục đổi buộc dựng lại trang', async () => {
    const { G, call } = boot();
    const h = headersOf(PARENTS);
    const old = h.filter((x) => x !== 'Ghi chú'); // bản app cũ chưa có cột Ghi chú (optional)
    await snap(call, {
      Cha: {
        headers: old,
        rows: [
          ['p1', 'A', '', '', ''],
          ['p2', 'B', '', '', ''],
        ],
      },
    });
    G.edit('Cha', 1, 2, 'Tên'); // không đổi
    G.edit('Cha', 1, 6, 'Riêng');
    G.edit('Cha', G.find('Cha', 'Mã', 'p1'), 6, 12);
    G.edit('Cha', G.find('Cha', 'Mã', 'p2'), 6, 'của B');
    G.addRow('Cha', { Tên: 'Gõ tay', Riêng: 'dòng mới' }); // chưa có Mã: ghép theo nội dung
    const r = await snap(call, {
      Cha: tab(PARENTS, [row('p1', 'A', 'ghi'), row('p2', 'B', ''), row('p3', 'Gõ tay', '')]),
    });
    expect(r.ok).toBe(true);
    expect(G.headers('Cha')).toEqual([...h, 'Riêng']);
    expect(G.value('Cha', G.find('Cha', 'Mã', 'p1'), 'Riêng')).toBe(12);
    expect(G.value('Cha', G.find('Cha', 'Mã', 'p2'), 'Riêng')).toBe('của B');
    expect(G.value('Cha', G.find('Cha', 'Mã', 'p3'), 'Riêng')).toBe('dòng mới');
    expect(G.value('Cha', G.find('Cha', 'Mã', 'p1'), 'Ghi chú')).toBe('ghi');
    expect(G.rows('Cha')).toHaveLength(3);
  });

  it('N1 công thức ở cột người dùng thêm: giữ khi đồng bộ thường, khi dòng dời chỗ, tham chiếu theo dòng', async () => {
    const { G, call } = boot();
    await snap(call, { Cha: tab(PARENTS, [row('p1', 'A', ''), row('p2', 'B', '')]) });
    G.edit('Cha', 1, 7, 'Độ dài');
    G.edit('Cha', 2, 7, '=LEN(B2)');
    G.edit('Cha', 3, 7, '=LEN(B3)*$H$1');
    expect(G.formula('Cha', 2, 7)).toBe('=LEN(B2)');
    // Đồng bộ thường (sửa p2, không dòng nào dời): ô công thức không bị ghi lại.
    await snap(call, { Cha: tab(PARENTS, [row('p1', 'A', ''), row('p2', 'B', 'sửa')]) });
    expect(G.formula('Cha', 2, 7)).toBe('=LEN(B2)');
    expect(G.formula('Cha', 3, 7)).toBe('=LEN(B3)*$H$1');
    // App chèn p0 đứng đầu: các dòng dời xuống, công thức đi theo dòng của nó.
    await snap(call, {
      Cha: tab(PARENTS, [row('p0', '0', ''), row('p1', 'A', ''), row('p2', 'B', 'sửa')]),
    });
    expect(G.formula('Cha', G.find('Cha', 'Mã', 'p1'), 7)).toBe('=LEN(B3)');
    expect(G.formula('Cha', G.find('Cha', 'Mã', 'p2'), 7)).toBe('=LEN(B4)*$H$1');
    expect(G.formula('Cha', G.find('Cha', 'Mã', 'p0'), 7)).toBe('');
    expect(G.value('Cha', G.find('Cha', 'Mã', 'p0'), 7)).toBe('');
  });

  it('N1 công thức ở cột người dùng thêm giữ khi dựng lại trang, vẫn trỏ đúng cột theo tiêu đề', async () => {
    const { G, call } = boot();
    const h = headersOf(PARENTS);
    const old = h.filter((x) => x !== 'Ghi chú');
    await snap(call, {
      Cha: {
        headers: old,
        rows: [
          ['p1', 'A', '', '', ''],
          ['p2', 'Bb', '', '', ''],
        ],
      },
    });
    G.edit('Cha', 1, 6, 'Độ dài');
    G.edit('Cha', 2, 6, '=LEN(B2)+F1*0'); // B = Tên, F = chính cột này (dòng tiêu đề)
    G.edit('Cha', 3, 6, '=LEN(B3)');
    await snap(call, {
      Cha: tab(PARENTS, [row('p0', '0', ''), row('p1', 'A', 'g'), row('p2', 'Bb', '')]),
    });
    expect(G.headers('Cha')).toEqual([...h, 'Độ dài']);
    // Cột thêm giờ ở G; Tên vẫn là B; tham chiếu tới chính cột thêm đổi theo.
    expect(G.formula('Cha', G.find('Cha', 'Mã', 'p1'), 7)).toBe('=LEN(B3)+G2*0');
    expect(G.formula('Cha', G.find('Cha', 'Mã', 'p2'), 7)).toBe('=LEN(B4)');
  });

  it("N1 chữ '007 ở cột người dùng thêm (ô không '@') vẫn là chữ 007 khi dòng dời chỗ", async () => {
    const { G, call } = boot();
    await snap(call, { Cha: tab(PARENTS, [row('p1', 'A', ''), row('p2', 'B', '')]) });
    G.edit('Cha', 1, 7, 'Mã riêng');
    G.edit('Cha', 2, 7, "'007");
    G.edit('Cha', 3, 7, "'=x");
    G.edit('Cha', 3, 8, 12.5);
    expect(G.value('Cha', 2, 7)).toBe('007');
    await snap(call, { Cha: tab(PARENTS, [row('p1', 'A', 'sửa'), row('p2', 'B', '')]) });
    expect(G.value('Cha', 2, 7)).toBe('007'); // không dời: không đụng tới
    await snap(call, {
      Cha: tab(PARENTS, [row('p0', '0', ''), row('p1', 'A', 'sửa'), row('p2', 'B', '')]),
    });
    expect(G.value('Cha', G.find('Cha', 'Mã', 'p1'), 7)).toBe('007');
    expect(G.value('Cha', G.find('Cha', 'Mã', 'p2'), 7)).toBe('=x');
    expect(G.formula('Cha', G.find('Cha', 'Mã', 'p2'), 7)).toBe('');
    expect(G.value('Cha', G.find('Cha', 'Mã', 'p2'), 8)).toBe(12.5);
  });

  it('M-b dòng gõ tay chưa có Mã ghép theo nội dung đã chuẩn hóa (9:00 = 09:00)', async () => {
    const { G, call } = boot();
    await snap(call, {
      Cha: tab(PARENTS, [row('p1', 'A', '')]),
      Con: tab(CHILDREN, [row('c1', 'A', 'Một', '2026-12-01', '08:00')]),
    });
    G.edit('Con', 1, 9, 'Riêng');
    G.addRow('Con', {
      Cha: 'A',
      'Tiêu đề': 'Hai',
      Ngày: '02/12/2026',
      Giờ: '9:00',
      Riêng: 'của dòng hai',
    });
    await snap(call, {
      Con: tab(CHILDREN, [
        row('c0', 'A', 'Không', '2026-11-30', ''),
        row('c1', 'A', 'Một', '2026-12-01', '08:00'),
        row('c2', 'A', 'Hai', '2026-12-02', '09:00'),
      ]),
    });
    expect(G.value('Con', G.find('Con', 'Mã', 'c2'), 'Riêng')).toBe('của dòng hai');
    expect(G.rows('Con')).toHaveLength(3);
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

  it('menu có Mã kết nối; hộp thoại hiện <url>#<key> đúng dạng app nhận', () => {
    const { G, conn } = boot();
    G.call('onOpen');
    expect(G.menus).toHaveLength(1);
    expect(G.menus[0].name).toBe('Manager');
    expect(G.menus[0].items).toContainEqual(['Mã kết nối cho điện thoại', 'showConnection']);
    G.call('showConnection');
    const html = G.dialogs[0].html;
    const code = `${FAKE_URL}#${conn.key}`;
    expect(html).toContain(code);
    expect(parseConnection(code)).toEqual({ url: FAKE_URL, key: conn.key });
    G.call('resetKey');
    expect(G.props.APP_KEY).not.toBe(conn.key);
    expect(G.dialogs[1].html).toContain(`${FAKE_URL}#${G.props.APP_KEY}`);
  });

  it('bản dựng: SPEC đúng bảng mẫu, không import/export, từ chối tên trang trùng hoặc dành riêng', () => {
    expect(CODE).not.toMatch(/^\s*(import|export)\s/m);
    const G = makeGoogle();
    G.run(CODE);
    const spec = G.evaluate('SPEC') as { sheets: { name: string; headers: string[] }[] };
    expect(spec.sheets.map((s) => s.name)).toEqual(PLAN_GAS_TABLES.map((t) => t.sheet));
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
});
