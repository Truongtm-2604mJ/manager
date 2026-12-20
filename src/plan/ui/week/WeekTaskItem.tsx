import { useRef, useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import type { Ymd } from '../../../core/util/date';
import { REVIEW_WEEK } from '../../service/cycle';
import { canAddDayTask } from '../add-rules';
import { TaskForm } from '../TaskForm';
import { countDescendants } from '../../service/cascade';
import type { Priority, Weekday, WeekTask } from '../../model/types';
import { deleteWeekTask, saveWeekTasks } from '../../service/week';
import { findStep } from '../../service/step';
import { ConfirmButton, NoticeView, useRun } from '../common';
import type { Progress } from '../../service/progress';
import { ExpandRow } from '../ExpandRow';
import { ProgressTag } from '../ProgressTag';
import { TaskRationale } from '../Rationale';
import { StepChecklist } from '../steps/StepChecklist';
import { WeekStepPicker } from '../steps/StepPicker';
import { usePlan } from '../plan-context';

export const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export const WEEKDAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 7];
export const PRIORITIES: {
  value: Priority;
  key: 'priorityHigh' | 'priorityMedium' | 'priorityLow';
}[] = [
  { value: 'high', key: 'priorityHigh' },
  { value: 'medium', key: 'priorityMedium' },
  { value: 'low', key: 'priorityLow' },
];

function EditForm({
  wt,
  onDone,
  onDelete,
  dayCount,
}: {
  wt: WeekTask;
  onDone(): void;
  /** Xóa việc tuần (kèm việc ngày); nút nằm trong form sửa, có hỏi xác nhận. */
  onDelete(): void;
  dayCount: number;
}) {
  const { ctx } = usePlan();
  const { notice, busy, run } = useRun();
  const [name, setName] = useState(wt.name);
  const [priority, setPriority] = useState<Priority>(wt.priority);
  const [days, setDays] = useState<Weekday[]>(wt.days);
  const [start, setStart] = useState<string>(wt.start ?? '');
  const [end, setEnd] = useState<string>(wt.end ?? '');
  const [steps, setSteps] = useState<string[]>(wt.steps);
  const submit = (e: Event): void => {
    e.preventDefault();
    void run(async () => {
      await saveWeekTasks(ctx, [
        {
          id: wt.id,
          tacticId: wt.tacticId,
          week: wt.week,
          steps,
          name,
          priority,
          days,
          start: start || null,
          end: end || null,
        },
      ]);
      onDone();
    });
  };
  return (
    <form onSubmit={submit}>
      <label class="field">
        {t('plan.week.name')}
        <input value={name} onInput={(e) => setName(e.currentTarget.value)} />
      </label>
      <label class="field">
        {t('plan.week.priority')}
        <select value={priority} onChange={(e) => setPriority(e.currentTarget.value as Priority)}>
          {PRIORITIES.map((p) => (
            <option key={p.value} value={p.value}>
              {t(`plan.day.${p.key}`)}
            </option>
          ))}
        </select>
      </label>
      <WeekStepPicker tacticId={wt.tacticId} week={wt.week} value={steps} onChange={setSteps} />
      <fieldset>
        <legend>{t('plan.week.days')}</legend>
        {WEEKDAYS.map((d) => (
          <label key={d} class="check-row">
            <input
              type="checkbox"
              checked={days.includes(d)}
              onChange={(e) =>
                setDays(e.currentTarget.checked ? [...days, d].sort() : days.filter((x) => x !== d))
              }
            />
            {t(`plan.settings.days.${DAY_KEYS[d - 1]}`)}
          </label>
        ))}
      </fieldset>
      <div class="field-row">
        <label class="field">
          {t('plan.week.start')}
          <input type="time" value={start} onInput={(e) => setStart(e.currentTarget.value)} />
        </label>
        <label class="field">
          {t('plan.week.end')}
          <input type="time" value={end} onInput={(e) => setEnd(e.currentTarget.value)} />
        </label>
      </div>
      <NoticeView notice={notice} />
      <div class="field-row">
        <button type="submit" disabled={busy}>
          {t('plan.week.save')}
        </button>
        <button type="button" onClick={onDone}>
          {t('plan.settings.cancel')}
        </button>
      </div>
      <ConfirmButton
        label={t('plan.week.delete')}
        confirmLabel={t('plan.week.deleteConfirm', { count: dayCount })}
        disabled={busy}
        onConfirm={onDelete}
      />
    </form>
  );
}

