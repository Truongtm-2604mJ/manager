import { describe, expect, it } from 'vitest';
import type { BaseRecord } from '../../../src/core/storage/types';
import { headersOf } from '../../../src/core/sheet/cells';
import type { TableDef } from '../../../src/core/sheet/types';
import { merge } from '../../../src/core/sync/merge';
import type { Base, PulledTables } from '../../../src/core/sync/types';
import {
  CHILDREN,
  DAYS,
  PARENTS,
  T0,
  TABLES,
  TECH,
  addRow,
  clone,
  col,
  emptySheet,
  rec,
  rowOf,
  setCell,
} from './fixtures';

type Store = Record<string, BaseRecord[]>;

/** Mô phỏng máy + Sheet qua nhiều lần đồng bộ. */
function world(local: Store) {
  const w = {
    local: { parents: [], children: [], days: [], ...local } as Store,
    trashed: { parents: [], children: [], days: [] } as Store,
    base: null as Base | null,
    sheet: {} as PulledTables,
    seq: 0,
    sync(pulled: PulledTables, at: string, opts: { pulledAt?: string } = {}) {
      const res = merge({
        tables: TABLES,
        local: w.local,
        trashed: w.trashed,
        pulled,
        pulledAt: opts.pulledAt ?? at,
        base: w.base,
        now: at,
        newId: (p) => `${p}_new${++w.seq}`,
      });
      for (const op of res.ops) {
        const list = w.local[op.store];
        if (op.put) {
          const id = String(op.put.id);
          const old = list.find((r) => r.id === id);
          const next = { ...op.put, createdAt: old?.createdAt ?? at, updatedAt: at } as BaseRecord;
          w.trashed[op.store] = w.trashed[op.store].filter((r) => r.id !== id);
          w.local[op.store] = old ? list.map((r) => (r.id === id ? next : r)) : [...list, next];
        } else if (op.trash) {
          const r = list.find((x) => x.id === op.trash);
          if (!r) throw new Error(`trash of unknown ${op.trash}`);
          w.local[op.store] = list.filter((x) => x.id !== op.trash);
          w.trashed[op.store].push({ ...r, deletedAt: at });
        }
      }
      w.base = res.base;
      w.sheet = res.tables;
      return res;
    },
    edit(fn: (t: PulledTables) => void): PulledTables {
      const t = clone(w.sheet);
      fn(t);
      return t;
    },
    get(store: string, id: string): Record<string, unknown> | undefined {
      return w.local[store].find((r) => r.id === id) as Record<string, unknown> | undefined;
    },
  };
  return w;
}

const T1 = '2026-12-02T00:00:00.000Z';
const T2 = '2026-12-03T00:00:00.000Z';
const T3 = '2026-12-04T00:00:00.000Z';
const T4 = '2026-12-05T00:00:00.000Z';

function seed() {
  return world({
    parents: [rec('p_a', { name: 'Dự án A', note: 'ghi chú A' }), rec('p_b', { name: 'Dự án B' })],
    children: [
      rec('c_1', { parentId: 'p_a', title: 'Việc 1', day: '2026-12-10', at: '08:00' }),
      rec('c_2', { parentId: 'p_b', title: 'Việc 2', day: '2026-12-11', at: '' }),
    ],
    days: [rec('2026-12-10', { day: '2026-12-10', body: 'Nhật ký' })],
  });
}

/** Lần đầu đồng bộ với Sheet trống. */
function seeded() {
  const w = seed();
  w.sync({}, T1);
  return w;
}

