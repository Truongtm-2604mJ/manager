import { baseVector, headersOf, norm, recordToRow, rowVector } from '../sheet/cells';
import { nameFieldOf, readSheetTable, refScope, rowToRecord } from '../sheet/table';
import type { Cell, ColumnDef, RefLookup, SheetRow, TableDef } from '../sheet/types';
import { TECH } from '../sheet/types';
import type { BaseRecord } from '../storage/types';
import { newId as coreNewId } from '../util/id';
import type { Base, MergeOp, MergeReport, PulledTables } from './types';

export interface MergeInput {
  /** Thứ tự cha → con. */
  tables: TableDef[];
  /** Chỉ bản ghi chưa vào thùng rác. */
  local: Record<string, BaseRecord[]>;
  trashed: Record<string, BaseRecord[]>;
  pulled: PulledTables;
  pulledAt: string;
  base: Base | null;
  now: string;
  newId?: (prefix: string) => string;
}

export interface MergeResult {
  ops: MergeOp[];
  tables: PulledTables;
  base: Base;
  report: MergeReport;
  changedPhone: number;
}

type Rec = Record<string, unknown>;

function key(s: unknown): string {
  return s == null ? '' : String(s).normalize('NFC').trim();
}

function same(a: readonly string[] | undefined, b: readonly string[]): boolean {
  return !!a && a.length === b.length && a.every((x, i) => x === b[i]);
}

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

const nameField = nameFieldOf;

/** Thời điểm (ms) của chuỗi ISO; không đọc được → NaN. */
function instant(s: unknown): number {
  return typeof s === 'string' && s !== '' ? Date.parse(s) : NaN;
}

/**
 * Gộp ba bên: bản ghi trong máy, bảng trên Sheet và mốc lần trước.
 * Hàm thuần: không sửa đầu vào; trả về thao tác ghi cho máy, các trang để gửi và mốc mới.
 */
