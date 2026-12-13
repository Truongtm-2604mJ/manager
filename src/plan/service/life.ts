// Cuộc sống: tầm nhìn, mốc, lĩnh vực, mục tiêu dài hạn và cây mục tiêu (FR-LIFE-01..05).
import { AppError } from '../../core/errors';
import type { BaseRecord } from '../../core/storage/types';
import type { Ymd } from '../../core/util/date';
import { newId } from '../../core/util/id';
import { SUGGESTED_MILESTONES } from '../model/settings';
import type {
  Area,
  Goal,
  Group,
  LongGoal,
  LongGoalStatus,
  Milestone,
  Vision,
} from '../model/types';
import type { PlanCtx } from './context';
import { existing } from './context';

type NewMilestone = Omit<Milestone, 'id' | 'createdAt' | 'updatedAt'>;

const need = (v: string, code: string): string => {
  const n = v.trim();
  if (!n) throw new AppError(code);
  return n;
};

// ---- Tầm nhìn ----

export async function setVision(ctx: PlanCtx, group: Group, text: string): Promise<Vision> {
  const all = ctx.store.all<Vision>('visions', { includeTrashed: true });
  const cur = all.find((v) => v.group === group && !v.deletedAt);
  const old = all.find((v) => v.group === group && v.deletedAt);
  if (!cur && old)
    throw new AppError('record.trashed', `visions/${old.id}`, { table: 'visions', id: old.id });
  return ctx.store.put<Vision>('visions', { ...(cur ?? { id: newId('vs'), group }), text });
}

// ---- Mốc ----

export function suggestedMilestones(): NewMilestone[] {
  return SUGGESTED_MILESTONES.map((m) => ({ ...m }));
}

export async function seedMilestones(ctx: PlanCtx): Promise<void> {
  if (ctx.store.all<Milestone>('milestones').length > 0) return;
  await ctx.store.batch((tx) => {
    for (const m of suggestedMilestones())
      tx.put<Milestone>('milestones', { id: newId('ms'), ...m });
  });
}

function msName(ctx: PlanCtx, name: string, selfId?: string): string {
  const n = need(name, 'plan.milestone.name_required');
  if (ctx.store.all<Milestone>('milestones').some((m) => m.id !== selfId && m.name === n)) {
    throw new AppError('plan.milestone.name_taken', n);
  }
  return n;
}

export async function addMilestone(
  ctx: PlanCtx,
  input: { name: string; years: number | null },
): Promise<Milestone> {
  const name = msName(ctx, input.name);
  const order = Math.max(0, ...ctx.store.all<Milestone>('milestones').map((m) => m.order ?? 0)) + 1;
  return ctx.store.put<Milestone>('milestones', {
    id: newId('ms'),
    name,
    years: input.years,
    order,
  });
}

function getOrThrow<T extends { id: string }>(ctx: PlanCtx, table: string, id: string): T {
  return existing<BaseRecord>(ctx, table, id) as unknown as T;
}

export async function renameMilestone(ctx: PlanCtx, id: string, name: string): Promise<Milestone> {
  const cur = getOrThrow<Milestone>(ctx, 'milestones', id);
  return ctx.store.put<Milestone>('milestones', { ...cur, name: msName(ctx, name, id) });
}

/** Ghi lại `order` 1..n theo thứ tự `ids`; mốc không có trong `ids` xếp sau, giữ thứ tự cũ. */
export async function reorderMilestones(ctx: PlanCtx, ids: string[]): Promise<void> {
  const all = ctx.store.all<Milestone>('milestones');
  const known = new Set(all.map((m) => m.id));
  for (const id of ids)
    if (!known.has(id)) throw new AppError('record.not_found', `milestones/${id}`);
  const rest = all
    .filter((m) => !ids.includes(m.id))
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((m) => m.id);
  const seq = [...new Set(ids), ...rest];
  await ctx.store.batch((tx) => {
    seq.forEach((id, i) => {
      const cur = all.find((m) => m.id === id) as Milestone;
      tx.put<Milestone>('milestones', { ...cur, order: i + 1 });
    });
  });
}

export async function deleteMilestone(ctx: PlanCtx, id: string): Promise<void> {
  getOrThrow<Milestone>(ctx, 'milestones', id);
  const count = ctx.store.all<LongGoal>('longGoals').filter((g) => g.milestoneId === id).length;
  if (count > 0) throw new AppError('plan.milestone.in_use', id, { count });
  await ctx.store.trash('milestones', id);
}

