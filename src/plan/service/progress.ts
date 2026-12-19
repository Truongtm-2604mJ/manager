// Tiến độ cộng dồn: việc ngày → việc tuần → nhiệm vụ → mục tiêu → mục tiêu dài hạn.
// Tính lúc hiển thị, không lưu vào bản ghi. Điểm (score.ts) là chuyện riêng.
import type { DayTask, Goal, LongGoal, Tactic, WeekTask } from '../model/types';
import type { PlanCtx } from './context';
import { parseSteps } from './steps';

export type ProgressTable = 'dayTasks' | 'weekTasks' | 'tactics' | 'goals' | 'longGoals';
export interface Progress {
  /** 0–100, số thực. */
  value: number;
  done: boolean;
}
export interface ProgressIndex {
  of(table: ProgressTable, id: string): Progress;
}

const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const make = (value: number, done = value >= 100): Progress =>
  done ? { value: 100, done: true } : { value, done: false };

function group<T>(items: T[], key: (t: T) => string | undefined): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const it of items) {
    const k = key(it);
    if (k === undefined) continue;
    const list = m.get(k);
    if (list) list.push(it);
    else m.set(k, [it]);
  }
  return m;
}

export function progressIndex(ctx: PlanCtx): ProgressIndex {
  const s = ctx.store;
  const days = group(s.all<DayTask>('dayTasks'), (d) => d.weekTaskId);
  const weeks = group(s.all<WeekTask>('weekTasks'), (w) => w.tacticId);
  const tactics = group(s.all<Tactic>('tactics'), (t) => t.goalId);
  const goalsByLong = group(s.all<Goal>('goals'), (g) => g.longGoalId);
  const longByParent = group(s.all<LongGoal>('longGoals'), (l) => l.parentId);
  const memo = new Map<string, Progress>();
  const visiting = new Set<string>();

  const cached = (key: string, calc: () => Progress): Progress => {
    const hit = memo.get(key);
    if (hit) return hit;
    const r = calc();
    memo.set(key, r);
    return r;
  };

  const dayValue = (d: DayTask): number => d.percent ?? 0;

  const weekP = (id: string): Progress =>
    cached(`w:${id}`, () => {
      const w = s.get<WeekTask>('weekTasks', id);
      if (!w) return make(0);
      const parts: number[] = [];
      const steps = parseSteps(w.steps ?? []);
      if (steps.length) parts.push((steps.filter((x) => x.done).length / steps.length) * 100);
      const ds = days.get(id) ?? [];
      if (ds.length) parts.push(mean(ds.map(dayValue)));
      return make(mean(parts));
    });

  const tacticP = (id: string): Progress =>
    cached(`t:${id}`, () =>
      s.get<Tactic>('tactics', id)
        ? make(mean((weeks.get(id) ?? []).map((w) => weekP(w.id).value)))
        : make(0),
    );

  const goalP = (id: string): Progress =>
    cached(`g:${id}`, () => {
      const g = s.get<Goal>('goals', id);
      if (!g) return make(0);
      const v = mean((tactics.get(id) ?? []).map((t) => tacticP(t.id).value));
      const reached = g.target != null && g.current != null && g.current >= g.target;
      return make(v, v >= 100 || reached || g.achieved);
    });

  const longP = (id: string): Progress => {
    const hit = memo.get(`l:${id}`);
    if (hit) return hit;
    if (visiting.has(id)) return make(0);
    const l = s.get<LongGoal>('longGoals', id);
    if (!l) return make(0);
    if (l.status === 'achieved') {
      const r = make(100);
      memo.set(`l:${id}`, r);
      return r;
    }
    visiting.add(id);
    const vals = [
      ...(goalsByLong.get(id) ?? []).map((g) => goalP(g.id).value),
      ...(longByParent.get(id) ?? [])
        .filter((c) => c.status !== 'dropped')
        .map((c) => longP(c.id).value),
    ];
    visiting.delete(id);
    const r = make(mean(vals));
    memo.set(`l:${id}`, r);
    return r;
  };

  return {
    of(table, id) {
      switch (table) {
        case 'dayTasks': {
          const d = s.get<DayTask>('dayTasks', id);
          return d ? make(dayValue(d)) : make(0);
        }
        case 'weekTasks':
          return weekP(id);
        case 'tactics':
          return tacticP(id);
        case 'goals':
          return goalP(id);
        case 'longGoals':
          return longP(id);
      }
    },
  };
}

export function formatProgress(p: Progress): string {
  return p.done ? '✓ 100%' : `${Math.round(p.value)}%`;
}
