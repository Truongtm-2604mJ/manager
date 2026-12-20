// Cuộc sống: mặt, mốc, kế hoạch dài hạn và cây kế hoạch (FR-LIFE-01..05).
import { AppError } from '../../core/errors';
import type { BaseRecord } from '../../core/storage/types';
import { isYmd, type Ymd } from '../../core/util/date';
import { newId } from '../../core/util/id';
import { DEFAULT_AREAS, DEFAULT_MILESTONES } from '../model/life-defaults';
import type { Area, Goal, LongGoal, LongGoalStatus, Milestone } from '../model/types';
import type { PlanCtx } from './context';
import { existing, today } from './context';
import { startOf } from './time-spent';

const need = (v: string, code: string): string => {
  const n = v.trim();
  if (!n) throw new AppError(code);
  return n;
};

// ---- Mốc ----

/**
 * Bản cài mới có sẵn 7 mặt và 3 mốc (mã cố định, xem `life-defaults`). Chỉ thêm khi cả hai kho chưa từng có
 * bản ghi nào, kể cả trong thùng rác: mặt người dùng đã xóa không hiện lại, và dữ liệu đã chuyển từ bản cũ
 * không bị thêm gì.
 */
export async function seedLife(ctx: PlanCtx): Promise<void> {
  const { store } = ctx;
  if (
    store.all('areas', { includeTrashed: true }).length > 0 ||
    store.all('milestones', { includeTrashed: true }).length > 0
  ) {
    return;
  }
  await store.batch((tx) => {
    for (const a of DEFAULT_AREAS) tx.put<Area>('areas', { ...a, vision: '' });
    for (const m of DEFAULT_MILESTONES) tx.put<Milestone>('milestones', { ...m });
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
  const order = nextOrder(ctx.store.all<Milestone>('milestones'));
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

// ---- Mặt ----

/** So sánh số tường minh vì Infinity - Infinity = NaN. */
const cmpNum = (x: number, y: number): number => (x === y ? 0 : x > y ? 1 : -1);

const nextOrder = (list: { order: number | null }[]): number =>
  Math.max(0, ...list.map((x) => x.order ?? 0)) + 1;

/** Mặt còn sống, theo thứ tự (chưa có thứ tự thì sau cùng, rồi theo tên). */
export function sortedAreas(ctx: PlanCtx): Area[] {
  return ctx.store
    .all<Area>('areas')
    .sort(
      (a, b) =>
        cmpNum(a.order ?? Infinity, b.order ?? Infinity) || a.name.localeCompare(b.name, 'vi'),
    );
}

function areaName(ctx: PlanCtx, name: string, selfId?: string): string {
  const n = need(name, 'plan.area.name_required');
  if (ctx.store.all<Area>('areas').some((a) => a.id !== selfId && a.name === n)) {
    throw new AppError('plan.area.name_taken', n);
  }
  return n;
}

/**
 * Thêm mặt (xếp cuối) hoặc sửa tên, mong muốn. Trường bỏ trống = giữ nguyên bản đang lưu (đọc lúc ghi),
 * nên màn hình chỉ cần gửi điều người dùng đã đổi và không ghi đè thay đổi vừa đến từ đồng bộ.
 */
export async function saveArea(
  ctx: PlanCtx,
  input: { id?: string; name?: string; vision?: string },
): Promise<Area> {
  const cur = existing<Area>(ctx, 'areas', input.id);
  const name = areaName(ctx, input.name ?? cur?.name ?? '', cur?.id);
  return ctx.store.put<Area>('areas', {
    ...(cur ?? { id: newId('ar'), order: nextOrder(ctx.store.all<Area>('areas')) }),
    name,
    vision: input.vision ?? cur?.vision ?? '',
  });
}

/** Ghi lại `order` 1..n theo `ids`; mặt không có trong `ids` xếp sau, giữ thứ tự cũ. */
export async function reorderAreas(ctx: PlanCtx, ids: string[]): Promise<void> {
  const all = sortedAreas(ctx);
  const known = new Set(all.map((a) => a.id));
  for (const id of ids) if (!known.has(id)) throw new AppError('record.not_found', `areas/${id}`);
  const seq = [...new Set(ids), ...all.map((a) => a.id).filter((id) => !ids.includes(id))];
  await ctx.store.batch((tx) => {
    seq.forEach((id, i) => {
      tx.put<Area>('areas', { ...(all.find((a) => a.id === id) as Area), order: i + 1 });
    });
  });
}

/**
 * Xóa mặt vào thùng rác (khôi phục trong 30 ngày) khi không còn kế hoạch dài hạn nào; còn thì báo số lượng.
 * Mục tiêu 12 tuần đang gắn trực tiếp chỉ mất nhãn mặt.
 */
export async function deleteArea(ctx: PlanCtx, id: string): Promise<void> {
  getOrThrow<Area>(ctx, 'areas', id);
  const count = ctx.store.all<LongGoal>('longGoals').filter((g) => g.areaId === id).length;
  if (count > 0) throw new AppError('plan.area.in_use', id, { count });
  const goals = ctx.store.all<Goal>('goals').filter((g) => g.areaId === id);
  await ctx.store.batch((tx) => {
    for (const g of goals) tx.put<Goal>('goals', withoutKey(g, 'areaId'));
    tx.trash('areas', id);
  });
}

/** Mặt của mục tiêu 12 tuần: theo kế hoạch dài hạn đang gắn, không có thì mặt gắn trực tiếp. */
export function areaOfGoal(ctx: PlanCtx, goal: Goal): Area | undefined {
  const lg = goal.longGoalId ? ctx.store.get<LongGoal>('longGoals', goal.longGoalId) : undefined;
  const id = lg ? lg.areaId : goal.areaId;
  return id ? ctx.store.get<Area>('areas', id) : undefined;
}

function withoutKey<T extends object>(rec: T, key: keyof T): T {
  const out = { ...rec };
  delete out[key];
  return out;
}

// ---- Kế hoạch dài hạn ----

export interface LongGoalInput {
  id?: string;
  areaId: string;
  /** Mốc thời hạn; hoặc gửi `years`, mốc chưa có thì được tạo (hay khôi phục) cùng lúc. */
  milestoneId?: string;
  years?: number;
  /** Bỏ trống = giữ nguyên; `null` = gỡ (cùng cho `due`). */
  parentId?: string | null;
  name: string;
  why?: string;
  due?: Ymd | null;
  status?: LongGoalStatus;
  /** Các trường dưới: bỏ trống = giữ nguyên. */
  startOn?: Ymd;
  criteria?: string;
  metricFrom?: number | null;
  metricNow?: number | null;
  metricTo?: number | null;
  unit?: string;
  tradeoff?: string;
  obstacle?: string;
  solution?: string;
}

/** Mốc theo số năm: mốc còn sống, không có thì mốc có sẵn (kể cả đang trong thùng rác) hoặc mốc mới, chưa ghi. */
function milestoneOfYears(ctx: PlanCtx, years: number): { ms: Milestone; fresh: boolean } {
  const all = ctx.store.all<Milestone>('milestones');
  const live = all.find((m) => m.years === years);
  if (live) return { ms: live, fresh: false };
  if (!Number.isInteger(years) || years < 1) {
    throw new AppError('plan.longgoal.milestone_required', String(years));
  }
  const seed = DEFAULT_MILESTONES.find((m) => m.years === years);
  let name = seed?.name ?? `${years} năm`;
  // Tên mốc không được trùng (bảng con trên Sheet gọi mốc theo tên).
  for (let i = 2; all.some((m) => m.name === name); i++) name = `${years} năm (${i})`;
  const taken = !!seed && all.some((m) => m.id === seed.id);
  const ms = {
    id: seed && !taken ? seed.id : newId('ms'),
    name,
    years,
    order: nextOrder(all),
  } as Milestone;
  return { ms, fresh: true };
}

/** `null` năm = dài nhất. */
const span = (m: Milestone): number => (m.years === null ? Infinity : m.years);

export async function saveLongGoal(ctx: PlanCtx, input: LongGoalInput): Promise<LongGoal> {
  const { store } = ctx;
  const cur = existing<LongGoal>(ctx, 'longGoals', input.id);
  if (!input.areaId || !store.get<Area>('areas', input.areaId)) {
    throw new AppError('plan.longgoal.area_required', input.areaId || undefined);
  }
  const found = input.milestoneId
    ? store.get<Milestone>('milestones', input.milestoneId)
    : undefined;
  if (!found && (input.milestoneId || input.years === undefined)) {
    throw new AppError('plan.longgoal.milestone_required', input.milestoneId || undefined);
  }
  const { ms, fresh } = found
    ? { ms: found, fresh: false }
    : milestoneOfYears(ctx, input.years as number);
  const name = need(input.name, 'plan.longgoal.name_required');
  const all = store.all<LongGoal>('longGoals');
  if (all.some((g) => g.id !== cur?.id && g.name === name)) {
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
    if (!parent || !pms || !(span(pms) > span(ms))) {
      throw new AppError('plan.longgoal.parent_shorter', parentId);
    }
  }
  // Con hiện có phải còn ngắn hơn mốc mới (được khác mặt).
  if (cur) {
    for (const c of all.filter((g) => g.parentId === cur.id)) {
      const cms = store.get<Milestone>('milestones', c.milestoneId);
      if (cms && !(span(ms) > span(cms))) throw new AppError('plan.longgoal.parent_shorter', c.id);
    }
  }

  const startOn = input.startOn || (cur ? startOf(cur) : today(ctx));
  if (!isYmd(startOn)) throw new AppError('plan.longgoal.bad_start', startOn);
  if (due && due <= startOn) throw new AppError('plan.longgoal.end_before_start', due);

  const pick = <K extends keyof LongGoalInput & keyof LongGoal>(k: K) =>
    (input[k] === undefined ? cur?.[k] : input[k]) as LongGoal[K];
  const metricNow = pick('metricNow') ?? null;
  const metricTo = pick('metricTo') ?? null;
  // Chưa ghi giá trị ban đầu: lấy giá trị hiện tại lúc đặt chỉ số làm điểm xuất phát.
  const metricFrom = pick('metricFrom') ?? (metricTo === null ? null : metricNow);

  const next: LongGoal = {
    ...(cur ?? {}),
    id: cur?.id ?? newId('lg'),
    areaId: input.areaId,
    milestoneId: ms.id,
    name,
    startOn,
    criteria: pick('criteria') ?? '',
    metricFrom,
    metricNow,
    metricTo,
    unit: pick('unit') ?? '',
    tradeoff: pick('tradeoff') ?? '',
    obstacle: pick('obstacle') ?? '',
    solution: pick('solution') ?? '',
    why: input.why ?? cur?.why ?? '',
    status: input.status ?? cur?.status ?? 'active',
  } as LongGoal;
  delete next.parentId;
  delete next.due;
  if (parentId) next.parentId = parentId;
  if (due) next.due = due;
  if (!fresh) return store.put<LongGoal>('longGoals', next);
  await store.batch((tx) => {
    tx.put<Milestone>('milestones', ms);
    tx.put<LongGoal>('longGoals', next);
  });
  return store.get<LongGoal>('longGoals', next.id)!;
}

/** Cập nhật riêng giá trị hiện tại của chỉ số. */
export async function setLongGoalNow(
  ctx: PlanCtx,
  id: string,
  value: number | null,
): Promise<LongGoal> {
  const cur = getOrThrow<LongGoal>(ctx, 'longGoals', id);
  return ctx.store.put<LongGoal>('longGoals', { ...cur, metricNow: value });
}

/** Mục tiêu chưa ghi ngày bắt đầu (tạo từ bản cũ hoặc gõ trên Sheet) lấy ngày tạo, để ngày này lên được Sheet. */
export async function fillStartDates(ctx: PlanCtx): Promise<void> {
  const list = ctx.store.all<LongGoal>('longGoals').filter((g) => !g.startOn);
  if (list.length === 0) return;
  await ctx.store.batch((tx) => {
    for (const g of list) tx.put<LongGoal>('longGoals', { ...g, startOn: startOf(g) });
  });
}

/** Gỡ liên kết con rồi đưa kế hoạch vào thùng rác; không dây chuyền (FR-LIFE-04). */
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

// ---- Cây kế hoạch ----

export interface GoalTreeNode {
  area: Area | null;
  milestone: Milestone | null;
  longGoal: LongGoal;
  /** Mục tiêu 12 tuần gắn trực tiếp, mọi chu kỳ. */
  goals: Goal[];
  children: GoalTreeNode[];
}

/**
 * Cây kế hoạch dài hạn, của một mặt hoặc của tất cả (xếp theo mặt). Kế hoạch có cha ở mặt khác (hay cha
 * không nằm trong phạm vi) là gốc của cây trong mặt của nó.
 */
export function goalTree(ctx: PlanCtx, areaId?: string): GoalTreeNode[] {
  return treeOf(ctx, (g) => !areaId || g.areaId === areaId);
}

/** Cây của những kế hoạch mà mặt không còn (xóa ở máy khác rồi đồng bộ về): để vẫn thấy và đổi sang mặt khác. */
export function orphanTree(ctx: PlanCtx): GoalTreeNode[] {
  const live = new Set(ctx.store.all<Area>('areas').map((a) => a.id));
  return treeOf(ctx, (g) => !live.has(g.areaId));
}

function treeOf(ctx: PlanCtx, pick: (g: LongGoal) => boolean): GoalTreeNode[] {
  const { store } = ctx;
  const lgs = store.all<LongGoal>('longGoals').filter(pick);
  const ids = new Set(lgs.map((g) => g.id));
  const ms = new Map(store.all<Milestone>('milestones').map((m) => [m.id, m]));
  const areas = new Map(store.all<Area>('areas').map((a) => [a.id, a]));
  const areaOrder = (g: LongGoal): number => areas.get(g.areaId)?.order ?? Infinity;
  const goals = store.all<Goal>('goals');
  // Dài nhất trước; mốc thiếu xếp như 0 năm.
  const rank = (g: LongGoal): number => {
    const m = ms.get(g.milestoneId);
    return m ? span(m) : 0;
  };
  const sorted = (xs: LongGoal[]): LongGoal[] =>
    [...xs].sort(
      (a, b) =>
        cmpNum(areaOrder(a), areaOrder(b)) ||
        a.areaId.localeCompare(b.areaId) ||
        cmpNum(rank(b), rank(a)) ||
        a.name.localeCompare(b.name, 'vi'),
    );
  const build = (g: LongGoal, depth: number): GoalTreeNode => ({
    area: areas.get(g.areaId) ?? null,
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

/**
 * Mọi kế hoạch dài hạn chia theo mặt (đúng thứ tự mặt), trong mỗi mặt mốc ngắn trước; kế hoạch mà mặt không còn
 * nằm cuối, `area: null`. Dùng cho danh sách chọn kế hoạch trong biểu mẫu mục tiêu 12 tuần.
 */
export function plansByArea(ctx: PlanCtx): { area: Area | null; plans: LongGoal[] }[] {
  const ms = new Map(ctx.store.all<Milestone>('milestones').map((m) => [m.id, m]));
  const rank = (g: LongGoal): number => {
    const m = ms.get(g.milestoneId);
    return m ? span(m) : 0;
  };
  const sorted = (xs: LongGoal[]): LongGoal[] =>
    [...xs].sort((a, b) => cmpNum(rank(a), rank(b)) || a.name.localeCompare(b.name, 'vi'));
  const all = ctx.store.all<LongGoal>('longGoals');
  const areas = sortedAreas(ctx);
  const known = new Set(areas.map((a) => a.id));
  const groups = areas.map((area) => ({
    area: area as Area | null,
    plans: sorted(all.filter((g) => g.areaId === area.id)),
  }));
  const orphans = sorted(all.filter((g) => !known.has(g.areaId)));
  return [...groups, ...(orphans.length > 0 ? [{ area: null, plans: orphans }] : [])].filter(
    (g) => g.plans.length > 0,
  );
}

/** Mục tiêu 12 tuần chưa gắn mục tiêu dài hạn nào còn sống (mục "Chưa gắn"). */
export function unlinkedGoals(ctx: PlanCtx): Goal[] {
  const live = new Set(ctx.store.all<LongGoal>('longGoals').map((g) => g.id));
  return ctx.store.all<Goal>('goals').filter((g) => !g.longGoalId || !live.has(g.longGoalId));
}
