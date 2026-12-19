import { GroupFrames } from './GroupFrames';
import { useState } from 'preact/hooks';
import { t } from '../../core/i18n/i18n';
import { navigate, route } from '../../core/ui/router';
import { addDays, isYmd } from '../../core/util/date';
import type { Percent, WeekTask } from '../model/types';
import { REVIEW_WEEK, runningCycles, weekOf } from '../service/cycle';
import { dayAgenda, overlaps, rateDayTask } from '../service/day';
import { dayReviewView } from '../service/review';
import { settings } from '../service/context';
import { canAddDayTask } from './add-rules';
import { IconButton } from './common';
import { DateHeader, dateLabel } from './DateHeader';
import { errorText } from './errors';
import { usePlan } from './plan-context';
import { RatingControl } from './RatingControl';
import { StepChecklist } from './steps/StepChecklist';
import { ScoreBar } from './ScoreBar';
import { TaskForm } from './TaskForm';
import { dayTaskName, TaskSheet } from './TaskSheet';
import { DayTimeline } from './timeline/DayTimeline';
import { useToday } from './use-today';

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

const hm = (s: string): number => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));

export function TodayScreen() {
  const { ctx } = usePlan();
  const today = useToday(ctx.now);
  const routed = /^\/plan\/today\/([^/]+)$/.exec(route.value)?.[1];
  const date = routed && isYmd(routed) ? routed : today;
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const rate = async (id: string, p: Percent): Promise<void> => {
    try {
      await rateDayTask(ctx, id, p);
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
  };

  const names = settings(ctx).groupNames;
  const cycles = runningCycles(ctx, date);
  const agenda = dayAgenda(ctx, date);
  const { score, review } = dayReviewView(ctx, date);
  const clash = new Set(overlaps(ctx, date).flat());
  const nowDate = ctx.now();
  const nowMin = nowDate.getHours() * 60 + nowDate.getMinutes();
  const weekLabelOf = (c: (typeof cycles)[number]): string =>
    weekOf(c, date) === REVIEW_WEEK
      ? t('plan.week.reviewWeek')
      : t('plan.week.weekOf', { week: weekOf(c, date) ?? 0 });
  const weekText =
    cycles.length === 0
      ? t('plan.today.outOfCycle')
      : cycles.length === 1
        ? weekLabelOf(cycles[0])
        : cycles
            .map((c) => t('plan.today.cycleWeek', { name: c.name, week: weekLabelOf(c) }))
            .join(' · ');
  const move = (n: number): void => navigate(`/plan/today/${addDays(date, n)}`, { replace: true });

  return (
    <section class="today">
      <section class="card">
        <DateHeader
          title={dateLabel(date, document.documentElement.lang)}
          sub={
            <>
              {date === today ? (
                t('plan.nav.today')
              ) : (
                <button
                  type="button"
                  class="link"
                  onClick={() => navigate('/plan/today', { replace: true })}
                >
                  {t('plan.today.backToToday')}
                </button>
              )}
              {' · '}
              {weekText}
            </>
          }
          prevLabel={t('plan.today.prevDay')}
          nextLabel={t('plan.today.nextDay')}
          onPrev={() => move(-1)}
          onNext={() => move(1)}
        />
        {cycles.length === 0 ? <p>{t('plan.today.noCycle')}</p> : null}
        {error ? (
          <p role="alert">
            {error.message}
            {error.code ? <small> ({error.code})</small> : null}
          </p>
        ) : null}
        <ScoreBar score={score} names={names} />
      </section>
      {cycles.length > 0 ? (
        <DayTimeline date={date} nowMin={date === today ? nowMin : null} />
      ) : null}
      <section class="card">
        {canAddDayTask(ctx, date) ? (
          <div class="heading-row">
            <h2>{t('plan.today.dayTasks')}</h2>
            {adding ? null : (
              <IconButton
                icon="＋"
                tone="add"
                label={t('plan.day.addDayTask')}
                onClick={() => setAdding(true)}
              />
            )}
          </div>
        ) : null}
        {adding && canAddDayTask(ctx, date) ? (
          <TaskForm key={date} date={date} onDone={() => setAdding(false)} />
        ) : null}
        {agenda.length === 0 ? (
          <p>
            {t('plan.today.noTasks')}{' '}
            <Link to={`/plan/day/${date}/plan`}>{t('plan.today.planToday')}</Link>
          </p>
        ) : (
          <GroupFrames
            items={agenda}
            names={names}
            label={t('plan.today.timeline')}
            render={({ task, now }) => {
              const wt = ctx.store.get<WeekTask>('weekTasks', task.weekTaskId);
              const name = dayTaskName(task, wt);
              const late = !now && task.percent == null && hm(task.end) <= nowMin;
              return (
                <li
                  key={task.id}
                  class={`task-row${now ? ' is-now' : ''}${late ? ' is-late' : ''}`}
                >
                  <div class="task-meta">
                    <span class="task-time time-range">
                      {task.start}–{task.end}
                    </span>
                    {now ? <span class="badge">{t('plan.today.now')}</span> : null}
                    {clash.has(task.id) ? (
                      <span role="img" aria-label={t('plan.today.overlap')}>
                        ⚠
                      </span>
                    ) : null}
                  </div>
                  <div class="task-main">
                    <button type="button" class="task-name" onClick={() => setOpen(task.id)}>
                      {name}
                    </button>
                    <RatingControl
                      value={task.percent ?? null}
                      label={name}
                      onRate={(p) => void rate(task.id, p)}
                    />
                  </div>
                  <StepChecklist
                    tacticId={wt?.tacticId ?? ''}
                    names={task.steps ?? []}
                    label={t('plan.week.stepsLabel', { name })}
                  />
                </li>
              );
            }}
          />
        )}
      </section>
      <section class="card">
        <nav class="quick-links">
          <Link to={`/plan/day/${addDays(date, 1)}/plan`}>{t('plan.today.planTomorrow')}</Link>
          {review?.doneAt ? (
            <Link to={`/plan/day/${date}/review`}>{t('plan.today.reviewed')}</Link>
          ) : (
            <Link to={`/plan/day/${date}/review`}>{t('plan.today.reviewDay')}</Link>
          )}
        </nav>
      </section>
      {open ? <TaskSheet id={open} onClose={() => setOpen(null)} /> : null}
    </section>
  );
}