export function merge(input: MergeInput): MergeResult {
  const { tables, pulled, pulledAt, now } = input;
  const base = input.base;
  const makeId = input.newId ?? ((p: string) => coreNewId(p));
  const defs = new Map(tables.map((t) => [t.key, t]));

  // Trạng thái máy đang dựng trong lần gộp (bản sao, theo thứ tự gốc).
  const cur = new Map<string, Map<string, Rec>>();
  const trash = new Map<string, Map<string, Rec>>();
  const storeKeys = new Set([...tables.map((t) => t.key), ...Object.keys(input.local)]);
  for (const k of storeKeys) {
    cur.set(k, new Map((input.local[k] ?? []).map((r) => [r.id, { ...r } as Rec])));
    trash.set(k, new Map((input.trashed[k] ?? []).map((r) => [r.id, { ...r } as Rec])));
  }
  const live = (k: string): Map<string, Rec> => {
    let m = cur.get(k);
    if (!m) cur.set(k, (m = new Map()));
    return m;
  };

  /** Cột tham gia so sánh (cùng thứ tự với `rowVector`). */
  const vcols = (t: TableDef): ColumnDef[] => t.cols.filter((c) => !c.readOnly && !c.virtual);
  /** Tên cha ghi trên Sheet lần trước (theo mốc). */
  const baseNameOf = (table: string, id: string): string | undefined => {
    const t = defs.get(table);
    if (!t) return undefined;
    const j = vcols(t).findIndex((c) => c.field === nameField(t) && !c.ref);
    return j < 0 ? undefined : base?.rows[table]?.[id]?.[j];
  };

  /** Tên cha trong máy trước lần gộp: dòng con trên Sheet còn ghi tên đó thì vẫn là con của cha ấy. */
  const startName = new Map<string, string>();
  for (const k of storeKeys) {
    const f = nameField(defs.get(k));
    for (const r of input.local[k] ?? [])
      startName.set(`${k}\u0000${r.id}`, key((r as unknown as Rec)[f]));
  }

  /** Mốc của một bảng với nhãn enum cũ đã đổi sang nhãn hiện hành. */
  const baseOf = (t: TableDef): Record<string, string[]> =>
    Object.fromEntries(
      Object.entries(base?.rows[t.key] ?? {}).map(([id, v]) => [id, baseVector(t, v)]),
    );

  const ctx: RefLookup = {
    exists: (table, id) => live(table).has(id),
    get: (table, id) => live(table).get(id),
    idsByName: (table, name) => {
      const n = key(name);
      const f = nameField(defs.get(table));
      return [...live(table).values()].filter((r) => key(r[f]) === n).map((r) => String(r.id));
    },
    idByName: (table, name, scope = []) => {
      const pd = defs.get(table);
      let hits = ctx.idsByName(table, name);
      for (const s of scope) {
        const j = pd ? pd.cols.findIndex((c) => c.header === s.header) : -1;
        if (!pd || j < 0) continue; // bảng cha không có cột này: không thu hẹp
        const want = key(s.text);
        hits = hits.filter((id) => {
          const cell = recordToRow(pd, live(table).get(id)!, ctx)[j];
          return key(cell) === want;
        });
      }
      return hits.length === 1 ? hits[0] : hits.length > 1 ? 'ambiguous' : null;
    },
    nameOf: (table, id) => {
      const r = live(table).get(id);
      return r ? key(r[nameField(defs.get(table))]) : '';
    },
    sheetOf: (table) => defs.get(table)?.sheet ?? table,
  };

  /**
   * Ô cha theo tên còn ghi đúng tên đã ghi lên Sheet lần trước (hoặc tên hiện tại): giữ cha cũ.
   * Chỉ khi mọi ô phạm vi (Chu kỳ, Mục tiêu…) của dòng cũng còn đúng giá trị máy tính ra: người dùng sửa
   * riêng một ô phạm vi là muốn chuyển sang cha khác trùng tên, nên phải tìm lại.
   */
  const keepRefFor =
    (t: TableDef, id: string, old: Rec, row: SheetRow) =>
    (c: ColumnDef, text: string): boolean => {
      const pid = String(old[c.field] ?? '');
      if (!c.ref || !pid || !live(c.ref.table).has(pid)) return false;
      const scoped = refScope(c, row);
      if (scoped.length) {
        const pc = recordToRow(t, old, ctx);
        const moved = scoped.some((x) => {
          const j = t.cols.findIndex((k) => k.header === x.header);
          return j >= 0 && key(pc[j]) !== key(x.text);
        });
        // Chỉ chuyển cha khi phạm vi mới chỉ đúng một cha khác. Không tìm thấy hay trùng (ví dụ ô phạm vi
        // còn tên cũ của chu kỳ vừa đổi tên trên máy) thì giữ cha cũ như trước, không từ chối dòng.
        if (moved) {
          const hit = ctx.idByName(c.ref.table, text, scoped);
          if (typeof hit === 'string' && hit !== 'ambiguous' && hit !== pid) return false;
        }
      }
      const j = vcols(t).indexOf(c);
      const bv = base?.rows[t.key]?.[id];
      return (
        (j >= 0 && !!bv && bv[j] === text) ||
        ctx.nameOf(c.ref.table, pid) === text ||
        startName.get(`${c.ref.table}\u0000${pid}`) === text
      );
    };

  /**
   * Vector phía máy để so với Sheet và mốc: cột cha theo tên còn ghi tên cũ của cha (cha chỉ đổi tên)
   * giữ nguyên chữ của mốc, để đổi tên cha không bị coi là dòng con đã đổi.
   */
  const phoneVector = (t: TableDef, rec: Rec, baseVec: readonly string[] | undefined): string[] => {
    const v = rowVector(t, recordToRow(t, rec, ctx));
    if (baseVec)
      vcols(t).forEach((c, j) => {
        const pid = String(rec[c.field] ?? '');
        if (c.ref?.by === 'name' && pid && baseNameOf(c.ref.table, pid) === baseVec[j])
          v[j] = baseVec[j];
      });
    return v;
  };

  const report: MergeReport = {
    fromSheet: 0,
    created: 0,
    deleted: 0,
    toSheet: 0,
    overwrittenPhone: 0,
    overwrittenSheet: 0,
    rejected: [],
    ignoredSheets: [],
  };
  const ops: MergeOp[] = [];
  const read = new Map(tables.map((t) => [t.key, readSheetTable(t, pulled[t.sheet])]));
  /** Dòng bị từ chối; `keep` = giữ dòng Sheet thay cho bản trong máy và giữ mốc cũ. */
  const rejected = new Map<string, { row: SheetRow; error: string; keep: string }[]>();
  const handled = new Set<SheetRow>();
  /** Dòng chép trùng Mã của dòng khác: thành bản ghi mới. */
  const asNew = new Set<SheetRow>();
  const deletedNow = new Map<string, Set<string>>();
  for (const t of tables) {
    rejected.set(t.key, []);
    deletedNow.set(t.key, new Set());
    if (read.get(t.key)!.skip) report.ignoredSheets.push(t.sheet);
  }
  const reject = (t: TableDef, row: SheetRow, error: string, keep = ''): void => {
    rejected.get(t.key)!.push({ row, error, keep });
    report.rejected.push({ sheet: t.sheet, line: row.line, error });
    handled.add(row);
  };
  const put = (t: TableDef, rec: Rec): void => {
    ops.push({ store: t.key, put: rec });
    live(t.key).set(String(rec.id), rec);
    trash.get(t.key)?.delete(String(rec.id));
  };

  /** Dòng Sheet chưa có Mã đã thành bản ghi: mã → số dòng, để script ghi Mã vào đúng dòng ấy. */
  const lineOf = new Map(tables.map((t) => [t.key, new Map<string, number>()]));

  // Bản ghi mẫu chưa đụng mà Sheet (đã có dòng, bảng chưa có mốc) không có: bỏ khỏi máy, không ghi lên Sheet.
  // Làm trước mọi bước khác để dòng cùng tên khác mã không bị báo trùng.
  for (const t of tables) {
    const tab = read.get(t.key)!;
    if (!t.untouchedSeed || tab.skip || tab.rows.length === 0 || base?.rows[t.key]) continue;
    const onSheet = new Set(tab.rows.map((r) => r.id));
    for (const rec of [...live(t.key).values()]) {
      if (onSheet.has(String(rec.id)) || !t.untouchedSeed(rec, input.local)) continue;
      ops.push({ store: t.key, remove: String(rec.id) });
      live(t.key).delete(String(rec.id));
    }
  }

  // 0) Hai dòng trở lên cùng Mã (chép dán, kể cả dòng có dấu Xóa): một dòng giữ Mã, các dòng khác thành bản ghi mới
  // (dòng có dấu Xóa thì bỏ đi). Dòng giữ Mã: dòng có ô giống bản ghi trong máy (hoặc mốc), không có thì dòng đầu tiên.
  // Bảng `idFrom` không áp dụng: mã suy từ nội dung, dòng trùng bị từ chối ở bước 2.
  for (const t of tables) {
    const tab = read.get(t.key)!;
    if (tab.skip || t.idFrom) continue;
    const baseRows = baseOf(t);
    const groups = new Map<string, SheetRow[]>();
    for (const r of tab.rows) if (r.id) groups.set(r.id, [...(groups.get(r.id) ?? []), r]);
    const missing = new Set(tab.missing);
    for (const [gid, rs] of groups) {
      if (rs.length < 2) continue;
      const rec = live(t.key).get(gid);
      const bv = baseRows[gid];
      let keeper = rs[0];
      if (rec) {
        const pv = phoneVector(t, rec, bv);
        const vec = (r: SheetRow): string[] => {
          if (missing.size === 0) return rowVector(t, r.cells);
          const pc = recordToRow(t, rec, ctx);
          return rowVector(
            t,
            r.cells.map((c, j) => (missing.has(t.cols[j].header) ? pc[j] : c)),
          );
        };
        keeper =
          rs.find((r) => same(vec(r), pv)) ??
          (bv ? rs.find((r) => same(vec(r), bv)) : undefined) ??
          rs[0];
      }
      for (const r of rs) if (r !== keeper) asNew.add(r);
      // Dòng giữ Mã được báo số dòng để script ghi đúng vào dòng của nó, không vào dòng chép bị bỏ đi.
      lineOf.get(t.key)!.set(gid, keeper.line);
    }
  }

  // 1) Dấu Xóa, mọi bảng (cha trước con).
  for (const t of tables) {
    const tab = read.get(t.key)!;
    if (tab.skip) continue;
    for (const row of tab.rows) {
      if (!row.del) continue;
      handled.add(row);
      if (asNew.has(row)) continue; // bản chép bỏ đi: không đụng bản ghi gốc
      // Chỉ xóa khi dòng mang Mã tường minh của bản ghi có sẵn. Mã trống (kể cả bảng idFrom),
      // mã lạ: rơi khỏi Sheet, không báo lỗi.
      const id = row.id;
      const rec = id ? live(t.key).get(id) : undefined;
      if (!rec) continue;
      ops.push({ store: t.key, trash: id });
      live(t.key).delete(id);
      trash.get(t.key)?.set(id, rec);
      deletedNow.get(t.key)!.add(id);
      report.deleted++;
    }
  }

  // 2) Thêm / sửa, cha trước con.
  for (const t of tables) {
    const tab = read.get(t.key)!;
    if (tab.skip) continue;
    const baseRows = baseOf(t);
    const seen = new Set<string>();
    // Mã ghi tường minh trên trang: dòng mã trống suy ra trùng mã này luôn thua, bất kể thứ tự.
    const explicit = new Set(tab.rows.filter((r) => r.id).map((r) => r.id));
    const missing = new Set(tab.missing);
    /** Ô để so sánh: cột thiếu trên Sheet lấy giá trị của bản ghi máy (hoặc thùng rác). */
    const cellsFor = (row: SheetRow, old: Rec | undefined): Cell[] => {
      if (!old || missing.size === 0) return row.cells;
      const pc = recordToRow(t, old, ctx);
      return row.cells.map((c, j) => (missing.has(t.cols[j].header) ? pc[j] : c));
    };

    /** Mốc để so sánh: cột thiếu trên Sheet cũng lấy giá trị máy, nên không tính là bên nào đã sửa. */
    const baseFor = (bv: string[] | undefined, old: Rec | undefined): string[] | undefined => {
      if (!bv || !old || missing.size === 0) return bv;
      const pv = rowVector(t, recordToRow(t, old, ctx));
      const cols = vcols(t);
      return bv.map((v, j) => (cols[j] && missing.has(cols[j].header) ? pv[j] : v));
    };

    /** Mã của các bản ghi theo nội dung đã ghi lên Sheet lần trước (để phát hiện Mã rời khỏi nội dung của nó). */
    const baseOwners = new Map<string, string[]>();
    for (const [bid, bv] of Object.entries(baseRows)) {
      const k = JSON.stringify(bv);
      baseOwners.set(k, [...(baseOwners.get(k) ?? []), bid]);
    }

    const handleRow = (src: SheetRow): void => {
      if (handled.has(src)) return;
      const row = asNew.has(src) ? { ...src, id: '' } : src;

      let id = row.id;
      let fresh: Rec | undefined; // bản đã đọc khi phải suy mã
      if (!id && t.idFrom) {
        try {
          fresh = rowToRecord(t, row, ctx);
        } catch (e) {
          reject(t, src, message(e));
          return;
        }
        id = String(fresh.id ?? '');
        if (id && explicit.has(id)) {
          reject(t, src, 'Mã bị trùng ở dòng khác');
          return;
        }
      }

      if (id) {
        if (deletedNow.get(t.key)!.has(id)) return; // đã xóa trong lần này
        if (seen.has(id)) {
          reject(t, src, 'Mã bị trùng ở dòng khác');
          return;
        }
        seen.add(id);
        if (!row.id) lineOf.get(t.key)!.set(id, row.line);
      }

      const rec = id ? live(t.key).get(id) : undefined;

      if (!rec) {
        const gone = id ? trash.get(t.key)?.get(id) : undefined;
        const baseVec = id ? baseFor(baseRows[id], gone) : undefined;
        // Đã từng gửi mà máy không còn (máy đã xóa): Sheet không đổi → để rơi khỏi Sheet.
        if (baseVec && same(baseVec, rowVector(t, cellsFor(row, gone)))) return;
        try {
          const parsed = rowToRecord(
            t,
            row,
            ctx,
            gone,
            gone ? keepRefFor(t, id, gone, row) : undefined,
          );
          let next: Rec;
          if (gone) {
            next = { ...gone, ...parsed };
            delete next.deletedAt;
          } else {
            next = { ...parsed };
            if (!next.id) next.id = id || makeId(t.prefix);
          }
          if (!row.id) lineOf.get(t.key)!.set(String(next.id), row.line);
          put(t, next);
          report.created++;
        } catch (e) {
          reject(t, src, message(e), id);
        }
        return;
      }

      const sv = rowVector(t, cellsFor(row, rec));
      const baseVec = baseFor(baseRows[id], rec);
      const pv = phoneVector(t, rec, baseVec);
      if (same(sv, pv)) return;
      // Nội dung dòng đã đổi và lại đúng bằng nội dung lần trước của bản ghi KHÁC: dấu hiệu sắp xếp một vùng
      // không gồm cột Mã ẩn, hoặc cắt dán một phần dòng. Không nhận (giữ giá trị cũ), để người dùng hoàn tác.
      if (
        baseVec &&
        !same(sv, baseVec) &&
        (baseOwners.get(JSON.stringify(sv)) ?? []).some((o) => o !== id)
      ) {
        reject(
          t,
          src,
          'Mã không khớp nội dung (có thể do sắp xếp hoặc cắt dán một phần dòng); hãy hoàn tác trên Sheet',
          id,
        );
        return;
      }
      const sheetCh = baseVec ? !same(sv, baseVec) : true;
      const phoneCh = baseVec ? !same(pv, baseVec) : false;
      let takeSheet = sheetCh && !phoneCh;
      const conflict = sheetCh && phoneCh;
      if (conflict) {
        // So theo thời điểm thật; Sửa lúc không đọc được hoặc không mới hơn mốc → thời điểm pull.
        const stamp = instant(row.stamp);
        const baseAt = instant(base?.at);
        const sheetTime =
          !Number.isNaN(stamp) && (Number.isNaN(baseAt) || stamp > baseAt)
            ? stamp
            : instant(pulledAt);
        const phoneTime = instant(rec.updatedAt);
        takeSheet = Number.isNaN(phoneTime) || !(sheetTime < phoneTime);
        if (!takeSheet) report.overwrittenSheet++;
      }
      if (!takeSheet) return;
      try {
        const parsed = rowToRecord(t, row, ctx, rec, keepRefFor(t, id, rec, row));
        const next: Rec = { ...rec, ...parsed, id: rec.id };
        const changed = Object.keys(parsed).some(
          (k) => JSON.stringify(parsed[k]) !== JSON.stringify(rec[k]),
        );
        if (!changed) return; // khác chỉ vì tên cha đổi: không có gì mới
        if (conflict) report.overwrittenPhone++;
        put(t, next);
        report.fromSheet++;
      } catch (e) {
        reject(t, src, message(e), id);
      }
    };

    // Cha trong cùng bảng (vd. mục tiêu dài hạn cha): dòng có cha chưa có trong máy chờ lượt sau,
    // để thứ tự dòng trên Sheet không làm dòng con bị từ chối. Hết tiến triển → xử lý nốt (báo lỗi nếu sai).
    const selfRefs = t.cols.filter((c) => c.ref?.table === t.key && !c.readOnly);
    const waiting = (row: SheetRow): boolean =>
      selfRefs.some((c) => {
        const v = norm(row.obj[c.header]);
        if (v === '') return false;
        if (c.ref!.by === 'id') return !live(t.key).has(v);
        const old = asNew.has(row) || !row.id ? undefined : live(t.key).get(row.id);
        if (old && keepRefFor(t, row.id, old, row)(c, v)) return false;
        return ctx.idByName(t.key, v, refScope(c, row)) === null;
      });
    let pending = tab.rows;
    for (;;) {
      const later = new Set(
        selfRefs.length ? pending.filter((r) => !handled.has(r) && waiting(r)) : [],
      );
      const stuck = later.size > 0 && pending.every((r) => later.has(r) || handled.has(r));
      for (const row of pending) if (stuck || !later.has(row)) handleRow(row);
      if (stuck || later.size === 0) break;
      pending = [...later];
    }
  }

  // 3) Các trang để gửi và mốc mới.
  const out: PulledTables = {};
  const newBase: Base = { at: now, rows: {} };
  for (const t of tables) {
    const oldRows = base?.rows[t.key] ?? {};
    if (read.get(t.key)!.skip) {
      newBase.rows[t.key] = { ...oldRows };
      continue;
    }
    const rej = rejected.get(t.key)!;
    const keep = new Set(rej.map((r) => r.keep).filter(Boolean));
    const recs = [...live(t.key).values()];
    if (t.sort) recs.sort(t.sort);
    const rows: Cell[][] = [];
    const lines: number[] = [];
    const lo = lineOf.get(t.key)!;
    const br: Record<string, string[]> = {};
    for (const id of keep) if (oldRows[id]) br[id] = oldRows[id];
    for (const rec of recs) {
      const id = String(rec.id);
      if (keep.has(id)) continue; // dòng Sheet đang lỗi thay chỗ bản trong máy tới khi được sửa
      const cells = recordToRow(t, rec, ctx);
      br[id] = rowVector(t, cells);
      rows.push([id, ...cells.map((c) => c ?? ''), '', '', '']);
      lines.push(lo.get(id) ?? 0);
    }
    report.toSheet += rows.length;
    const headers = headersOf(t);
    const missing = new Set(read.get(t.key)!.missing);
    for (const r of rej) {
      // Cột optional thiếu trên Sheet: điền giá trị của bản ghi máy (hoặc thùng rác) cùng mã,
      // để lần sau ô trống không bị coi là Sheet đã xóa giá trị.
      const id = r.keep || (asNew.has(r.row) ? '' : r.row.id);
      const old = id ? (live(t.key).get(id) ?? trash.get(t.key)?.get(id)) : undefined;
      const pc = old && missing.size ? recordToRow(t, old, ctx) : undefined;
      rows.push(
        headers.map((h, j) => {
          if (h === TECH.note) return r.error;
          if (h === TECH.stamp) return '';
          if (pc && missing.has(h)) return pc[j - 1] ?? '';
          return r.row.obj[h] ?? '';
        }),
      );
      lines.push(r.row.line); // luôn báo dòng nguồn: script ghi đúng dòng này, không đoán theo Mã
    }
    newBase.rows[t.key] = br;
    out[t.sheet] = { headers, rows };
    // Chỉ dòng Sheet chưa có Mã cần số dòng; dòng có Mã script tìm theo Mã.
    if (lines.some(Boolean)) out[t.sheet].lines = lines;
    const kept = new Set(lines);
    const drop = read
      .get(t.key)!
      .rows.filter((r) => !r.id && !kept.has(r.line))
      .map((r) => r.line);
    if (drop.length) out[t.sheet].drop = drop;
  }

  return { ops, tables: out, base: newBase, report, changedPhone: ops.length };
}