describe('core/sync/merge', () => {
  it('FR-DATA-02 lần đầu máy có dữ liệu, Sheet trống → gửi đủ, mốc có mọi dòng', () => {
    const w = seed();
    const res = w.sync({}, T1);
    expect(res.ops).toEqual([]);
    expect(res.changedPhone).toBe(0);
    expect(Object.keys(res.tables)).toEqual(['Cha', 'Con', 'Ngày']);
    expect(res.tables['Cha'].headers).toEqual([
      TECH.id,
      'Tên',
      'Ghi chú',
      TECH.del,
      TECH.stamp,
      TECH.note,
    ]);
    expect(res.tables['Cha'].rows).toEqual([
      ['p_a', 'Dự án A', 'ghi chú A', '', '', ''],
      ['p_b', 'Dự án B', '', '', '', ''],
    ]);
    expect(res.tables['Con'].rows).toEqual([
      ['c_1', 'Dự án A', 'Việc 1', '2026-12-10', '08:00', '', '', ''],
      ['c_2', 'Dự án B', 'Việc 2', '2026-12-11', '', '', '', ''],
    ]);
    expect(res.base.at).toBe(T1);
    expect(res.base.rows).toEqual({
      parents: { p_a: ['Dự án A', 'ghi chú A'], p_b: ['Dự án B', ''] },
      children: {
        c_1: ['Dự án A', 'Việc 1', '2026-12-10', '08:00'],
        c_2: ['Dự án B', 'Việc 2', '2026-12-11', ''],
      },
      days: { '2026-12-10': ['2026-12-10', 'Nhật ký'] },
    });
    expect(res.report).toMatchObject({ toSheet: 5, fromSheet: 0, created: 0, deleted: 0 });
    expect(res.report.rejected).toEqual([]);
    expect(res.report.ignoredSheets).toEqual([]);
  });

  it('NFR-REL-03 bản ghi tạo ở máy đã lên Sheet nhưng mốc chưa lưu → một dòng, không trash', () => {
    const w = seeded();
    const baseBefore = w.base;
    w.local.parents.push(rec('p_c', { name: 'Dự án C' }, T2));
    const lost = w.sync(
      w.edit(() => undefined),
      T2,
    ); // snapshot đã ghi Sheet, rồi lỗi mạng
    const sheetAfter = lost.tables;
    w.base = baseBefore; // mốc không được lưu
    const res = w.sync(clone(sheetAfter), T3);
    expect(res.ops).toEqual([]);
    expect(res.changedPhone).toBe(0);
    expect(res.report.deleted).toBe(0);
    expect(res.tables['Cha'].rows.filter((r) => r[0] === 'p_c')).toHaveLength(1);
    expect(res.tables['Cha'].rows).toHaveLength(3);
    expect(Object.keys(res.base.rows.parents).sort()).toEqual(['p_a', 'p_b', 'p_c']);
  });

  it('FR-DATA-03 lần hai không đổi gì → không có thao tác', () => {
    const w = seeded();
    const res = w.sync(clone(w.sheet), T2);
    expect(res.ops).toEqual([]);
    expect(res.tables).toEqual(w.sheet);
  });

  it('FR-DATA-03 chỉ Sheet đổi → máy nhận', () => {
    const w = seeded();
    const res = w.sync(
      w.edit((t) => setCell(t, 'Con', 'c_1', 'Tiêu đề', 'Việc 1 sửa')),
      T2,
    );
    expect(res.ops).toEqual([
      {
        store: 'children',
        put: {
          id: 'c_1',
          createdAt: T0,
          updatedAt: T0,
          parentId: 'p_a',
          title: 'Việc 1 sửa',
          day: '2026-12-10',
          at: '08:00',
        },
      },
    ]);
    expect(res.changedPhone).toBe(1);
    expect(res.report.fromSheet).toBe(1);
    expect(res.base.rows.children.c_1[1]).toBe('Việc 1 sửa');
    expect(rowOf(res.tables, 'Con', 'c_1')[2]).toBe('Việc 1 sửa');
  });

  it('FR-DATA-03 chỉ máy đổi → Sheet nhận', () => {
    const w = seeded();
    const pulled = clone(w.sheet);
    w.local.children[0] = { ...w.local.children[0], title: 'Máy sửa', updatedAt: T2 } as BaseRecord;
    const res = w.sync(pulled, T3);
    expect(res.ops).toEqual([]);
    expect(rowOf(res.tables, 'Con', 'c_1')[2]).toBe('Máy sửa');
    expect(res.base.rows.children.c_1[1]).toBe('Máy sửa');
  });

  it('FR-DATA-03 cả hai đổi, Sheet sửa sau → Sheet thắng', () => {
    const w = seeded();
    w.local.children[0] = { ...w.local.children[0], title: 'Máy sửa', updatedAt: T2 } as BaseRecord;
    const pulled = w.edit((t) => {
      setCell(t, 'Con', 'c_1', 'Tiêu đề', 'Sheet sửa');
      setCell(t, 'Con', 'c_1', TECH.stamp, T3);
    });
    const res = w.sync(pulled, T4);
    expect(res.ops).toHaveLength(1);
    expect(res.ops[0].put).toMatchObject({ id: 'c_1', title: 'Sheet sửa' });
    expect(res.report.overwrittenPhone).toBe(1);
    expect(res.report.overwrittenSheet).toBe(0);
  });

  it('FR-DATA-03 cả hai đổi, máy sửa sau → máy thắng', () => {
    const w = seeded();
    w.local.children[0] = { ...w.local.children[0], title: 'Máy sửa', updatedAt: T3 } as BaseRecord;
    const pulled = w.edit((t) => {
      setCell(t, 'Con', 'c_1', 'Tiêu đề', 'Sheet sửa');
      setCell(t, 'Con', 'c_1', TECH.stamp, T2);
    });
    const res = w.sync(pulled, T4);
    expect(res.ops).toEqual([]);
    expect(rowOf(res.tables, 'Con', 'c_1')[2]).toBe('Máy sửa');
    expect(res.report.overwrittenSheet).toBe(1);
    expect(res.report.overwrittenPhone).toBe(0);
  });

  it('FR-DATA-03 cả hai đổi, Sửa lúc cũ hơn mốc → dùng thời điểm pull; bằng nhau → Sheet thắng', () => {
    const w = seeded();
    w.local.children[0] = { ...w.local.children[0], title: 'Máy sửa', updatedAt: T3 } as BaseRecord;
    const pulled = w.edit((t) => {
      setCell(t, 'Con', 'c_1', 'Tiêu đề', 'Sheet sửa');
      setCell(t, 'Con', 'c_1', TECH.stamp, T0); // cũ hơn mốc T1 → bỏ qua
    });
    const res = w.sync(pulled, T4, { pulledAt: T3 });
    expect(res.ops[0]?.put).toMatchObject({ title: 'Sheet sửa' });
  });

  for (const mark of ['x', 'X', 'xóa', 'Xoá', 'có', 'yes', 'TRUE', '1', ' x ']) {
    it(`FR-DATA-03 dấu Xóa "${mark}" → thao tác trash, dòng rơi khỏi Sheet`, () => {
      const w = seeded();
      const res = w.sync(
        w.edit((t) => setCell(t, 'Con', 'c_1', TECH.del, mark)),
        T2,
      );
      expect(res.ops).toEqual([{ store: 'children', trash: 'c_1' }]);
      expect(res.report.deleted).toBe(1);
      expect(res.tables['Con'].rows.map((r) => r[0])).toEqual(['c_2']);
      expect(res.base.rows.children.c_1).toBeUndefined();
    });
  }

  it('FR-DATA-03 dấu Xóa kiểu bool true cũng xóa', () => {
    const w = seeded();
    const res = w.sync(
      w.edit((t) => setCell(t, 'Con', 'c_1', TECH.del, true)),
      T2,
    );
    expect(res.ops).toEqual([{ store: 'children', trash: 'c_1' }]);
  });

  it('FR-DATA-03 máy đã xóa, Sheet không đổi → dòng rơi khỏi Sheet', () => {
    const w = seeded();
    const pulled = clone(w.sheet);
    const [c1] = w.local.children.splice(0, 1);
    w.trashed.children.push({ ...c1, deletedAt: T2 });
    const res = w.sync(pulled, T3);
    expect(res.ops).toEqual([]);
    expect(res.tables['Con'].rows.map((r) => r[0])).toEqual(['c_2']);
    expect(res.base.rows.children.c_1).toBeUndefined();
  });

  it('FR-DATA-03 máy đã xóa (vào thùng rác), Sheet có sửa → máy nhận lại', () => {
    const w = seeded();
    const pulled = w.edit((t) => setCell(t, 'Con', 'c_1', 'Tiêu đề', 'Sheet sửa'));
    const [c1] = w.local.children.splice(0, 1);
    w.trashed.children.push({ ...c1, extra: 'giữ', deletedAt: T2 } as BaseRecord);
    const res = w.sync(pulled, T3);
    expect(res.ops).toHaveLength(1);
    const put = res.ops[0].put!;
    expect(put).toMatchObject({ id: 'c_1', title: 'Sheet sửa', extra: 'giữ', createdAt: T0 });
    expect('deletedAt' in put).toBe(false);
    expect(res.report.created).toBe(1);
    expect(rowOf(res.tables, 'Con', 'c_1')[2]).toBe('Sheet sửa');
    expect(w.get('children', 'c_1')).toMatchObject({ title: 'Sheet sửa' });
  });

  it('FR-DATA-03 máy đã xóa hẳn, Sheet có sửa → tạo lại với mã cũ', () => {
    const w = seeded();
    const pulled = w.edit((t) => setCell(t, 'Con', 'c_1', 'Tiêu đề', 'Sheet sửa'));
    w.local.children.splice(0, 1);
    const res = w.sync(pulled, T3);
    expect(res.ops).toEqual([
      {
        store: 'children',
        put: { id: 'c_1', parentId: 'p_a', title: 'Sheet sửa', day: '2026-12-10', at: '08:00' },
      },
    ]);
  });

  it('NFR-REL-01 dòng bị xóa tay khỏi Sheet → máy ghi lại', () => {
    const w = seeded();
    const res = w.sync(
      w.edit((t) => {
        t['Con'].rows = t['Con'].rows.filter((r) => r[0] !== 'c_1');
      }),
      T2,
    );
    expect(res.ops).toEqual([]);
    expect(res.tables['Con'].rows.map((r) => r[0])).toEqual(['c_1', 'c_2']);
    expect(res.base.rows.children.c_1).toBeDefined();
  });

  it('NFR-REL-01 chưa có mốc → Sheet thắng, không có thao tác trash nào', () => {
    const w = seeded();
    const pulled = w.edit((t) => {
      setCell(t, 'Cha', 'p_a', 'Tên', 'Tên trên Sheet');
      t['Con'].rows = t['Con'].rows.filter((r) => r[0] !== 'c_2'); // thiếu dòng: không xóa
    });
    // máy cũng sửa sau đó, nhưng chưa có mốc → Sheet vẫn thắng
    w.local.children[0] = { ...w.local.children[0], title: 'Máy sửa', updatedAt: T4 } as BaseRecord;
    w.base = null;
    const res = w.sync(pulled, T3);
    expect(res.ops.filter((o) => o.trash)).toEqual([]);
    expect(res.report.rejected).toEqual([]);
    expect(res.ops).toEqual([
      { store: 'parents', put: expect.objectContaining({ id: 'p_a', name: 'Tên trên Sheet' }) },
      {
        store: 'children',
        put: expect.objectContaining({ id: 'c_1', parentId: 'p_a', title: 'Việc 1' }),
      },
    ]);
    expect(res.tables['Con'].rows.map((r) => r[0])).toEqual(['c_1', 'c_2']);
    expect(rowOf(res.tables, 'Con', 'c_1')[1]).toBe('Tên trên Sheet');
  });

  it('NFR-REL-01 máy mới trống, chưa có mốc → nhận đủ dữ liệu, giữ nguyên mã', () => {
    const src = seeded();
    const w = world({});
    const res = w.sync(clone(src.sheet), T2);
    expect(res.report.created).toBe(5);
    expect(res.ops.map((o) => o.put?.id)).toEqual(['p_a', 'p_b', 'c_1', 'c_2', '2026-12-10']);
    expect(w.get('children', 'c_1')).toMatchObject({ parentId: 'p_a', title: 'Việc 1' });
    expect(res.tables).toEqual(src.sheet);
  });

  it('dòng sai → giữ trên Sheet kèm lý do, mốc dòng đó giữ như cũ', () => {
    const w = seeded();
    const oldBase = w.base!.rows.children.c_1;
    const pulled = w.edit((t) => {
      setCell(t, 'Con', 'c_1', 'Giờ', '25:99');
      setCell(t, 'Con', 'c_1', TECH.stamp, T2);
    });
    const res = w.sync(pulled, T3);
    expect(res.ops).toEqual([]);
    expect(res.report.rejected).toEqual([
      { sheet: 'Con', line: 2, error: 'Giờ: phải có dạng HH:MM' },
    ]);
    expect(res.base.rows.children.c_1).toEqual(oldBase);
    const rows = res.tables['Con'].rows;
    expect(rows.map((r) => r[0])).toEqual(['c_2', 'c_1']);
    expect(rows[1]).toEqual([
      'c_1',
      'Dự án A',
      'Việc 1',
      '2026-12-10',
      '25:99',
      '',
      '',
      'Giờ: phải có dạng HH:MM',
    ]);
    expect(res.report.toSheet).toBe(4); // 2 cha + c_2 + 1 ngày; dòng lỗi không tính

    // sửa lại đúng → được nhận, hết ghi chú
    const fixed = w.edit((t) => {
      setCell(t, 'Con', 'c_1', 'Giờ', '09:00');
      setCell(t, 'Con', 'c_1', TECH.note, 'Giờ: phải có dạng HH:MM');
    });
    const res2 = w.sync(fixed, T4);
    expect(res2.ops[0]?.put).toMatchObject({ id: 'c_1', at: '09:00' });
    expect(rowOf(res2.tables, 'Con', 'c_1')[col(res2.tables, 'Con', TECH.note)]).toBe('');
  });

  it('dòng sai khi máy cũng đổi sau: máy thắng, không từ chối', () => {
    const w = seeded();
    w.local.children[0] = { ...w.local.children[0], title: 'Máy sửa', updatedAt: T3 } as BaseRecord;
    const pulled = w.edit((t) => setCell(t, 'Con', 'c_1', 'Giờ', '25:99'));
    const res = w.sync(pulled, T4, { pulledAt: T2 });
    expect(res.report.rejected).toEqual([]);
    expect(rowOf(res.tables, 'Con', 'c_1')[4]).toBe('08:00');
  });

  it('mã trùng ở hai dòng (chép dán) → dòng giống bản ghi giữ Mã, dòng kia thành bản ghi mới', () => {
    const w = seeded();
    const pulled = w.edit((t) => {
      const copy = [...rowOf(t, 'Con', 'c_1')];
      copy[2] = 'Bản sao';
      t['Con'].rows.splice(1, 0, copy); // bản chép nằm TRƯỚC dòng gốc: dòng giữ Mã vẫn là dòng giống bản ghi
    });
    const res = w.sync(pulled, T2);
    expect(res.report.rejected).toEqual([]);
    expect(res.ops).toEqual([
      {
        store: 'children',
        put: expect.objectContaining({ id: 'c_new1', parentId: 'p_a', title: 'Bản sao' }),
      },
    ]);
    const rows = res.tables['Con'].rows;
    expect(rows.map((r) => [r[0], r[2]])).toEqual(
      expect.arrayContaining([
        ['c_1', 'Việc 1'],
        ['c_2', 'Việc 2'],
        ['c_new1', 'Bản sao'],
      ]),
    );
    // Script ghi Mã mới vào đúng dòng chép (dòng 3 trên Sheet: sau tiêu đề và dòng gốc c_1).
    const at = rows.findIndex((r) => r[0] === 'c_new1');
    expect(res.tables['Con'].lines![at]).toBe(3);
    expect(res.base.rows.children.c_1).toEqual(w.base!.rows.children.c_1);
  });

  it('dòng có Mã bị từ chối vẫn được báo số dòng nguồn (script không đoán theo Mã)', () => {
    const w = seeded();
    const pulled = w.edit((t) => {
      setCell(t, 'Con', 'c_1', 'Ngày', 'không phải ngày');
    });
    const res = w.sync(pulled, T2);
    expect(res.report.rejected).toHaveLength(1);
    const rows = res.tables['Con'].rows;
    const at = rows.findIndex((r) => r[0] === 'c_1');
    expect(res.tables['Con'].lines![at]).toBe(2);
  });

  it('mã trùng ở hai dòng, không dòng nào giống bản ghi → dòng đầu tiên giữ Mã', () => {
    const w = seeded();
    const pulled = w.edit((t) => {
      setCell(t, 'Con', 'c_1', 'Tiêu đề', 'Sửa 1');
      const copy = [...rowOf(t, 'Con', 'c_1')];
      copy[2] = 'Sửa 2';
      t['Con'].rows.push(copy);
    });
    const res = w.sync(pulled, T2);
    expect(res.ops).toEqual([
      { store: 'children', put: expect.objectContaining({ id: 'c_1', title: 'Sửa 1' }) },
      { store: 'children', put: expect.objectContaining({ id: 'c_new1', title: 'Sửa 2' }) },
    ]);
  });

  it('mã trùng ở bảng idFrom vẫn bị từ chối (mã suy từ nội dung)', () => {
    const w = seeded();
    const pulled = w.edit((t) => {
      const copy = [...rowOf(t, 'Ngày', '2026-12-10')];
      copy[2] = 'Bản sao';
      t['Ngày'].rows.push(copy);
    });
    const res = w.sync(pulled, T2);
    expect(res.report.rejected).toEqual([
      { sheet: 'Ngày', line: 3, error: 'Mã bị trùng ở dòng khác' },
    ]);
  });

  it('trang thiếu cột bắt buộc → bỏ qua, không có trong tables gửi, mốc của bảng giữ nguyên', () => {
    const w = seeded();
    const oldBase = w.base!.rows.children;
    const pulled = w.edit((t) => {
      const i = col(t, 'Con', 'Tiêu đề');
      t['Con'].headers.splice(i, 1);
      for (const r of t['Con'].rows) r.splice(i, 1);
      t['Con'].rows[0][1] = 'Dự án B';
    });
    w.local.children[1] = { ...w.local.children[1], title: 'Máy sửa', updatedAt: T2 } as BaseRecord;
    const res = w.sync(pulled, T3);
    expect(res.ops).toEqual([]);
    expect(res.report.ignoredSheets).toEqual(['Con']);
    expect(Object.keys(res.tables)).toEqual(['Cha', 'Ngày']);
    expect(res.base.rows.children).toEqual(oldBase);
  });

  it('cột optional thiếu → lấy giá trị máy', () => {
    const w = seeded();
    const pulled = w.edit((t) => {
      const i = col(t, 'Cha', 'Ghi chú');
      t['Cha'].headers.splice(i, 1);
      for (const r of t['Cha'].rows) r.splice(i, 1);
    });
    const res0 = w.sync(pulled, T2);
    expect(res0.ops).toEqual([]);
    expect(res0.report.ignoredSheets).toEqual([]);
    expect(rowOf(res0.tables, 'Cha', 'p_a')).toEqual(['p_a', 'Dự án A', 'ghi chú A', '', '', '']);

    // sửa cột khác trên trang thiếu cột: ghi chú máy giữ nguyên
    const pulled2 = clone(pulled);
    pulled2['Cha'].rows[0][1] = 'Dự án A2';
    const res = w.sync(pulled2, T3);
    expect(res.ops).toEqual([
      {
        store: 'parents',
        put: expect.objectContaining({ id: 'p_a', name: 'Dự án A2', note: 'ghi chú A' }),
      },
    ]);
  });

  it('dòng mới không mã → tạo bản ghi, mã mới; dòng con mới tham chiếu cha mới theo tên trong cùng lần gộp', () => {
    const w = seeded();
    const pulled = w.edit((t) => {
      addRow(t, 'Cha', { Tên: 'Dự án C' });
      addRow(t, 'Con', { Cha: 'Dự án C', 'Tiêu đề': 'Việc C', Ngày: '12/12/2026', Giờ: '7:30' });
    });
    const res = w.sync(pulled, T2);
    expect(res.ops).toEqual([
      { store: 'parents', put: { id: 'p_new1', name: 'Dự án C', note: '' } },
      {
        store: 'children',
        put: { id: 'c_new2', parentId: 'p_new1', title: 'Việc C', day: '2026-12-12', at: '07:30' },
      },
    ]);
    expect(res.report.created).toBe(2);
    expect(res.changedPhone).toBe(2);
    expect(rowOf(res.tables, 'Con', 'c_new2')).toEqual([
      'c_new2',
      'Dự án C',
      'Việc C',
      '2026-12-12',
      '07:30',
      '',
      '',
      '',
    ]);
    expect(res.base.rows.parents.p_new1).toEqual(['Dự án C', '']);
  });

  it('tham chiếu không thấy bản ghi đã vào thùng rác', () => {
    const w = seeded();
    const pulled = w.edit((t) => {
      setCell(t, 'Cha', 'p_b', TECH.del, 'x');
      addRow(t, 'Con', { Cha: 'Dự án B', 'Tiêu đề': 'Việc mới' });
    });
    const res = w.sync(pulled, T2);
    expect(res.ops).toEqual([{ store: 'parents', trash: 'p_b' }]);
    expect(res.report.rejected).toEqual([
      { sheet: 'Con', line: 4, error: 'Cha: không tìm thấy Cha "Dự án B"' },
    ]);
  });

  it('cha đổi tên ở máy, dòng con sửa ở Sheet theo tên cũ vẫn được nhận', () => {
    const w = seeded();
    w.local.parents[0] = {
      ...w.local.parents[0],
      name: 'Dự án A mới',
      updatedAt: T2,
    } as BaseRecord;
    const pulled = w.edit((t) => setCell(t, 'Con', 'c_1', 'Tiêu đề', 'Sheet sửa'));
    const res = w.sync(pulled, T3);
    expect(res.report.rejected).toEqual([]);
    expect(res.ops).toEqual([
      {
        store: 'children',
        put: expect.objectContaining({ id: 'c_1', parentId: 'p_a', title: 'Sheet sửa' }),
      },
    ]);
    expect(rowOf(res.tables, 'Con', 'c_1')[1]).toBe('Dự án A mới');
  });

  it('mã lạ hoặc dòng mới có dấu Xóa → rơi khỏi Sheet, không báo lỗi', () => {
    const w = seeded();
    const pulled = w.edit((t) => {
      addRow(t, 'Con', { [TECH.id]: 'c_zzz', Cha: 'Dự án A', 'Tiêu đề': 'Lạ', [TECH.del]: 'x' });
      addRow(t, 'Con', { Cha: 'Dự án A', 'Tiêu đề': 'Mới', [TECH.del]: 'x' });
      addRow(t, 'Con', { Cha: 'Không có', 'Tiêu đề': 'Mới sai', [TECH.del]: 'x' });
    });
    const res = w.sync(pulled, T2);
    expect(res.ops).toEqual([]);
    expect(res.report.rejected).toEqual([]);
    expect(res.report.deleted).toBe(0);
    expect(res.tables['Con'].rows.map((r) => r[0])).toEqual(['c_1', 'c_2']);
  });

  it('dòng xóa và dòng chép cùng mã: dòng giữ Mã quyết định; bản chép có dấu Xóa không xóa bản gốc', () => {
    const w = seeded();
    // Dòng gốc c_1 đánh dấu Xóa, dòng chép khác nội dung: dòng gốc giữ Mã (giống bản ghi) nên c_1 bị xóa,
    // dòng chép thành bản ghi mới.
    const a = w.sync(
      w.edit((t) => {
        const copy = [...rowOf(t, 'Con', 'c_1')];
        copy[2] = 'sửa';
        setCell(t, 'Con', 'c_1', TECH.del, 'x');
        t['Con'].rows.push(copy);
      }),
      T2,
    );
    expect(a.ops).toEqual([
      { store: 'children', trash: 'c_1' },
      { store: 'children', put: expect.objectContaining({ id: 'c_new1', title: 'sửa' }) },
    ]);
    // Bản chép bị đánh dấu Xóa: bỏ bản chép, bản gốc còn nguyên.
    const w2 = seeded();
    const b = w2.sync(
      w2.edit((t) => {
        const copy = [...rowOf(t, 'Con', 'c_1')];
        copy[col(t, 'Con', TECH.del)] = 'x';
        t['Con'].rows.push(copy);
      }),
      T2,
    );
    expect(b.ops).toEqual([]);
    expect(b.report.deleted).toBe(0);
    expect(b.tables['Con'].rows.map((r) => r[0])).toEqual(['c_1', 'c_2']);
  });

  it('Review Focus 3: sắp xếp lại các dòng trên Sheet → không có thay đổi nào', () => {
    const w = seeded();
    const pulled = w.edit((t) => {
      for (const s of Object.keys(t)) t[s].rows.reverse();
    });
    const before = clone(w.sheet);
    const res = w.sync(pulled, T2);
    expect(res.ops).toEqual([]);
    expect(res.changedPhone).toBe(0);
    expect(res.tables).toEqual(before);
    expect(res.report).toMatchObject({ fromSheet: 0, created: 0, deleted: 0 });
  });

  it('idFrom: dòng mới có mã trống lấy mã từ trường ngày', () => {
    const w = seeded();
    const pulled = w.edit((t) => {
      addRow(t, 'Ngày', { 'Ngày viết': '11/12/2026', 'Nội dung': 'Mới' });
      setCell(t, 'Ngày', '2026-12-10', 'Nội dung', 'Nhật ký sửa');
      setCell(t, 'Ngày', '2026-12-10', TECH.id, ''); // mã bị xóa trống: vẫn nhận ra
    });
    const res = w.sync(pulled, T2);
    expect(res.ops).toEqual([
      {
        store: 'days',
        put: expect.objectContaining({
          id: '2026-12-10',
          day: '2026-12-10',
          body: 'Nhật ký sửa',
          createdAt: T0,
        }),
      },
      { store: 'days', put: { id: '2026-12-11', day: '2026-12-11', body: 'Mới' } },
    ]);
    expect(res.tables['Ngày'].rows.map((r) => r[0])).toEqual(['2026-12-10', '2026-12-11']);
  });

  it('bảng chưa có trên Sheet (thiếu hẳn trang) → gửi đủ, không xóa gì', () => {
    const w = seeded();
    const pulled = clone(w.sheet);
    delete pulled['Con'];
    pulled['Ngày'] = emptySheet(DAYS);
    const res = w.sync(pulled, T2);
    expect(res.ops).toEqual([]);
    expect(res.tables['Con'].rows).toHaveLength(2);
    expect(res.tables['Ngày'].rows).toHaveLength(1);
  });

  it('không sửa đầu vào', () => {
    const w = seeded();
    const pulled = w.edit((t) => setCell(t, 'Con', 'c_1', 'Tiêu đề', 'sửa'));
    const snapPulled = clone(pulled);
    const snapLocal = JSON.parse(JSON.stringify(w.local)) as unknown;
    const snapBase = JSON.parse(JSON.stringify(w.base)) as unknown;
    merge({
      tables: [PARENTS, CHILDREN, DAYS],
      local: w.local,
      trashed: w.trashed,
      pulled,
      pulledAt: T2,
      base: w.base,
      now: T2,
    });
    expect(pulled).toEqual(snapPulled);
    expect(w.local).toEqual(snapLocal);
    expect(w.base).toEqual(snapBase);
  });

  it('dòng lỗi trên trang thiếu cột optional → giữ giá trị máy ở cột đó qua hai lần đồng bộ', () => {
    const w = world({ parents: [rec('p_a', { name: 'A', note: 'keep me' })] });
    w.sync({}, T1);
    const dropNote = (t: PulledTables) => {
      const i = col(t, 'Cha', 'Ghi chú');
      t['Cha'].headers.splice(i, 1);
      for (const r of t['Cha'].rows) r.splice(i, 1);
    };
    const bad = w.edit((t) => {
      setCell(t, 'Cha', 'p_a', 'Tên', 'x'.repeat(41));
      dropNote(t);
    });
    const res = w.sync(bad, T2);
    expect(res.report.rejected).toHaveLength(1);
    expect(rowOf(res.tables, 'Cha', 'p_a')[col(res.tables, 'Cha', 'Ghi chú')]).toBe('keep me');
    // người dùng sửa lại tên trên trang đầy đủ cột vừa nhận
    const fixed = w.edit((t) => {
      setCell(t, 'Cha', 'p_a', 'Tên', 'A2');
      setCell(t, 'Cha', 'p_a', TECH.note, '');
    });
    const res2 = w.sync(fixed, T3);
    expect(res2.ops).toEqual([
      {
        store: 'parents',
        put: expect.objectContaining({ id: 'p_a', name: 'A2', note: 'keep me' }),
      },
    ]);
    w.sync(clone(w.sheet), T4);
    expect(w.get('parents', 'p_a')).toMatchObject({ name: 'A2', note: 'keep me' });
  });

  it('idFrom: dòng mới mã trống có dấu Xóa trùng ngày bản ghi có sẵn → chỉ rơi khỏi Sheet', () => {
    const w = seeded();
    const pulled = w.edit((t) => {
      setCell(t, 'Ngày', '2026-12-10', 'Nội dung', 'sửa trên Sheet');
      addRow(t, 'Ngày', { 'Ngày viết': '10/12/2026', 'Nội dung': 'gõ nhầm', [TECH.del]: 'x' });
    });
    const res = w.sync(pulled, T2);
    expect(res.ops).toEqual([
      { store: 'days', put: expect.objectContaining({ id: '2026-12-10', body: 'sửa trên Sheet' }) },
    ]);
    expect(res.report.deleted).toBe(0);
    expect(res.tables['Ngày'].rows.map((r) => [r[0], r[2]])).toEqual([
      ['2026-12-10', 'sửa trên Sheet'],
    ]);
  });

  for (const order of ['trước', 'sau']) {
    it(`idFrom: dòng mã trống đứng ${order} dòng có Mã cùng ngày → dòng có Mã thắng, dòng mã trống bị từ chối`, () => {
      const w = seeded();
      const pulled = w.edit((t) => {
        setCell(t, 'Ngày', '2026-12-10', 'Nội dung', 'sửa đúng');
        const typed = t['Ngày'].headers.map((h) =>
          h === 'Ngày viết' ? '10/12/2026' : h === 'Nội dung' ? 'gõ mới' : '',
        );
        if (order === 'trước') t['Ngày'].rows.unshift(typed);
        else t['Ngày'].rows.push(typed);
      });
      const res = w.sync(pulled, T2);
      expect(res.ops).toEqual([
        { store: 'days', put: expect.objectContaining({ id: '2026-12-10', body: 'sửa đúng' }) },
      ]);
      expect(res.report.rejected).toEqual([
        { sheet: 'Ngày', line: order === 'trước' ? 2 : 3, error: 'Mã bị trùng ở dòng khác' },
      ]);
      expect(res.tables['Ngày'].rows.map((r) => [r[0], r[2]])).toEqual([
        ['2026-12-10', 'sửa đúng'],
        ['', 'gõ mới'],
      ]);
    });
  }

  it('nameField tường minh: tham chiếu theo tên dùng trường đó', () => {
    const tags: TableDef = {
      key: 'tags',
      sheet: 'Nhãn',
      prefix: 't',
      nameField: 'label',
      cols: [
        { header: 'Mô tả', field: 'desc', type: 'text' },
        { header: 'Nhãn', field: 'label', type: 'text', required: true },
      ],
    };
    const items: TableDef = {
      key: 'items',
      sheet: 'Mục',
      prefix: 'i',
      cols: [
        { header: 'Nhãn', field: 'tagId', type: 'text', ref: { table: 'tags', by: 'name' } },
        { header: 'Tên', field: 'title', type: 'text' },
      ],
    };
    const res = merge({
      tables: [tags, items],
      local: {
        tags: [rec('t_1', { desc: 'mô tả', label: 'Đỏ' })],
        items: [rec('i_1', { tagId: 't_1', title: 'Một' })],
      },
      trashed: {},
      pulled: {
        Mục: {
          headers: headersOf(items),
          rows: [['', 'Đỏ', 'Hai', '', '', '']],
        },
      },
      pulledAt: T1,
      base: null,
      now: T1,
      newId: () => 'i_2',
    });
    expect(res.report.rejected).toEqual([]);
    expect(res.ops).toEqual([{ store: 'items', put: { id: 'i_2', tagId: 't_1', title: 'Hai' } }]);
    expect(res.tables['Mục'].rows[0][1]).toBe('Đỏ');
  });

  it('FR-DATA-03 Sửa lúc so theo thời điểm thật; Sửa lúc không đọc được → dùng thời điểm pull', () => {
    const w = seeded();
    w.local.children[0] = { ...w.local.children[0], title: 'Máy sửa', updatedAt: T3 } as BaseRecord;
    // 2026-12-04T08:00+07:00 = 01:00Z, sau máy (T3 = 00:00Z) dù chuỗi so sánh khác
    const res = w.sync(
      w.edit((t) => {
        setCell(t, 'Con', 'c_1', 'Tiêu đề', 'Sheet sửa');
        setCell(t, 'Con', 'c_1', TECH.stamp, '2026-12-04T08:00:00+07:00');
      }),
      T4,
      { pulledAt: T2 },
    );
    expect(res.ops[0]?.put).toMatchObject({ title: 'Sheet sửa' });

    const w2 = seeded();
    w2.local.children[0] = {
      ...w2.local.children[0],
      title: 'Máy sửa',
      updatedAt: T3,
    } as BaseRecord;
    const res2 = w2.sync(
      w2.edit((t) => {
        setCell(t, 'Con', 'c_1', 'Tiêu đề', 'Sheet sửa');
        setCell(t, 'Con', 'c_1', TECH.stamp, 'zzz không phải ngày');
      }),
      T4,
      { pulledAt: T2 },
    );
    expect(res2.ops).toEqual([]);
    expect(res2.report.overwrittenSheet).toBe(1);
  });

  it('newId mặc định dùng tiền tố bảng', () => {
    const w = seeded();
    const pulled = w.edit((t) => addRow(t, 'Cha', { Tên: 'Mới' }));
    const res = merge({
      tables: TABLES,
      local: w.local,
      trashed: w.trashed,
      pulled,
      pulledAt: T2,
      base: w.base,
      now: T2,
    });
    expect(String(res.ops[0].put?.id)).toMatch(/^p_[0-9a-f]{12}$/);
  });

  it('dòng Sheet chưa có Mã: bảng gửi lên mang số dòng nguồn (lines) và dòng app bỏ (drop); dòng có Mã thì không', () => {
    const w = seeded();
    expect(w.sheet.Cha.lines).toBeUndefined();
    expect(w.sheet.Cha.drop).toBeUndefined();
    const t = w.edit((x) => {
      addRow(x, 'Cha', { Tên: 'Gõ tay' }); // dòng 4
      addRow(x, 'Cha', { Tên: 'Bỏ', Xóa: 'x' }); // dòng 5
      addRow(x, 'Con', { Cha: 'Không có', 'Tiêu đề': 'Sai' }); // dòng 4 của Con
      addRow(x, 'Ngày', { 'Ngày viết': '06/12/2026', 'Nội dung': 'Suy mã' }); // dòng 3 của Ngày
    });
    const res = w.sync(t, T2);
    const cha = res.tables.Cha;
    const at = cha.rows.findIndex((r) => r[col(res.tables, 'Cha', 'Tên')] === 'Gõ tay');
    expect(cha.lines![at]).toBe(4);
    expect(cha.lines!.filter(Boolean)).toEqual([4]);
    expect(cha.drop).toEqual([5]);
    const con = res.tables.Con;
    expect(con.lines![con.rows.length - 1]).toBe(4); // dòng bị từ chối giữ đúng dòng của nó
    const ngay = res.tables['Ngày'];
    const d = ngay.rows.findIndex((r) => r[0] === '2026-12-06');
    expect(ngay.lines![d]).toBe(3);
  });
});