// ---- Lĩnh vực ----

function areaName(ctx: PlanCtx, group: Group, name: string, selfId?: string): string {
  const n = need(name, 'plan.area.name_required');
  if (
    ctx.store.all<Area>('areas').some((a) => a.id !== selfId && a.group === group && a.name === n)
  ) {
    throw new AppError('plan.area.name_taken', n);
  }
  return n;
}

export async function addArea(ctx: PlanCtx, input: { group: Group; name: string }): Promise<Area> {
  const name = areaName(ctx, input.group, input.name);
  return ctx.store.put<Area>('areas', { id: newId('ar'), group: input.group, name });
}

export async function renameArea(ctx: PlanCtx, id: string, name: string): Promise<Area> {
  const cur = getOrThrow<Area>(ctx, 'areas', id);
  return ctx.store.put<Area>('areas', { ...cur, name: areaName(ctx, cur.group, name, id) });
}

/**
 * Gỡ nhãn khỏi mục tiêu dài hạn và mục tiêu 12 tuần, không xóa mục tiêu nào, rồi đưa lĩnh vực vào
 * thùng rác (khôi phục trong 30 ngày). Khôi phục lĩnh vực không gắn lại nhãn đã gỡ.
 */
export async function deleteArea(ctx: PlanCtx, id: string): Promise<void> {
  getOrThrow<Area>(ctx, 'areas', id);
  const lgs = ctx.store.all<LongGoal>('longGoals').filter((g) => g.areaId === id);
  const goals = ctx.store.all<Goal>('goals').filter((g) => g.areaId === id);
  await ctx.store.batch((tx) => {
    for (const g of lgs) tx.put<LongGoal>('longGoals', withoutKey(g, 'areaId'));
    for (const g of goals) tx.put<Goal>('goals', withoutKey(g, 'areaId'));
    tx.trash('areas', id);
  });
}

function withoutKey<T extends object>(rec: T, key: keyof T): T {
  const out = { ...rec };
  delete out[key];
  return out;
}

// ---- Mục tiêu dài hạn ----

export interface LongGoalInput {
  id?: string;
  group: Group;
  milestoneId: string;
  /** Bỏ trống = giữ nguyên; `null` = gỡ (cùng cho `parentId`, `due`). */
  areaId?: string | null;
  parentId?: string | null;
  name: string;
  why?: string;
  due?: Ymd | null;
  status?: LongGoalStatus;
}

/** `null` năm = dài nhất. */
const span = (m: Milestone): number => (m.years === null ? Infinity : m.years);

export async function saveLongGoal(ctx: PlanCtx, input: LongGoalInput): Promise<LongGoal> {
  const { store } = ctx;
  const cur = existing<LongGoal>(ctx, 'longGoals', input.id);
  if (input.group !== 'work' && input.group !== 'self')
    throw new AppError('plan.longgoal.group_required');
  if (!input.milestoneId) throw new AppError('plan.longgoal.milestone_required');
  const ms = store.get<Milestone>('milestones', input.milestoneId);
  if (!ms) throw new AppError('plan.longgoal.milestone_required', input.milestoneId);
  const name = need(input.name, 'plan.longgoal.name_required');
  const all = store.all<LongGoal>('longGoals');
  if (all.some((g) => g.id !== cur?.id && g.group === input.group && g.name === name)) {
    throw new AppError('plan.longgoal.name_taken', name);
  }
  const byId = new Map(all.map((g) => [g.id, g]));

  // Giá trị hiệu lực: bỏ trống = giữ, null = gỡ. Cha thừa hưởng đã mất thì bỏ liên kết (như saveGoal).
  let parentId: string | undefined;
  if (input.parentId === undefined) {
    parentId = cur?.parentId && byId.has(cur.parentId) ? cur.parentId : undefined;
  } else {
    parentId = input.parentId ?? undefined;
  }
  const areaId = input.areaId === undefined ? cur?.areaId : (input.areaId ?? undefined);
  const due = input.due === undefined ? cur?.due : (input.due ?? undefined);

  if (parentId) {
    // Không vòng: đi ngược từ cha, gặp chính mình là vòng.
    for (
      let p = byId.get(parentId), n = 0;
      p && n <= all.length;
      p = byId.get(p.parentId ?? ''), n++
    ) {
      if (cur && p.id === cur.id) throw new AppError('plan.longgoal.cycle', cur.id);
    }
    const parent = byId.get(parentId);
    const pms = parent && store.get<Milestone>('milestones', parent.milestoneId);
    if (!parent || !pms || parent.group !== input.group || !(span(pms) > span(ms))) {
      throw new AppError('plan.longgoal.parent_shorter', parentId);
    }
  }
  // Con hiện có phải cùng nhóm và còn ngắn hơn mốc mới.
  if (cur) {
    for (const c of all.filter((g) => g.parentId === cur.id)) {
      const cms = store.get<Milestone>('milestones', c.milestoneId);
      if (c.group !== input.group || (cms && !(span(ms) > span(cms)))) {
        throw new AppError('plan.longgoal.parent_shorter', c.id);
      }
    }
  }

  const next: LongGoal = {
    ...(cur ?? {}),
    id: cur?.id ?? newId('lg'),
    group: input.group,
    milestoneId: input.milestoneId,
    name,
    why: input.why ?? cur?.why ?? '',
    status: input.status ?? cur?.status ?? 'active',
  } as LongGoal;
  delete next.areaId;
  delete next.parentId;
  delete next.due;
  if (areaId) next.areaId = areaId;
  if (parentId) next.parentId = parentId;
  if (due) next.due = due;
  return store.put<LongGoal>('longGoals', next);
}

