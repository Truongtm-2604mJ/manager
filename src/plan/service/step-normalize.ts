// Chuẩn hóa bước (FR-STEP-14..17): lặp lại được, không ghi gì khi dữ liệu đã chuẩn.
import { newId } from '../../core/util/id';
import type { DayTask, Step, Tactic, WeekTask } from '../model/types';
import type { PlanCtx } from './context';
import { stepKey } from './step';

const PREFIX = /^\[[xX ]\] ?/;

const same = (a: readonly string[] | undefined, b: readonly string[]): boolean =>
  !!a && a.length === b.length && a.every((v, i) => v === b[i]);

const rank = (s: Step): number => s.order ?? Infinity;
const cmpKeep = (a: Step, b: Step): number =>
  (rank(a) === rank(b) ? 0 : rank(a) < rank(b) ? -1 : 1) ||
  a.createdAt.localeCompare(b.createdAt) ||
  a.id.localeCompare(b.id);

/** Gộp bước trùng tên, đổi dòng `[x] ...` cũ thành bước ở bảng Bước. Trả số bản ghi đã ghi. */
export async function normalizeSteps(ctx: PlanCtx): Promise<number> {
  const { store } = ctx;
  const tactics = new Set(store.all<Tactic>('tactics').map((t) => t.id));
  const putSteps = new Map<string, Step>();
  const trashSteps = new Set<string>();
  const putWeeks = new Map<string, WeekTask>();
  const putDays = new Map<string, DayTask>();

  // 1. Gộp trùng; dựng bản đồ bước theo nhiệm vụ.
  const byTactic = new Map<string, Map<string, Step>>();
  const live = new Map<string, Step[]>();
  for (const s of store.all<Step>('steps')) {
    if (!tactics.has(s.tacticId)) continue;
    const l = live.get(s.tacticId) ?? [];
    l.push(s);
    live.set(s.tacticId, l);
  }
  for (const [tacticId, list] of live) {
    const groups = new Map<string, Step[]>();
    for (const s of list) {
      const k = stepKey(s.name);
      groups.set(k, [...(groups.get(k) ?? []), s]);
    }
    const map = new Map<string, Step>();
    for (const [k, g] of groups) {
      g.sort(cmpKeep);
      const keep = g[0];
      let next = keep;
      if (g.length > 1) {
        const dones = g.filter((s) => s.done).map((s) => s.doneOn);
        const doneOn = dones.filter((d): d is string => !!d).sort()[0];
        next = { ...keep, done: dones.length > 0 };
        if (dones.length > 0 && doneOn) next.doneOn = doneOn;
        if (next.done !== keep.done || next.doneOn !== keep.doneOn) putSteps.set(keep.id, next);
        for (const s of g.slice(1)) trashSteps.add(s.id);
      }
      map.set(k, next);
    }
    byTactic.set(tacticId, map);
  }

  const mapOf = (tacticId: string): Map<string, Step> => {
    let m = byTactic.get(tacticId);
    if (!m) byTactic.set(tacticId, (m = new Map()));
    return m;
  };
  const clean = (tacticId: string, lines: readonly string[]): string[] => {
    const map = mapOf(tacticId);
    const out: string[] = [];
    const seen = new Set<string>();
    for (const line of lines) {
      const name = line.replace(PREFIX, '').trim();
      if (!name) continue;
      const k = stepKey(name);
      let s = map.get(k);
      if (!s) {
        const max = Math.max(0, ...[...map.values()].map((x) => x.order ?? 0));
        s = { id: newId('st'), tacticId, name, order: max + 1, done: false } as Step;
        map.set(k, s);
        putSteps.set(s.id, s);
      }
      if (/^\[[xX]\]/.test(line) && !s.done) {
        s = { ...s, done: true };
        map.set(k, s);
        putSteps.set(s.id, s);
      }
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(s.name);
    }
    return out;
  };

  // 2. Việc tuần (tuần tăng dần).
  const weeks = store
    .all<WeekTask>('weekTasks')
    .filter((w) => tactics.has(w.tacticId))
    .sort((a, b) => a.week - b.week || a.id.localeCompare(b.id));
  const weekById = new Map<string, WeekTask>();
  for (const w of weeks) {
    const names = clean(w.tacticId, w.steps ?? []);
    const next = same(w.steps, names) ? w : { ...w, steps: names };
    if (next !== w) putWeeks.set(w.id, next);
    weekById.set(w.id, next);
  }

  // 3. Việc ngày.
  const days = store
    .all<DayTask>('dayTasks')
    .filter((d) => d.steps && weekById.has(d.weekTaskId))
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) || a.start.localeCompare(b.start) || a.id.localeCompare(b.id),
    );
  for (const d of days) {
    const w = weekById.get(d.weekTaskId)!;
    const names = clean(w.tacticId, d.steps!);
    if (!same(d.steps, names)) putDays.set(d.id, { ...d, steps: names });
    const have = new Set(w.steps.map(stepKey));
    const add = names.filter((n) => !have.has(stepKey(n)));
    if (add.length > 0) {
      const next = { ...w, steps: [...w.steps, ...add] };
      weekById.set(w.id, next);
      putWeeks.set(w.id, next);
    }
  }

  const total = putSteps.size + trashSteps.size + putWeeks.size + putDays.size;
  if (total === 0) return 0;
  await store.batch((tx) => {
    for (const s of putSteps.values()) tx.put<Step>('steps', s);
    for (const id of trashSteps) tx.trash('steps', id);
    for (const w of putWeeks.values()) tx.put<WeekTask>('weekTasks', w);
    for (const d of putDays.values()) tx.put<DayTask>('dayTasks', d);
  });
  return total;
}
