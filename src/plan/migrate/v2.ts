// Chuyển dữ liệu Kế hoạch từ phiên bản 1 sang 2: Cuộc sống 7 mặt (thiết kế mục 6.1).
// Hàm thuần: không dùng giờ hệ thống hay mã ngẫu nhiên, cùng đầu vào cho cùng kết quả.
import type { Migration } from '../../core/migrate/migrate';
import type { BaseRecord } from '../../core/storage/types';
import { DEFAULT_AREAS, DEFAULT_MILESTONES } from '../model/life-defaults';

/** Thời điểm cố định cho bản ghi tạo mới, và cho mốc bị bỏ khi dữ liệu không có `updatedAt`. */
const STAMP = '2026-12-20T00:00:00.000Z';

type OldGroup = 'work' | 'self';
// Kiểu bản ghi cũ tự khai ở đây, không dùng kiểu trong `types.ts` (sẽ đổi sang bản mới).
type OldArea = BaseRecord & { group: OldGroup; name: string };
type OldVision = BaseRecord & { group: OldGroup; text: string };
type OldLongGoal = BaseRecord & {
  group: OldGroup;
  areaId?: string;
  name: string;
  milestoneId: string;
};
type OldGoal = BaseRecord & { longGoalId?: string; areaId?: string };
type OldMilestone = BaseRecord & { name: string; years: number | null };
type NewArea = BaseRecord & { name: string; vision: string; order: number };

const DEFAULT_AREA_OF: Record<OldGroup, string> = { work: 'ar-su-nghiep', self: 'ar-ca-nhan' };
const GROUP_SUFFIX: Record<OldGroup, string> = { work: 'Work', self: 'Personal' };
const OLD_GROUP_NAMES: Record<OldGroup, [old: string, next: string]> = {
  work: ['Công ty', 'Work'],
  self: ['Cá nhân', 'Personal'],
};

/** So sánh theo mã đơn vị, không phụ thuộc ngôn ngữ máy. */
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const byId = (a: BaseRecord, b: BaseRecord): number => cmp(a.id, b.id);

/** Khóa so tên mặt: NFC, bỏ khoảng trắng đầu cuối, gộp khoảng trắng trong, không phân biệt hoa thường. */
const areaKey = (name: string): string =>
  name.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

/** Mặt riêng từ lĩnh vực cũ: bỏ `group`, thêm `vision` trống; `order` gán sau. */
function toNewArea(a: OldArea): NewArea {
  const next: Partial<OldArea> & NewArea = { ...a, vision: '', order: 0 };
  delete next.group;
  return next;
}

function migrateAreas(
  s: Record<string, BaseRecord[]>,
  visions: OldVision[],
): { areas: NewArea[]; resolve: (id: string | undefined) => string | undefined } {
  const areas: NewArea[] = DEFAULT_AREAS.map((a) => ({
    ...a,
    vision: '',
    createdAt: STAMP,
    updatedAt: STAMP,
  }));
  const target = new Map<string, string>(DEFAULT_AREAS.map((a) => [areaKey(a.name), a.id]));
  const mapped = new Map<string, string>(); // mã lĩnh vực cũ → mã mặt mới

  const old = ((s.areas ?? []) as OldArea[]).slice().sort(byId);
  const extras: NewArea[] = [];
  for (const a of old.filter((x) => !x.deletedAt)) {
    const key = areaKey(a.name);
    let id = target.get(key);
    if (!id) {
      extras.push(toNewArea(a));
      id = a.id;
      target.set(key, id);
    }
    mapped.set(a.id, id);
  }
  const trashed: NewArea[] = [];
  for (const a of old.filter((x) => x.deletedAt)) {
    const id = target.get(areaKey(a.name));
    if (id) mapped.set(a.id, id);
    else {
      trashed.push(toNewArea(a));
      mapped.set(a.id, a.id);
    }
  }
  const byNameId = (x: NewArea, y: NewArea): number =>
    cmp(x.name.trim(), y.name.trim()) || byId(x, y);
  let order = DEFAULT_AREAS.length;
  for (const a of [...extras.sort(byNameId), ...trashed.sort(byNameId)]) {
    a.order = ++order;
    areas.push(a);
  }

  // Tầm nhìn: mỗi nhóm lấy bản sống, có chữ, `updatedAt` mới nhất (hòa thì mã nhỏ).
  for (const group of ['work', 'self'] as const) {
    const best = visions
      .filter((v) => v.group === group && !v.deletedAt && v.text.trim() !== '')
      .sort((a, b) => cmp(b.updatedAt, a.updatedAt) || byId(a, b))[0];
    if (best) areas.find((a) => a.id === DEFAULT_AREA_OF[group])!.vision = best.text;
  }

  const live = new Set(areas.filter((a) => !a.deletedAt).map((a) => a.id));
  const resolve = (id: string | undefined): string | undefined => {
    const to = id === undefined ? undefined : mapped.get(id);
    return to !== undefined && live.has(to) ? to : undefined;
  };
  return { areas, resolve };
}