describe('cha trong cùng bảng', () => {
  const TREE: TableDef = {
    key: 'tree',
    sheet: 'Cây',
    prefix: 't',
    cols: [
      { header: 'Tên', field: 'name', type: 'text', required: true },
      { header: 'Mã cha', field: 'parentId', type: 'text', ref: { table: 'tree', by: 'id' } },
    ],
  };
  const run = (rows: string[][]) =>
    merge({
      tables: [TREE],
      local: { tree: [] },
      trashed: { tree: [] },
      pulled: { Cây: { headers: headersOf(TREE), rows: rows.map((r) => [...r, '', '', '']) } },
      pulledAt: T0,
      base: null,
      now: T0,
    });

  it('dòng con đứng trước dòng cha (máy trống) vẫn được nhận trong một lần', () => {
    const res = run([
      ['t3', 'Cháu', 't2'],
      ['t2', 'Con', 't1'],
      ['t1', 'Gốc', ''],
    ]);
    expect(res.report.rejected).toEqual([]);
    expect(res.ops.map((o) => o.put?.id)).toEqual(['t1', 't2', 't3']);
  });

  it('cha không có thật thì vẫn bị từ chối, không lặp mãi', () => {
    const res = run([
      ['t2', 'Con', 'tX'],
      ['t1', 'Gốc', ''],
    ]);
    expect(res.report.rejected).toHaveLength(1);
    expect(res.report.rejected[0].error).toMatch(/không có mã "tX"/);
  });
  it('FR-DATA-03 sắp xếp vùng không gồm cột Mã (nội dung đổi chỗ giữa các Mã) → từ chối, không đổi dữ liệu', () => {
    const w = seeded();
    const before = JSON.stringify(w.base!.rows);
    const res = w.sync(
      w.edit((t) => {
        const a = rowOf(t, 'Cha', 'p_a');
        const b = rowOf(t, 'Cha', 'p_b');
        const i = col(t, 'Cha', 'Tên');
        const j = col(t, 'Cha', 'Ghi chú');
        for (const k of [i, j]) [a[k], b[k]] = [b[k], a[k]];
      }),
      T2,
    );
    expect(res.ops).toEqual([]);
    expect(res.changedPhone).toBe(0);
    expect(res.report.rejected).toHaveLength(2);
    expect(res.report.rejected[0].error).toMatch(/Mã không khớp nội dung/);
    expect(w.get('parents', 'p_a')).toMatchObject({ name: 'Dự án A', note: 'ghi chú A' });
    expect(JSON.stringify(w.base!.rows)).toBe(before);
    // Dòng giữ nguyên nội dung người dùng để họ hoàn tác, kèm ghi chú.
    const ni = col(res.tables, 'Cha', TECH.note);
    expect(res.tables['Cha'].rows.map((r) => String(r[ni]))).toEqual([
      expect.stringMatching(/Mã không khớp/),
      expect.stringMatching(/Mã không khớp/),
    ]);
  });

  it('FR-DATA-03 sửa bình thường một dòng vẫn được nhận (không bị coi là Mã lạc nội dung)', () => {
    const w = seeded();
    const res = w.sync(
      w.edit((t) => {
        setCell(t, 'Cha', 'p_a', 'Tên', 'Dự án A mới');
        setCell(t, 'Cha', 'p_b', 'Ghi chú', 'mới');
      }),
      T2,
    );
    expect(res.report.rejected).toHaveLength(0);
    expect(res.report.fromSheet).toBe(2);
    expect(w.get('parents', 'p_a')).toMatchObject({ name: 'Dự án A mới' });
  });
});

