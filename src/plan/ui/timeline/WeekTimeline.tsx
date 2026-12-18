import { useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import type { Ymd } from '../../../core/util/date';
import type { Block, Cycle, DayTask, Weekday, WeekTask } from '../../model/types';
import { settings } from '../../service/context';
import { dateOfWeek } from '../../service/cycle';
import { planIndex } from '../../service/index';
import { usePlan } from '../plan-context';
import { dayTaskName, TaskSheet } from '../TaskSheet';
import { useToday } from '../use-today';

const WEEKDAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 7];
const dm = (d: Ymd): string => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;

/** Sơ đồ tuần: cột là bảy ngày; mỗi nhiệm vụ tuần và mỗi khối một hàng. Chỉ để xem; chạm thanh việc mở chi tiết. */
export function WeekTimeline({ cycleId, week }: { cycleId: string; week: number }) {
  // `version` đổi sau mỗi lần ghi (PlanApp), nên đọc nó để vẽ lại.
  const { ctx } = usePlan();
  const today = useToday(ctx.now);
  const [open, setOpen] = useState<string | null>(null);
  const names = settings(ctx).groupNames;
  const cycle = ctx.store.get<Cycle>('cycles', cycleId);
  if (!cycle) return null;
  const idx = planIndex(ctx.store);
  const dates = WEEKDAYS.map((wd) => dateOfWeek(cycle, week, wd));
  const weekTasks = ctx.store
    .all<WeekTask>('weekTasks')
    .filter((wt) => wt.week === week && idx.cycleIdOf('weekTasks', wt) === cycleId)
    .sort((a, b) => a.name.localeCompare(b.name));
  const dayTasks = ctx.store.all<DayTask>('dayTasks').filter((d) => dates.includes(d.date));
  const blocks = ctx.store
    .all<Block>('blocks')
    .filter((b) => b.cycleId === cycleId && b.week === week);

  return (
    <section class="paper timeline-card">
      <h2>{t('plan.timeline.week')}</h2>
      {weekTasks.length === 0 && blocks.length === 0 ? (
        <p>{t('plan.timeline.emptyWeek')}</p>
      ) : (
        <>
          <div class="tl">
            <div class="tl-axis">
              <span class="tl-lab" />
              <div class="tl-track tl-wk">
                {dates.map((d, i) => (
                  <span key={d} class={d === today ? 'tl-today' : ''}>
                    {t(`plan.timeline.wd${i + 1}` as 'plan.timeline.wd1')}
                    <small title={dm(d)}>{Number(d.slice(8))}</small>
                  </span>
                ))}
              </div>
            </div>
            {weekTasks.map((wt) => {
              const group = idx.groupOf('weekTasks', wt);
              const mine = dayTasks.filter((d) => d.weekTaskId === wt.id);
              return (
                <div class="tl-row" key={wt.id}>
                  <span class="tl-lab" title={wt.name}>
                    {wt.name}
                    {wt.start && wt.end ? (
                      <small>
                        {wt.start}–{wt.end}
                      </small>
                    ) : null}
                  </span>
                  <div class="tl-track tl-wk">
                    {dates.map((d) => {
                      const x = mine.find((m) => m.date === d);
                      return (
                        <span key={d} class="tl-cell">
                          {x ? (
                            <button
                              type="button"
                              class={`tl-bar ${group === 'self' ? 'self' : 'work'}${x.percent === 100 ? ' done' : ''}`}
                              aria-label={`${dayTaskName(x, wt)}, ${x.start}–${x.end}`}
                              onClick={() => setOpen(x.id)}
                            >
                              <span class="tl-fill" aria-hidden="true">
                                {x.percent === 100 ? '✓' : null}
                              </span>
                            </button>
                          ) : null}
                        </span>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            {blocks.map((b) => (
              <div class="tl-row" key={b.id}>
                <span class="tl-lab" title={b.name}>
                  {b.name}
                  <small>
                    {b.start}–{b.end}
                  </small>
                </span>
                <div class="tl-track tl-wk">
                  {dates.map((d, i) => (
                    <span key={d} class="tl-cell">
                      {b.days.includes(WEEKDAYS[i]) ? (
                        <div class={`tl-bar block block-${b.color}`} />
                      ) : null}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div class="tl-legend">
            <span>
              <i class="work" />
              {names.work}
            </span>
            <span>
              <i class="self" />
              {names.self}
            </span>
            {blocks.length > 0 ? (
              <span>
                <i class="block-gray" />
                {t('plan.timeline.blocks')}
              </span>
            ) : null}
          </div>
        </>
      )}
      {open ? <TaskSheet id={open} onClose={() => setOpen(null)} /> : null}
    </section>
  );
}
