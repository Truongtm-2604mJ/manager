// Xóa/khôi phục dây chuyền (FR-CYC-04, FR-DATA-02). Con cháu mang đúng `deletedAt` của gốc.
import { AppError } from '../../core/errors';
import type { RecordStore } from '../../core/storage/record-store';
import type { BaseRecord } from '../../core/storage/types';
import type { PlanCtx } from './context';

export interface ChildLink {
  table: string;
  field: string;
}

/** Cha → các bảng con (khóa ngoại nằm ở bảng con). */
export const CHILDREN: Record<string, ChildLink[]> = {
  cycles: [
    { table: 'goals', field: 'cycleId' },
    { table: 'blocks', field: 'cycleId' },
    { table: 'weekReviews', field: 'cycleId' },
    { table: 'cycleReviews', field: 'cycleId' },
  ],
  goals: [{ table: 'tactics', field: 'goalId' }],
  tactics: [
    { table: 'weekTasks', field: 'tacticId' },
    { table: 'steps', field: 'tacticId' },
  ],
  weekTasks: [{ table: 'dayTasks', field: 'weekTaskId' }],
};

const PARENT: Record<string, { table: string; field: string }> = {};
for (const [parent, links] of Object.entries(CHILDREN)) {
  for (const l of links) PARENT[l.table] = { table: parent, field: l.field };
}

// Thứ tự từ trên xuống để afterSync lan từ cha sang con trong một lượt.
const TOP_DOWN = [
  'goals',
  'blocks',
  'weekReviews',
  'cycleReviews',
  'tactics',
  'steps',
  'weekTasks',
  'dayTasks',
];

const fk = (rec: BaseRecord, field: string): unknown =>
  (rec as unknown as Record<string, unknown>)[field];

export interface Node {
  table: string;
  rec: BaseRecord;
}

export function collect(
  store: RecordStore,
  table: string,
  id: string,
  accept: (rec: BaseRecord) => boolean,
): Node[] {
  const out: Node[] = [];
  const walk = (t: string, pid: string): void => {
    for (const link of CHILDREN[t] ?? []) {
      for (const rec of store.all<BaseRecord>(link.table, { includeTrashed: true })) {
        if (fk(rec, link.field) !== pid || !accept(rec)) continue;
        out.push({ table: link.table, rec });
        walk(link.table, rec.id);
      }
    }
  };
  walk(table, id);
  return out;
}

function tally(nodes: Node[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const n of nodes) out[n.table] = (out[n.table] ?? 0) + 1;
  return out;
}

/** Số con cháu còn sống theo bảng. */
export function countDescendants(
  store: RecordStore,
  table: string,
  id: string,
): Record<string, number> {
  return tally(collect(store, table, id, (r) => !r.deletedAt));
}

/** Một batch: gốc và mọi con cháu còn sống cùng nhận `deletedAt` của lần xóa này. */
export async function trashCascade(
  ctx: PlanCtx,
  table: string,
  id: string,
): Promise<Record<string, number>> {
  const root = ctx.store.get<BaseRecord>(table, id, { includeTrashed: true });
  if (!root) throw new AppError('record.not_found', `${table}/${id}`);
  if (root.deletedAt) throw new AppError('record.trashed', `${table}/${id}`, { table, id });
  const nodes = collect(ctx.store, table, id, (r) => !r.deletedAt);
  await ctx.store.batch((tx) => {
    tx.trash(table, id);
    for (const n of nodes) tx.trash(n.table, n.rec.id);
  });
  return tally(nodes);
}

/** Khôi phục gốc và các con cháu mang cùng `deletedAt`; con bị xóa riêng trước đó giữ nguyên. */
export async function restoreCascade(ctx: PlanCtx, table: string, id: string): Promise<void> {
  const { store } = ctx;
  const root = store.get<BaseRecord>(table, id, { includeTrashed: true });
  if (!root) throw new AppError('record.not_found', `${table}/${id}`);
  const link = PARENT[table];
  if (link) {
    const pid = fk(root, link.field);
    const parent =
      typeof pid === 'string' ? store.get(link.table, pid, { includeTrashed: true }) : undefined;
    if (parent?.deletedAt) {
      throw new AppError('plan.restore.parent_trashed', `${link.table}/${parent.id}`);
    }
  }
  const stamp = root.deletedAt;
  const nodes = stamp ? collect(store, table, id, (r) => r.deletedAt === stamp) : [];
  await store.batch((tx) => {
    if (stamp) tx.restore(table, id);
    for (const n of nodes) tx.restore(n.table, n.rec.id);
  });
}

/** Sau đồng bộ: con còn sống của cha đã xóa vào thùng rác, mang dấu của cha. Mồ côi thật bị bỏ qua. */
export async function afterSync(ctx: PlanCtx): Promise<number> {
  const { store } = ctx;
  const stamps = new Map<string, string>();
  const todo: Node[] = [];
  for (const table of TOP_DOWN) {
    const link = PARENT[table];
    for (const rec of store.all<BaseRecord>(table)) {
      const pid = fk(rec, link.field);
      if (typeof pid !== 'string') continue;
      const stamp =
        stamps.get(`${link.table}/${pid}`) ??
        store.get(link.table, pid, { includeTrashed: true })?.deletedAt;
      if (!stamp) continue;
      stamps.set(`${table}/${rec.id}`, stamp);
      todo.push({ table, rec: { ...rec, deletedAt: stamp } });
    }
  }
  if (todo.length === 0) return 0;
  await store.batch((tx) => {
    for (const n of todo) tx.put(n.table, n.rec);
  });
  return todo.length;
}
