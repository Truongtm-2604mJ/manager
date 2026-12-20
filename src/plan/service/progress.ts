// Tiến độ cộng dồn: việc ngày → việc tuần → nhiệm vụ → mục tiêu → mục tiêu dài hạn.
// Tính lúc hiển thị, không lưu vào bản ghi. Điểm (score.ts) là chuyện riêng.
import type { DayTask, Goal, LongGoal, Step, Tactic, WeekTask } from '../model/types';
import type { PlanCtx } from './context';
import { goalProgress } from './goal';
import { stepKey } from './step';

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
  // tacticId → (stepKey → bước sống); dựng một lần.
  const stepMap = new Map<string, Map<string, Step>>();
  for (const st of s.all<Step>('steps')) {
    let m = stepMap.get(st.tacticId);
    if (!m) stepMap.set(st.tacticId, (m = new Map()));
    const k = stepKey(st.name);
    if (!m.has(k)) m.set(k, st);
  }
  /** Phần trăm bước xong trong các tên trỏ tới bước sống; null nếu không có tên nào. */
  const namesPercent = (tacticId: string, names: string[] | undefined): number | null => {
    const m = stepMap.get(tacticId);
    if (!m || !names) return null;
    const hits = names.map((n) => m.get(stepKey(n))).filter((x): x is Step => !!x);
    return hits.length ? (hits.filter((x) => x.done).length / hits.length) * 100 : null;
  };
  const weekTactic = new Map(s.all<WeekTask>('weekTasks').map((w) => [w.id, w.tacticId]));
  const memo = new Map<string, Progress>();
  const visiting = new Set<string>();

  const cached = (key: string, calc: () => Progress): Progress => {
    const hit = memo.get(key);
    if (hit) return hit;
    const r = calc();
    memo.set(key, r);
    return r;
  };

  const dayValue = (d: DayTask): number => {
    const tid = weekTactic.get(d.weekTaskId);
    const byStep = tid === undefined ? null : namesPercent(tid, d.steps);
    return byStep ?? d.percent ?? 0;
  };

  const weekP = (id: string): Progress =>
    cached(`w:${id}`, () => {
      const w = s.get<WeekTask>('weekTasks', id);
      if (!w) return make(0);
      const byStep = namesPercent(w.tacticId, w.steps);
      if (byStep !== null) return make(byStep);
      return make(mean((days.get(id) ?? []).map(dayValue)));
    });

  const tacticP = (id: string): Progress =>
    cached(`t:${id}`, () => {
      if (!s.get<Tactic>('tactics', id)) return make(0);
      const live = [...(stepMap.get(id)?.values() ?? [])];
      if (live.length) return make((live.filter((x) => x.done).length / live.length) * 100);
      return make(mean((weeks.get(id) ?? []).map((w) => weekP(w.id).value)));
    });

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
    // Có đủ chỉ số thì theo chỉ số; không thì trung bình các mục tiêu con và mục tiêu 12 tuần.
    const byMetric = goalProgress({
      start: l.metricFrom ?? null,
      current: l.metricNow ?? null,
      target: l.metricTo ?? null,
    });
    if (byMetric !== null) {
      const r = make(byMetric * 100);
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
