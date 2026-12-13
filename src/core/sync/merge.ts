import { headersOf, recordToRow, rowVector } from '../sheet/cells';
import { readSheetTable, rowToRecord } from '../sheet/table';
import type { Cell, RefLookup, SheetRow, TableDef } from '../sheet/types';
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

/** Trường tên của bảng (dùng cho tham chiếu theo tên): `nameField`, không có thì cột chữ đầu tiên không phải tham chiếu. */
function nameField(t: TableDef | undefined): string {
  return (
    t?.nameField ?? t?.cols.find((c) => c.type === 'text' && !c.ref && !c.readOnly)?.field ?? 'name'
  );
}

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

  // Tên đã biết trước lần gộp (mốc và máy): để dòng con trên Sheet còn ghi tên cũ của cha vẫn tìm được cha.
  const knownNames = new Map<string, Map<string, Set<string>>>();
  const remember = (table: string, name: string, id: string): void => {
    if (!name) return;
    let byName = knownNames.get(table);
    if (!byName) knownNames.set(table, (byName = new Map()));
    let ids = byName.get(name);
    if (!ids) byName.set(name, (ids = new Set()));
    ids.add(id);
  };
  for (const k of storeKeys) {
    const f = nameField(defs.get(k));
    for (const r of input.local[k] ?? []) remember(k, key((r as unknown as Rec)[f]), r.id);
    const t = defs.get(k);
    const rows = base?.rows[k];
    if (t && rows) {
      const idx = t.cols.filter((c) => !c.readOnly).findIndex((c) => c.field === f);
      if (idx >= 0) for (const [id, v] of Object.entries(rows)) remember(k, key(v[idx]), id);
    }
  }

  const ctx: RefLookup = {
    exists: (table, id) => live(table).has(id),
    idByName: (table, name) => {
      const n = key(name);
      const f = nameField(defs.get(table));
      const hits = [...live(table).values()]
        .filter((r) => key(r[f]) === n)
        .map((r) => String(r.id));
      if (hits.length === 1) return hits[0];
      if (hits.length > 1) return 'ambiguous';
      const old = [...(knownNames.get(table)?.get(n) ?? [])].filter((id) => live(table).has(id));
      if (old.length === 1) return old[0];
      return old.length > 1 ? 'ambiguous' : null;
    },
    nameOf: (table, id) => {
      const r = live(table).get(id);
      return r ? key(r[nameField(defs.get(table))]) : '';
    },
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

  // 1) Dấu Xóa, mọi bảng (cha trước con).
  for (const t of tables) {
    const tab = read.get(t.key)!;
    if (tab.skip) continue;
    for (const row of tab.rows) {
      if (!row.del) continue;
      handled.add(row);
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

  /** Dòng Sheet chưa có Mã đã thành bản ghi: mã → số dòng, để script ghi Mã vào đúng dòng ấy. */
  const lineOf = new Map(tables.map((t) => [t.key, new Map<string, number>()]));

  // 2) Thêm / sửa, cha trước con.
  for (const t of tables) {
    const tab = read.get(t.key)!;
    if (tab.skip) continue;
    const baseRows = base?.rows[t.key] ?? {};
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

    const handleRow = (row: SheetRow): void => {
      if (handled.has(row)) return;

      let id = row.id;
      let fresh: Rec | undefined; // bản đã đọc khi phải suy mã
      if (!id && t.idFrom) {
        try {
          fresh = rowToRecord(t, row, ctx);
        } catch (e) {
          reject(t, row, message(e));
          return;
        }
        id = String(fresh.id ?? '');
        if (id && explicit.has(id)) {
          reject(t, row, 'Mã bị trùng ở dòng khác');
          return;
        }
      }

      if (id) {
        if (deletedNow.get(t.key)!.has(id)) return; // đã xóa trong lần này
        if (seen.has(id)) {
          reject(t, row, 'Mã bị trùng ở dòng khác');
          return;
        }
        seen.add(id);
        if (!row.id) lineOf.get(t.key)!.set(id, row.line);
      }

      const rec = id ? live(t.key).get(id) : undefined;

      if (!rec) {
        const gone = id ? trash.get(t.key)?.get(id) : undefined;
        const baseVec = id ? baseRows[id] : undefined;
        // Đã từng gửi mà máy không còn (máy đã xóa): Sheet không đổi → để rơi khỏi Sheet.
        if (baseVec && same(baseVec, rowVector(t, cellsFor(row, gone)))) return;
        try {
          const parsed = rowToRecord(t, row, ctx, gone);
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
          reject(t, row, message(e), id);
        }
        return;
      }

      const sv = rowVector(t, cellsFor(row, rec));
      const pv = rowVector(t, recordToRow(t, rec, ctx));
      if (same(sv, pv)) return;
      const baseVec = baseRows[id] as string[] | undefined;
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
        const parsed = rowToRecord(t, row, ctx, rec);
        const next: Rec = { ...rec, ...parsed, id: rec.id };
        const changed = Object.keys(parsed).some(
          (k) => JSON.stringify(parsed[k]) !== JSON.stringify(rec[k]),
        );
        if (!changed) return; // khác chỉ vì tên cha đổi: không có gì mới
        if (conflict) report.overwrittenPhone++;
        put(t, next);
        report.fromSheet++;
      } catch (e) {
        reject(t, row, message(e), id);
      }
    };

    // Cha trong cùng bảng (vd. mục tiêu dài hạn cha): dòng có cha chưa có trong máy chờ lượt sau,
    // để thứ tự dòng trên Sheet không làm dòng con bị từ chối. Hết tiến triển → xử lý nốt (báo lỗi nếu sai).
    const selfRefs = t.cols.filter((c) => c.ref?.table === t.key && !c.readOnly);
    const waiting = (row: SheetRow): boolean =>
      selfRefs.some((c) => {
        const v = key(row.obj[c.header]);
        if (v === '') return false;
        return c.ref!.by === 'id' ? !live(t.key).has(v) : ctx.idByName(t.key, v) === null;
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
      const id = r.keep || r.row.id;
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
      lines.push(r.row.id ? 0 : r.row.line);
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