/** Tên kế hoạch dài hạn không trùng nhau (chỉ xét bản sống): bản trùng thêm hậu tố nhóm, rồi " 2", " 3". */
function renameDuplicates(goals: OldLongGoal[]): Map<string, string> {
  const live = goals.filter((g) => !g.deletedAt).sort(byId);
  const count = new Map<string, number>();
  for (const g of live) count.set(g.name.trim(), (count.get(g.name.trim()) ?? 0) + 1);
  const taken = new Set(
    live.filter((g) => count.get(g.name.trim()) === 1).map((g) => g.name.trim()),
  );
  const renamed = new Map<string, string>();
  for (const g of live.filter((x) => count.get(x.name.trim())! > 1)) {
    const base = `${g.name.trim()} (${GROUP_SUFFIX[g.group]})`;
    let name = base;
    for (let n = 2; taken.has(name); n++) name = `${base} ${n}`;
    taken.add(name);
    renamed.set(g.id, name);
  }
  return renamed;
}

function migrateMilestones(
  list: OldMilestone[],
  longGoals: OldLongGoal[],
  taken: Set<string>,
  stamp: string,
): BaseRecord[] {
  const live = list.filter((m) => !m.deletedAt);
  const withPlan = new Set(longGoals.map((g) => g.milestoneId));
  const out: BaseRecord[] = list.map((m) => {
    const suggested =
      (m.name === '10 năm' && m.years === 10) || (m.name === 'Cả đời' && m.years === null);
    if (m.deletedAt || !suggested || withPlan.has(m.id)) return m;
    return { ...m, deletedAt: stamp, updatedAt: stamp };
  });
  for (const d of DEFAULT_MILESTONES) {
    if (live.some((m) => m.years === d.years || m.name === d.name) || taken.has(d.id)) continue;
    out.push({ ...d, createdAt: STAMP, updatedAt: STAMP } as BaseRecord);
  }
  return out;
}

export const toV2: Migration = {
  to: 2,
  up(input) {
    const s = structuredClone(input).stores;
    const longGoals = (s.longGoals ?? []) as OldLongGoal[];
    const { areas, resolve } = migrateAreas(s, (s.visions ?? []) as OldVision[]);

    const renamed = renameDuplicates(longGoals);
    const newLongGoals = longGoals.map((g) => {
      const { group, ...rest } = g;
      return {
        ...rest,
        name: renamed.get(g.id) ?? g.name,
        areaId: resolve(g.areaId) ?? DEFAULT_AREA_OF[group],
      };
    });

    const liveLong = new Set(longGoals.filter((g) => !g.deletedAt).map((g) => g.id));
    const goals = ((s.goals ?? []) as OldGoal[]).map((g) => {
      const { areaId, ...rest } = g;
      if (g.longGoalId && liveLong.has(g.longGoalId)) return rest;
      const next = resolve(areaId);
      return next ? { ...rest, areaId: next } : rest;
    });

    const all = Object.values(s).flat();
    const stamp =
      all
        .map((r) => r.updatedAt)
        .filter(Boolean)
        .sort()
        .pop() ?? STAMP;
    const milestones = migrateMilestones(
      (s.milestones ?? []) as OldMilestone[],
      longGoals,
      new Set(all.map((r) => r.id)),
      stamp,
    );

    const settings = s.settings?.map((r) => {
      const names = (r as BaseRecord & { groupNames?: Record<OldGroup, string> }).groupNames;
      if (!names) return r;
      const groupNames = { ...names };
      for (const g of ['work', 'self'] as const) {
        const [oldName, newName] = OLD_GROUP_NAMES[g];
        if (names[g] === oldName) groupNames[g] = newName;
      }
      return { ...r, groupNames };
    });

    return {
      ...input,
      stores: {
        ...s,
        areas,
        visions: [],
        longGoals: newLongGoals,
        goals,
        milestones,
        ...(settings ? { settings } : {}),
      },
    };
  },
};