describe('untouchedSeed: bản ghi mẫu chưa đụng khi Sheet đã có dữ liệu', () => {
  const SEEDED: TableDef = { ...PARENTS, untouchedSeed: (r) => r.note === 'mẫu' };
  const tables = [SEEDED, CHILDREN, DAYS];
  const run = (local: BaseRecord[], parents: PulledTables[string], base: Base | null = null) =>
    merge({
      tables,
      local: { parents: local, children: [], days: [] },
      trashed: { parents: [], children: [], days: [] },
      pulled: { Cha: parents, Con: emptySheet(CHILDREN), Ngày: emptySheet(DAYS) },
      pulledAt: T1,
      base,
      now: T1,
      newId: (p) => `${p}_new`,
    });
  const sheetOf = (...rows: string[][]) => ({
    headers: headersOf(PARENTS),
    rows: rows.map((r) => [...r, '', '', '']),
  });
  const seedRec = () => rec('p_seed', { name: 'Mẫu', note: 'mẫu' });

  it('(a) Sheet có dòng, thiếu bản ghi mẫu: bỏ khỏi máy, không ghi lên Sheet, không đụng tên trùng', () => {
    // Dòng khác mã nhưng cùng tên với bản ghi mẫu: không được báo trùng tên.
    const res = run([seedRec()], sheetOf(['p_user', 'Mẫu', '']));
    expect(res.ops.filter((o) => !o.put)).toEqual([{ store: 'parents', remove: 'p_seed' }]);
    expect(res.report.rejected).toEqual([]);
    expect(res.tables['Cha'].rows.map((r) => r[0])).toEqual(['p_user']);
    expect(res.base.rows.parents).toEqual({ p_user: ['Mẫu', ''] });
    expect(res.ops.some((o) => o.trash)).toBe(false);
  });

  it('(b) Sheet trống: bản ghi mẫu được ghi lên', () => {
    const res = run([seedRec()], sheetOf());
    expect(res.ops).toEqual([]);
    expect(res.tables['Cha'].rows.map((r) => r[0])).toEqual(['p_seed']);
  });

  it('(c) bản ghi mẫu đã có người dùng sửa: giữ và ghi lên', () => {
    const edited = rec('p_seed', { name: 'Mẫu', note: 'tôi sửa' });
    const res = run([edited], sheetOf(['p_user', 'Khác', '']));
    expect(res.ops.filter((o) => !o.put)).toEqual([]);
    expect(res.tables['Cha'].rows.map((r) => r[0]).sort()).toEqual(['p_seed', 'p_user']);
  });

  it('bản ghi mẫu có lĩnh vực trên Sheet thì giữ; đã có mốc cho bảng thì không áp dụng', () => {
    const onSheet = run([seedRec()], sheetOf(['p_seed', 'Mẫu', 'mẫu']));
    expect(onSheet.ops).toEqual([]);
    const withBase = run([seedRec()], sheetOf(['p_user', 'Khác', '']), {
      at: T0,
      rows: { parents: { p_other: ['Z', ''] } },
    });
    expect(withBase.ops.filter((o) => !o.put)).toEqual([]);
    expect(withBase.tables['Cha'].rows.map((r) => r[0]).sort()).toEqual(['p_seed', 'p_user']);
  });
});

