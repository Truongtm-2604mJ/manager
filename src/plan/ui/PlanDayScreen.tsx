import { useRef, useState } from 'preact/hooks';
import { t } from '../../core/i18n/i18n';
import { navigate } from '../../core/ui/router';
import { addDays, type Ymd } from '../../core/util/date';
import type { WeekTask } from '../model/types';
import { settings } from '../service/context';
import { dayAgenda, deleteDayTask, overlaps, saveDayTasks, suggestDay } from '../service/day';
import { planIndex } from '../service/index';
import { AddText, IconButton } from './common';
import { errorText } from './errors';
import { usePlan } from './plan-context';
import { TaskForm } from './TaskForm';
import { dayTaskName } from './TaskSheet';
import { useToday } from './use-today';
import { BackBar } from './BackBar';

export function PlanDayScreen({ date }: { date: Ymd }) {
  const { ctx } = usePlan();
  const today = useToday(ctx.now);
  const tomorrow = addDays(today, 1);
  const names = settings(ctx).groupNames;
  const [off, setOff] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  const idx = planIndex(ctx.store);
  const suggestions = suggestDay(ctx, date);
  const checked = suggestions.filter((s) => !off.has(s.weekTaskId));
  const agenda = dayAgenda(ctx, date);
  const clash = new Set(overlaps(ctx, date).flat());
  const nameOf = (weekTaskId: string): string =>
    ctx.store.get<WeekTask>('weekTasks', weekTaskId)?.name ?? t('plan.today.untitled');

  const toggle = (id: string): void => {
    const next = new Set(off);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setOff(next);
  };

  const saveChecked = async (): Promise<void> => {
    if (busy.current || checked.length === 0) return;
    busy.current = true;
    setSaving(true);
    setError(null);
    try {
      const { tasks } = await saveDayTasks(
        ctx,
        checked.map((s) => ({
          weekTaskId: s.weekTaskId,
          date: s.date,
          start: s.start,
          end: s.end,
          name: s.name,
          priority: s.priority,
        })),
      );
      setDone(tasks.length);
    } catch (e) {
      setError(errorText(e));
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  const remove = async (id: string): Promise<void> => {
    try {
      await deleteDayTask(ctx, id);
      setDeleting(null);
    } catch (e) {
      setError(errorText(e));
    }
  };

  const go = (d: string): void => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(d)) navigate(`/plan/day/${d}/plan`);
  };

  return (
    <section class="plan-day">
      <BackBar title={t('plan.day.title')} parent="/plan/today" />
      <div class="day-switch" role="group" aria-label={t('plan.day.switch')}>
        <button type="button" aria-pressed={date === today} onClick={() => go(today)}>
          {t('plan.day.today')}
        </button>
        <button type="button" aria-pressed={date === tomorrow} onClick={() => go(tomorrow)}>
          {t('plan.day.tomorrow')}
        </button>
        <label class="field">
          {t('plan.day.date')}
          <input
            type="date"
            value={date}
            onChange={(e) => go((e.target as HTMLInputElement).value)}
          />
        </label>
      </div>
      {error ? (
        <p role="alert">
          {error.message}
          {error.code ? <small> ({error.code})</small> : null}
        </p>
      ) : null}
      <h2>{t('plan.day.suggestions')}</h2>
      {suggestions.length === 0 ? (
        <p>{t('plan.day.noSuggestions')}</p>
      ) : (
        <>
          <ul class="suggestions">
            {suggestions.map((s) => {
              const wt = ctx.store.get<WeekTask>('weekTasks', s.weekTaskId);
              const g = wt ? idx.groupOf('weekTasks', wt) : null;
              const label = `${s.start}–${s.end} ${nameOf(s.weekTaskId)}`;
              return (
                <li key={s.weekTaskId} class="task-row">
                  <label class="suggestion">
                    <input
                      type="checkbox"
                      checked={!off.has(s.weekTaskId)}
                      onChange={() => toggle(s.weekTaskId)}
                    />{' '}
                    <span class="task-time">
                      {s.start}–{s.end}
                    </span>{' '}
                    <span class="task-name" aria-label={label}>
                      {nameOf(s.weekTaskId)}
                    </span>
                  </label>
                  {g ? <span class="task-group">{names[g]}</span> : null}
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            disabled={saving || checked.length === 0}
            onClick={() => void saveChecked()}
          >
            {t('plan.task.save')}
          </button>
        </>
      )}
      {done != null ? <p role="status">{t('plan.day.savedCount', { count: done })}</p> : null}
      <h2>{t('plan.day.planned')}</h2>
      {agenda.length === 0 ? (
        <p>{t('plan.day.nonePlanned')}</p>
      ) : (
        <ul class="timeline" aria-label={t('plan.day.planned')}>
          {agenda.map(({ task }) => (
            <li key={task.id} class="task-row planned">
              {editing === task.id ? (
                <TaskForm date={date} task={task} onDone={() => setEditing(null)} />
              ) : (
                <>
                  <span class="task-time">
                    {task.start}–{task.end}
                  </span>
                  <span class="task-name">
                    {dayTaskName(task, ctx.store.get<WeekTask>('weekTasks', task.weekTaskId))}
                  </span>
                  {clash.has(task.id) ? (
                    <span role="img" aria-label={t('plan.today.overlap')}>
                      ⚠
                    </span>
                  ) : null}
                  <IconButton
                    icon="✏️"
                    label={t('plan.day.edit')}
                    onClick={() => setEditing(task.id)}
                  />
                  {deleting === task.id ? (
                    <>
                      <button type="button" class="danger" onClick={() => void remove(task.id)}>
                        {t('plan.task.confirmDelete')}
                      </button>
                      <button type="button" onClick={() => setDeleting(null)}>
                        {t('plan.task.cancel')}
                      </button>
                    </>
                  ) : (
                    <IconButton
                      icon="🗑"
                      tone="danger"
                      label={t('plan.task.delete')}
                      onClick={() => setDeleting(task.id)}
                    />
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <h2>{t('plan.day.addByHand')}</h2>
      {adding ? (
        <TaskForm date={date} onDone={() => setAdding(false)} />
      ) : (
        <button type="button" onClick={() => setAdding(true)}>
          <AddText>{t('plan.day.add')}</AddText>
        </button>
      )}
    </section>
  );
}
