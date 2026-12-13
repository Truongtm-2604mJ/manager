// Hồi quy của lượt rà soát cuối phase 2: Sheet bị sửa lúc script đang ghi, số dòng nguồn khi dùng bản đã lưu,
// máy trống đồng bộ trước khi khôi phục. Chạy bản dựng `.gs` thật trên Google giả lập.
import { describe, expect, it } from 'vitest';
import { gasFor } from '../../scripts/build-gas';
import { SAMPLE_TABLES } from '../../scripts/gas-sample-tables';
import { SYNC_KEYS } from '../../src/core/sync/engine';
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
const rec = (id: string, f: Record<string, unknown>): Rec => ({
  id,
  createdAt: T0,
  updatedAt: T0,
  ...f,
});
const world = (local: Record<string, Rec[]>) =>
  makeWorld({ code: CODE, tables: SAMPLE_TABLES, stores: STORES, backup: BACKUP }, local);

describe('rà soát cuối phase 2', () => {
  it('NFR-REL-01 sửa tay trong lúc snapshot đang ghi: lần sau không ghi đè', async () => {
    const w = await world({
      parents: [rec('p1', { name: 'A', note: '' }), rec('p2', { name: 'B', note: '' })],
    });
    await w.run();
    const ctx = (w.G as unknown as { context: Record<string, (...a: unknown[]) => unknown> })
      .context;
    const orig = ctx.order_;
    let once = true;
    ctx.order_ = (...a: unknown[]) => {
      if (once) {
        once = false;
        w.G.edit('Cha', w.G.find('Cha', 'Mã', 'p1'), 'Ghi chú', 'SỬA TRÊN SHEET');
      }
      return orig(...a);
    };
    w.tick();
    await w.store.put<Rec>('parents', { ...(w.store.get('parents', 'p2') as Rec), note: 'máy 1' });
    await w.sync.markDirty();
    await w.run();
    expect(w.G.value('Cha', w.G.find('Cha', 'Mã', 'p1'), 'Ghi chú')).toBe('SỬA TRÊN SHEET');
    // Bản đã lưu không được giữ: nó thiếu sửa đó.
    expect(await w.kv.get(SYNC_KEYS.cache)).toBeUndefined();

    w.tick();
    await w.store.put<Rec>('parents', { ...(w.store.get('parents', 'p2') as Rec), note: 'máy 2' });
    await w.sync.markDirty();
    w.tick();
    await w.run();
    expect(w.G.value('Cha', w.G.find('Cha', 'Mã', 'p1'), 'Ghi chú')).toBe('SỬA TRÊN SHEET');
    expect((w.store.get('parents', 'p1') as Rec).note).toBe('SỬA TRÊN SHEET');
  });

  async function rejectedMid() {
    const w = await world({
      parents: [rec('p1', { name: 'A', note: '' })],
      children: [
        rec('c1', { parentId: 'p1', title: 't1', day: '2026-12-10', at: '' }),
        rec('c2', { parentId: 'p1', title: 't2', day: '2026-12-11', at: '' }),
        rec('c3', { parentId: 'p1', title: 't3', day: '2026-12-12', at: '' }),
      ],
    });
    await w.run();
    // Cột người dùng, dòng trống chèn giữa c2 và c3, rồi c2 thành dòng sai.
    w.G.edit('Con', 1, 9, 'Riêng');
    w.G.edit('Con', w.G.find('Con', 'Mã', 'c2'), 9, 'của c2');
    const s = w.G.raw('Con');
    for (const g of [s.vals, s.forms, s.fmts, s.dvs] as unknown[][]) g.splice(3, 0, []);
    w.tick();
    w.G.edit('Con', w.G.find('Con', 'Mã', 'c2'), 'Giờ', '25:99');
    w.tick();
    const r2 = await w.run();
    expect(r2.rejected).toHaveLength(1);
    return w;
  }

  it('FR-DATA-03 dòng bị từ chối + bản đã lưu: số dòng nguồn không rơi vào dòng trống, cột riêng còn nguyên', async () => {
    const w = await rejectedMid();
    w.tick();
    await w.store.put<Rec>('children', {
      ...(w.store.get('children', 'c1') as Rec),
      title: 't1 máy',
    });
    await w.sync.markDirty();
    const before = w.sent.length;
    w.tick();
    await w.run();
    // Có dòng bị từ chối: phải pull lại để có số dòng thật, không dùng bản đã lưu.
    expect(w.sent.slice(before).map((x) => x.action)).toContain('pull');
    const all = w.G.raw('Con').vals.flat().map(String);
    expect(all).toContain('của c2');
    const r = w.G.find('Con', 'Mã', 'c2');
    expect(w.G.value('Con', r, 'Giờ')).toBe('25:99');
    expect(w.G.value('Con', r, 'Riêng')).toBe('của c2');
  });

  it('FR-DATA-03 M4-2 dòng trống chèn giữa Sheet giữa pull và snapshot → xung đột, không ghi sai dòng', async () => {
    const w = await world({
      parents: [rec('p1', { name: 'A', note: '' })],
      children: [
        rec('c1', { parentId: 'p1', title: 't1', day: '2026-12-10', at: '' }),
        rec('c2', { parentId: 'p1', title: 't2', day: '2026-12-11', at: '' }),
        rec('c3', { parentId: 'p1', title: 't3', day: '2026-12-12', at: '' }),
      ],
    });
    await w.run();
    w.G.edit('Con', 1, 9, 'Riêng');
    w.G.edit('Con', w.G.find('Con', 'Mã', 'c2'), 9, 'của c2');
    w.tick();
    w.G.edit('Con', w.G.find('Con', 'Mã', 'c2'), 'Giờ', '25:99');
    // Dòng trống (hoặc chỉ có cột người dùng) chèn giữa lần pull và snapshot.
    for (const userOnly of [false, true]) {
      let injected = 0;
      w.hooks.before = (req) => {
        if (req.action !== 'snapshot' || injected++ > 0) return;
        const s = w.G.raw('Con');
        const row: unknown[] = [];
        if (userOnly) row[8] = 'ghi chú riêng';
        for (const g of [s.vals, s.forms, s.fmts, s.dvs] as unknown[][])
          g.splice(3, 0, g === s.vals ? row : []);
      };
      w.tick();
      await w.store.put<Rec>('children', {
        ...(w.store.get('children', 'c1') as Rec),
        title: `t1 ${userOnly}`,
      });
      await w.sync.markDirty();
      const n0 = w.snaps().length;
      await w.run();
      expect(w.snaps().length - n0).toBe(2); // lần bị xung đột, lần làm lại
      w.hooks.before = undefined;
      const all = w.G.raw('Con').vals.flat().map(String);
      expect(all).toContain('của c2');
      expect(injected).toBeGreaterThan(0);
      const r = w.G.find('Con', 'Mã', 'c2');
      expect(w.G.value('Con', r, 'Riêng')).toBe('của c2');
    }
  });

  it('FR-DATA-08 máy trống đồng bộ trước khi khôi phục: bản sao lưu cũ trên Sheet không bị thay', async () => {
    const w = await world({
      parents: [rec('p1', { name: 'A', note: '' }), rec('p2', { name: 'B', note: '' })],
      kinds: [rec('k1', { name: 'Mẫu', level: 'low', done: false, count: 1, score: 1 })],
    });
    await w.run();
    const full = w.G.raw('_Sao lưu')
      .vals.map((r) => String(r?.[1] ?? ''))
      .join('');
    expect(full).toContain('Mẫu');
    // Máy mới, rỗng, cùng Sheet.
    const phone = await w.device({});
    await phone.run();
    const mid = w.snaps().at(-1)!;
    expect(mid.backup).toBeUndefined();
    expect(mid.keepBackup).toBe(true);
    const after = w.G.raw('_Sao lưu')
      .vals.map((r) => String(r?.[1] ?? ''))
      .join('');
    expect(after).toBe(full);
    expect(after).toContain('Mẫu');
  });
});