describe('nhãn enum đổi tên (aka) trong mốc', () => {
  const KIND: TableDef = {
    key: 'items',
    sheet: 'Việc',
    prefix: 'it',
    nameField: 'name',
    cols: [
      { header: 'Tên', field: 'name', type: 'text', required: true },
      {
        header: 'Loại',
        field: 'kind',
        type: 'enum',
        required: true,
        values: [{ value: 'work', label: 'Work', aka: ['Công việc'] }],
      },
    ],
  };
  const run = (kind: string, sheetKind: string, baseKind: string) =>
    merge({
      tables: [KIND],
      local: { items: [rec('it1', { name: 'A', kind, updatedAt: T1 })] },
      trashed: { items: [] },
      pulled: {
        Việc: {
          headers: headersOf(KIND),
          rows: [['it1', 'A', sheetKind, '', '', '']],
        },
      },
      pulledAt: T2,
      base: { at: T0, rows: { items: { it1: ['A', baseKind] } } },
      now: T2,
    });

  it('mốc và Sheet còn nhãn cũ, máy không đổi: không xung đột, không tính sửa ở Sheet, Sheet ghi nhãn mới', () => {
    const r = run('work', 'Công việc', 'Công việc');
    expect(r.report).toMatchObject({ fromSheet: 0, overwrittenPhone: 0, overwrittenSheet: 0 });
    expect(r.report.rejected).toEqual([]);
    expect(r.tables.Việc.rows[0][2]).toBe('Work');
    expect(r.base.rows.items.it1).toEqual(['A', 'Work']);
  });

  it('Sheet sửa ô khác, máy không đổi, mốc còn nhãn cũ: nhận đúng một sửa, không xung đột', () => {
    const r = merge({
      tables: [KIND],
      local: { items: [rec('it1', { name: 'A', kind: 'work', updatedAt: T3 })] },
      trashed: { items: [] },
      pulled: {
        Việc: { headers: headersOf(KIND), rows: [['it1', 'B', 'Công việc', '', '', '']] },
      },
      pulledAt: T2,
      base: { at: T0, rows: { items: { it1: ['A', 'Công việc'] } } },
      now: T4,
    });
    expect(r.report).toMatchObject({ fromSheet: 1, overwrittenPhone: 0, overwrittenSheet: 0 });
    expect(r.ops[0].put).toMatchObject({ name: 'B', kind: 'work' });
  });
});
