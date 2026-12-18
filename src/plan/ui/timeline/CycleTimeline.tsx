import { t } from '../../../core/i18n/i18n';
import { navigate } from '../../../core/ui/router';
import type { Cycle, DayTask, Goal, Tactic, WeekTask } from '../../model/types';
import { PLAN_WEEKS, cycleStatus, weekOf } from '../../service/cycle';
import { planIndex } from '../../service/index';
import { usePlan } from '../plan-context';
import { useToday } from '../use-today';

/** Độ đậm ô: tuần chưa có việc ngày rất nhạt; càng nhiều việc xong càng đậm. Chỉ áp cho nền màu, không cho chữ. */
export function cellOpacity(total: number, done: number): number {
  return total === 0 ? 0.18 : 0.35 + (0.65 * done) / total;
}

const WEEKS = Array.from({ length: PLAN_WEEKS }, (_, i) => i + 1);
const clamp = (n: number): number => Math.min(PLAN_WEEKS, Math.max(1, n));

/** Sơ đồ 12 tuần: mỗi chiến thuật đang chạy một hàng, mỗi tuần một ô. Chỉ để xem; chạm ô mở tuần đó. Cột 13 (tổng kết) không bao giờ tô màu. */
export function CycleTimeline({ cycle }: { cycle: Cycle }) {
  // `version` đổi sau mỗi lần ghi (PlanApp), nên đọc nó để vẽ lại.
  const { ctx } = usePlan();
  const today = useToday(ctx.now);
  const current = weekOf(cycle, today);
  const closed = cycleStatus(cycle, today, false) === 'closed';
  const idx = planIndex(ctx.store);
  const review = t('plan.cycle.gridReview');

  const weekTasks = new Map(ctx.store.all<WeekTask>('weekTasks').map((w) => [w.id, w]));
  // tactic id -> tuần -> {total, done}
  const counts = new Map<string, Map<number, { total: number; done: number }>>();
  for (const d of ctx.store.all<DayTask>('dayTasks')) {
    const wt = weekTasks.get(d.weekTaskId);
    if (!wt) continue;
    const byWeek = counts.get(wt.tacticId) ?? new Map();
    const c = byWeek.get(wt.week) ?? { total: 0, done: 0 };
    c.total += 1;
    if (d.percent === 100) c.done += 1;
    byWeek.set(wt.week, c);
    counts.set(wt.tacticId, byWeek);
  }

  const rows = ctx.store
    .all<Tactic>('tactics')
    .filter((x) => x.active && idx.cycleIdOf('tactics', x) === cycle.id)
    .map((x) => ({ tactic: x, group: idx.groupOf('tactics', x) === 'self' ? 'self' : 'work' }))
    .sort(
      (a, b) =>
        Number(a.group === 'self') - Number(b.group === 'self') ||
        a.tactic.fromWeek - b.tactic.fromWeek ||
        a.tactic.name.localeCompare(b.tactic.name),
    );

  return (
    <section class="paper timeline-card">
      <h2>{t('plan.cycle.timeline')}</h2>
      {rows.length === 0 ? (
        <p>{t('plan.cycle.timelineEmpty')}</p>
      ) : (
        <>
          <div class="tl">
            <div class="tl-axis">
              <span class="tl-lab" />
              <div class="tl-12 tl-12-head">
                {WEEKS.map((n) => (
                  <span key={n} class={!closed && current === n ? 'tl-today' : ''}>
                    {n}
                  </span>
                ))}
                <span class="review" title={review} aria-label={review}>
                  {PLAN_WEEKS + 1}
                </span>
              </div>
            </div>
            {rows.map(({ tactic: x, group }) => {
              const goal = ctx.store.get<Goal>('goals', x.goalId);
              const from = clamp(x.fromWeek);
              const to = clamp(x.toWeek);
              return (
                <div class="tl-row tl-12-row" key={x.id}>
                  <span class="tl-lab" title={x.name}>
                    {x.name}
                    {goal ? <small>{goal.name}</small> : null}
                  </span>
                  <div class="tl-12">
                    {WEEKS.map((n) => {
                      if (n < from || n > to) return <span key={n} class="tl-12-gap" />;
                      const c = counts.get(x.id)?.get(n) ?? { total: 0, done: 0 };
                      return (
                        <a
                          key={n}
                          class={`tl-12-cell ${group}${!closed && current === n ? ' tl-today' : ''}`}
                          href={`#/plan/week/${cycle.id}/${n}`}
                          aria-label={t('plan.cycle.timelineCell', {
                            week: n,
                            done: c.done,
                            total: c.total,
                          })}
                          onClick={(e) => {
                            e.preventDefault();
                            navigate(`/plan/week/${cycle.id}/${n}`);
                          }}
                        >
                          <span class="tl-c" style={{ opacity: cellOpacity(c.total, c.done) }} />
                        </a>
                      );
                    })}
                    <span class="tl-12-wk13" aria-hidden="true" />
                  </div>
                </div>
              );
            })}
          </div>
          <p class="tl-legend">{t('plan.cycle.timelineTip')}</p>
        </>
      )}
    </section>
  );
}