/** Gỡ liên kết con rồi đưa mục tiêu vào thùng rác; không dây chuyền (FR-LIFE-04). */
export async function deleteLongGoal(
  ctx: PlanCtx,
  id: string,
): Promise<{ unlinkedChildren: number }> {
  getOrThrow<LongGoal>(ctx, 'longGoals', id);
  const kids = ctx.store.all<LongGoal>('longGoals').filter((g) => g.parentId === id);
  const goals = ctx.store.all<Goal>('goals').filter((g) => g.longGoalId === id);
  await ctx.store.batch((tx) => {
    for (const k of kids) tx.put<LongGoal>('longGoals', withoutKey(k, 'parentId'));
    for (const g of goals) tx.put<Goal>('goals', withoutKey(g, 'longGoalId'));
    tx.trash('longGoals', id);
  });
  return { unlinkedChildren: kids.length };
}

// ---- Cây mục tiêu ----

export interface GoalTreeNode {
  group: Group;
  milestone: Milestone | null;
  longGoal: LongGoal;
  /** Mục tiêu 12 tuần gắn trực tiếp, mọi chu kỳ. */
  goals: Goal[];
  children: GoalTreeNode[];
}

export function goalTree(ctx: PlanCtx, group?: Group): GoalTreeNode[] {
  const { store } = ctx;
  const lgs = store.all<LongGoal>('longGoals').filter((g) => !group || g.group === group);
  const ids = new Set(lgs.map((g) => g.id));
  const ms = new Map(store.all<Milestone>('milestones').map((m) => [m.id, m]));
  const goals = store.all<Goal>('goals');
  // Dài nhất trước; mốc thiếu xếp như 0 năm. So sánh tường minh vì Infinity - Infinity = NaN.
  const rank = (g: LongGoal): number => {
    const m = ms.get(g.milestoneId);
    return m ? span(m) : 0;
  };
  const byRank = (a: LongGoal, b: LongGoal): number => {
    const x = rank(a);
    const y = rank(b);
    return x === y ? 0 : x > y ? -1 : 1;
  };
  const sorted = (xs: LongGoal[]): LongGoal[] =>
    [...xs].sort(
      (a, b) =>
        a.group.localeCompare(b.group) || byRank(a, b) || a.name.localeCompare(b.name, 'vi'),
    );
  const build = (g: LongGoal, depth: number): GoalTreeNode => ({
    group: g.group,
    milestone: ms.get(g.milestoneId) ?? null,
    longGoal: g,
    goals: goals.filter((x) => x.longGoalId === g.id),
    children:
      depth > lgs.length
        ? []
        : sorted(lgs.filter((c) => c.parentId === g.id)).map((c) => build(c, depth + 1)),
  });
  return sorted(lgs.filter((g) => !g.parentId || !ids.has(g.parentId))).map((g) => build(g, 0));
}

/** Mục tiêu 12 tuần chưa gắn mục tiêu dài hạn nào còn sống (mục "Chưa gắn"). */
export function unlinkedGoals(ctx: PlanCtx): Goal[] {
  const live = new Set(ctx.store.all<LongGoal>('longGoals').map((g) => g.id));
  return ctx.store.all<Goal>('goals').filter((g) => !g.longGoalId || !live.has(g.longGoalId));
}