/** Một việc tuần: tên, tiến độ, các bước đã xếp; bấm vào hiện việc cha và các thao tác (sửa, đổi bước, thêm việc ngày). */
export function WeekTaskItem({
  wt,
  cycleName,
  progress,
  defaultDate,
  onDeleted,
}: {
  wt: WeekTask;
  progress: Progress;
  /** Ngày mặc định của việc ngày thêm từ thẻ này. */
  defaultDate: Ymd;
  /** Chỉ có khi nhiều chu kỳ cùng hiện (FR-CYC-05). */
  cycleName?: string;
  onDeleted(wt: WeekTask, counts: Record<string, number>): void;
}) {
  const { ctx } = usePlan();
  const { notice, busy, run } = useRun();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [addingDay, setAddingDay] = useState(false);
  const [stepsOpen, setStepsOpen] = useState(false);
  const [pick, setPick] = useState<string[]>(wt.steps);
  const guard = useRef(false);
  const live = wt.steps.flatMap((n) => findStep(ctx, wt.tacticId, n) ?? []);
  const done = live.filter((s) => s.done).length;
  const dayCount = countDescendants(ctx.store, 'weekTasks', wt.id).dayTasks ?? 0;

  const act = (action: () => Promise<void>): void => {
    if (guard.current) return;
    guard.current = true;
    void run(action).finally(() => {
      guard.current = false;
    });
  };
  return (
    <li class="week-task" data-testid={`week-task-${wt.id}`}>
      <ExpandRow name={wt.name} open={open} onToggle={() => setOpen(!open)}>
        <ProgressTag progress={progress} />
      </ExpandRow>
      {cycleName ? <small class="task-group">{cycleName}</small> : null}
      {live.length > 0 ? (
        <p class="task-time">{t('plan.week.stepsDone', { done, total: live.length })}</p>
      ) : null}
      <StepChecklist
        tacticId={wt.tacticId}
        names={wt.steps}
        label={t('plan.week.stepsLabel', { name: wt.name })}
      />
      {open ? (
        <div class="expand-body">
          <TaskRationale table="weekTasks" id={wt.id} />
          {editing || addingDay || stepsOpen ? null : (
            <div class="expand-actions">
              <button type="button" onClick={() => setEditing(true)}>
                {t('plan.week.edit')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPick(wt.steps);
                  setStepsOpen(true);
                }}
              >
                {t('plan.step.editWeek')}
              </button>
              {wt.week === REVIEW_WEEK || !canAddDayTask(ctx, defaultDate) ? null : (
                <button
                  type="button"
                  aria-label={t('plan.week.addDayTaskFor', { name: wt.name })}
                  onClick={() => setAddingDay(true)}
                >
                  {t('plan.day.addDayTask')}
                </button>
              )}
            </div>
          )}
        </div>
      ) : null}
      {stepsOpen ? (
        <div class="step-edit-week">
          <WeekStepPicker tacticId={wt.tacticId} week={wt.week} value={pick} onChange={setPick} />
          <div class="field-row">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                act(async () => {
                  await saveWeekTasks(ctx, [
                    { id: wt.id, tacticId: wt.tacticId, week: wt.week, steps: pick },
                  ]);
                  setStepsOpen(false);
                })
              }
            >
              {t('plan.step.save')}
            </button>
            <button type="button" onClick={() => setStepsOpen(false)}>
              {t('plan.settings.cancel')}
            </button>
          </div>
        </div>
      ) : null}
      {addingDay ? (
        <TaskForm date={defaultDate} defaultWeekTaskId={wt.id} onDone={() => setAddingDay(false)} />
      ) : null}
      {editing ? (
        <EditForm
          wt={wt}
          dayCount={dayCount}
          onDone={() => setEditing(false)}
          onDelete={() =>
            act(async () => {
              const counts = await deleteWeekTask(ctx, wt.id);
              onDeleted(wt, counts);
            })
          }
        />
      ) : null}
      <NoticeView notice={notice} />
    </li>
  );
}
