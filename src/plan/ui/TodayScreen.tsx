import { useState } from 'preact/hooks';
import { t } from '../../core/i18n/i18n';
import { navigate } from '../../core/ui/router';
import { addDays } from '../../core/util/date';
import type { Percent, WeekTask } from '../model/types';
import { REVIEW_WEEK, runningCycles, weekOf } from '../service/cycle';
import { dayAgenda, overlaps, rateDayTask } from '../service/day';
import { dayReviewView } from '../service/review';
import { settings } from '../service/context';
import { errorText } from './errors';
import { usePlan } from './plan-context';
import { RatingControl } from './RatingControl';
import { ScoreBar } from './ScoreBar';
import { dayTaskName, TaskSheet } from './TaskSheet';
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
  const [open, setOpen] = useState<string | null>(null);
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
  const cycles = runningCycles(ctx, today);
  const agenda = dayAgenda(ctx, today);
  const { score, review } = dayReviewView(ctx, today);
  const clash = new Set(overlaps(ctx, today).flat());
  const nowDate = ctx.now();
  const nowMin = nowDate.getHours() * 60 + nowDate.getMinutes();
  const date = new Date(today + 'T12:00:00').toLocaleDateString(document.documentElement.lang, {
    weekday: 'long',
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
  });

  return (
    <section class="today">
      <h1>{t('plan.nav.today')}</h1>
      <p class="today-date">{date}</p>
      {cycles.length === 0 ? (
        <p>{t('plan.today.noCycle')}</p>
      ) : (
        <ul class="cycles">
          {cycles.map((c) => (
            <li key={c.id}>
              {weekOf(c, today) === REVIEW_WEEK
                ? `${c.name} · ${t('plan.week.reviewWeek')}`
                : t('plan.today.cycleWeek', { name: c.name, week: weekOf(c, today) ?? 0 })}
            </li>
          ))}
        </ul>
      )}
      {error ? (
        <p role="alert">
          {error.message}
          {error.code ? <small> ({error.code})</small> : null}
        </p>
      ) : null}
      <ScoreBar score={score} names={names} />
      {agenda.length === 0 ? (
        <p>
          {t('plan.today.noTasks')}{' '}
          <Link to={`/plan/day/${today}/plan`}>{t('plan.today.planToday')}</Link>
        </p>
      ) : (
        <ul class="timeline" aria-label={t('plan.today.timeline')}>
          {agenda.map(({ task, group, now }) => {
            const wt = ctx.store.get<WeekTask>('weekTasks', task.weekTaskId);
            const name = dayTaskName(task, wt);
            const late = !now && task.percent == null && hm(task.end) <= nowMin;
            return (
              <li
                key={task.id}
                class={`task-row${group ? ` g-${group}` : ''}${now ? ' is-now' : ''}${late ? ' is-late' : ''}`}
              >
                <span class="task-time">
                  {task.start}–{task.end}
                </span>
                <button type="button" class="task-name" onClick={() => setOpen(task.id)}>
                  {name}
                </button>
                {group ? <span class="task-group group-name">{names[group]}</span> : null}
                {now ? <span class="badge">{t('plan.today.now')}</span> : null}
                {late ? <span class="badge">{t('plan.today.late')}</span> : null}
                {clash.has(task.id) ? (
                  <span role="img" aria-label={t('plan.today.overlap')}>
                    ⚠
                  </span>
                ) : null}
                <RatingControl
                  value={task.percent ?? null}
                  label={name}
                  onRate={(p) => void rate(task.id, p)}
                />
              </li>
            );
          })}
        </ul>
      )}
      <nav class="quick-links">
        <Link to={`/plan/day/${addDays(today, 1)}/plan`}>{t('plan.today.planTomorrow')}</Link>
        {review?.doneAt ? (
          <Link to={`/plan/day/${today}/review`}>{t('plan.today.reviewed')}</Link>
        ) : (
          <Link to={`/plan/day/${today}/review`}>{t('plan.today.reviewDay')}</Link>
        )}
      </nav>
      {open ? <TaskSheet id={open} onClose={() => setOpen(null)} /> : null}
    </section>
  );
}
