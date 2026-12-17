import { useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import { navigate, route } from '../../../core/ui/router';
import { addDays, type Ymd } from '../../../core/util/date';
import type { Cycle, Group, WeekTask } from '../../model/types';
import { settings } from '../../service/context';
import { weekOf } from '../../service/cycle';
import { dayAgenda } from '../../service/day';
import { restoreCascade } from '../../service/cascade';
import { planIndex } from '../../service/index';
import { weekScore } from '../../service/score';
import { NoticeView, useRun } from '../common';
import { usePlan } from '../plan-context';
import { dayTaskName, TaskSheet } from '../TaskSheet';
import { useWeekRef, type WeekRef } from './use-week';
import { WeekTaskItem } from './WeekTaskItem';

const GROUPS: Group[] = ['work', 'self'];

function Link({ to, children }: { to: string; children: string }) {
  return (
    <a
      href={`#${to}`}
      class="quick-link"
      onClick={(e) => {
        e.preventDefault();
        navigate(to);
      }}
    >
      {children}
    </a>
  );
}

const fmt = (d: Ymd, opts: Intl.DateTimeFormatOptions): string =>
  new Date(d + 'T12:00:00').toLocaleDateString(document.documentElement.lang, opts);

/** Đầu màn: chọn chu kỳ, đi tuần trước / sau, điểm tuần của chu kỳ chọn. */
function WeekHeader({ ref_ }: { ref_: WeekRef }) {
  const { ctx } = usePlan();
  const names = settings(ctx).groupNames;
  const { cycles, cycleId, week, start } = ref_;
  const cycle = cycles[0] as Cycle;
  const from = start as Ymd;
  const score = weekScore(ctx, cycleId, week);
  const go = (w: number): void => navigate(`/plan/week/${cycleId}/${w}`);
  const pick = (id: string): void => {
    const c = cycles.find((x) => x.id === id);
    if (c) navigate(`/plan/week/${id}/${weekOf(c, from) ?? 1}`);
  };
  return (
    <header class="week-header">
      <h1>{t('plan.week.title')}</h1>
      {cycles.length > 1 ? (
        <label class="field">
          {t('plan.week.cycle')}
          <select value={cycleId} onChange={(e) => pick(e.currentTarget.value)}>
            {cycles.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <div class="field-row week-picker">
        <button type="button" disabled={week <= 1} onClick={() => go(week - 1)}>
          {t('plan.week.prev')}
        </button>
        <p class="week-title">
          <strong>{t('plan.week.weekOf', { week })}</strong> · {cycle.name}
          <br />
          <span class="task-time">
            {t('plan.week.range', {
              from: fmt(from, { day: 'numeric', month: 'numeric' }),
              to: fmt(addDays(from, 6), { day: 'numeric', month: 'numeric' }),
            })}
          </span>
        </p>
        <button type="button" disabled={week >= 12} onClick={() => go(week + 1)}>
          {t('plan.week.next')}
        </button>
      </div>
      <div class="score-bar" role="group" aria-label={t('plan.week.scoreLabel')}>
        {GROUPS.map((g) => {
          const s = score[g];
          return (
            <span key={g} class={`score score-${g}`}>
              {s.value === null
                ? t('plan.week.scoreNone', { name: names[g] })
                : t('plan.week.score', {
                    name: names[g],
                    done: s.done,
                    planned: s.planned,
                    percent: Math.round(s.value),
                    threshold: Math.round(s.threshold),
                    status: s.passed ? t('plan.week.passed') : t('plan.week.notYet'),
                  })}
            </span>
          );
        })}
      </div>
    </header>
  );
}

/** Danh sách theo ngày (việc ngày) rồi việc tuần kèm các bước (FR-WEEK-05, FR-WEEK-03). */
function ListView({
  ref_,
  onDeleted,
}: {
  ref_: WeekRef;
  onDeleted(wt: WeekTask, counts: Record<string, number>): void;
}) {
  const { ctx } = usePlan();
  const [open, setOpen] = useState<string | null>(null);
  const { cycles, start } = ref_;
  const from = start as Ymd;
  const several = cycles.length > 1;
  const shown = new Set(cycles.map((c) => c.id));
  const idx = planIndex(ctx.store);
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));

  const weekTasks = ctx.store
    .all<WeekTask>('weekTasks')
    .map((wt) => ({ wt, cycle: cycles.find((c) => c.id === idx.cycleIdOf('weekTasks', wt)) }))
    .filter(({ wt, cycle }) => cycle && weekOf(cycle, from) === wt.week)
    .sort(
      (a, b) =>
        cycles.indexOf(a.cycle as Cycle) - cycles.indexOf(b.cycle as Cycle) ||
        a.wt.name.localeCompare(b.wt.name),
    );

  return (
    <div class="week-view">
      <h2>{t('plan.week.byDay')}</h2>
      <ul class="week-days">
        {days.map((d) => {
          const items = dayAgenda(ctx, d).filter((a) => !a.cycle || shown.has(a.cycle.id));
          return (
            <li key={d} class="week-day">
              <h3>{fmt(d, { weekday: 'long', day: 'numeric', month: 'numeric' })}</h3>
              {items.length === 0 ? (
                <p class="task-time">{t('plan.week.noDayTasks')}</p>
              ) : (
                <ul class="timeline">
                  {items.map(({ task, cycle }) => {
                    const wt = ctx.store.get<WeekTask>('weekTasks', task.weekTaskId);
                    return (
                      <li key={task.id} class="task-row">
                        <span class="task-time">
                          {task.start}–{task.end}
                        </span>
                        <button type="button" class="task-name" onClick={() => setOpen(task.id)}>
                          {dayTaskName(task, wt)}
                        </button>
                        {several && cycle ? <span class="task-group">{cycle.name}</span> : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      <h2>{t('plan.week.weekTasks')}</h2>
      {weekTasks.length === 0 ? (
        <p>{t('plan.week.noWeekTasks')}</p>
      ) : (
        <ul class="week-tasks">
          {weekTasks.map(({ wt, cycle }) => (
            <WeekTaskItem
              key={wt.id}
              wt={wt}
              cycleName={several ? cycle?.name : undefined}
              onDeleted={onDeleted}
            />
          ))}
        </ul>
      )}
      {open ? <TaskSheet id={open} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

/** Màn Tuần: đầu màn, vùng xem (danh sách; lịch ở tác vụ sau) và chỗ cho các bảng thêm (lên kế hoạch, khối giờ, tổng kết). */
export function WeekScreen() {
  const ref_ = useWeekRef(route.value);
  const { ctx } = usePlan();
  const { notice, run, setNotice } = useRun();
  const [undo, setUndo] = useState<{ id: string; name: string; count: number } | null>(null);

  if (ref_.missing) {
    return (
      <section class="week">
        <h1>{t('plan.week.title')}</h1>
        <p role="alert">{t('plan.week.unknownCycle')}</p>
        <Link to="/plan/cycles">{t('plan.week.goCycles')}</Link>
      </section>
    );
  }
  if (ref_.cycles.length === 0 || !ref_.cycleId) {
    return (
      <section class="week">
        <h1>{t('plan.week.title')}</h1>
        <p>{t('plan.week.noCycle')}</p>
        <Link to="/plan/cycles">{t('plan.week.goCycles')}</Link>
      </section>
    );
  }
  const onDeleted = (wt: WeekTask, counts: Record<string, number>): void => {
    setNotice(null);
    setUndo({ id: wt.id, name: wt.name, count: counts.dayTasks ?? 0 });
  };
  return (
    <section class="week">
      <WeekHeader ref_={ref_} />
      {undo ? (
        <div class="field-row" role="status">
          <span>{t('plan.week.deleted', { name: undo.name, count: undo.count })}</span>
          <button
            type="button"
            onClick={() =>
              void run(async () => {
                await restoreCascade(ctx, 'weekTasks', undo.id);
                setUndo(null);
                return t('plan.week.restored');
              })
            }
          >
            {t('plan.week.undo')}
          </button>
        </div>
      ) : null}
      <NoticeView notice={notice} />
      <ListView ref_={ref_} onDeleted={onDeleted} />
      {/* Chỗ cho bảng lên kế hoạch tuần, khối giờ, lịch và tổng kết (tác vụ 4–6). */}
    </section>
  );
}
