import { useRef, useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import { countDescendants } from '../../service/cascade';
import type { Priority, Weekday, WeekTask } from '../../model/types';
import { deleteWeekTask, saveWeekTasks, toggleStep } from '../../service/week';
import { formatSteps, parseSteps } from '../../service/steps';
import { ConfirmButton, NoticeView, useRun } from '../common';
import { settings } from '../../service/context';
import { planIndex } from '../../service/index';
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

function EditForm({ wt, onDone }: { wt: WeekTask; onDone(): void }) {
  const { ctx } = usePlan();
  const { notice, busy, run } = useRun();
  const [name, setName] = useState(wt.name);
  const [priority, setPriority] = useState<Priority>(wt.priority);
  const [days, setDays] = useState<Weekday[]>(wt.days);
  const [start, setStart] = useState<string>(wt.start ?? '');
  const [end, setEnd] = useState<string>(wt.end ?? '');
  const submit = (e: Event): void => {
    e.preventDefault();
    void run(async () => {
      await saveWeekTasks(ctx, [
        {
          id: wt.id,
          tacticId: wt.tacticId,
          week: wt.week,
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
    </form>
  );
}

/** Một việc tuần: các bước (đánh dấu, thêm, sửa, xóa), sửa và xóa kèm việc ngày. */
export function WeekTaskItem({
  wt,
  cycleName,
  onDeleted,
}: {
  wt: WeekTask;
  /** Chỉ có khi nhiều chu kỳ cùng hiện (FR-CYC-05). */
  cycleName?: string;
  onDeleted(wt: WeekTask, counts: Record<string, number>): void;
}) {
  const { ctx } = usePlan();
  const { notice, busy, run } = useRun();
  const [editing, setEditing] = useState(false);
  const [stepsOpen, setStepsOpen] = useState(false);
  const [editStep, setEditStep] = useState<number | null>(null);
  const [stepDraft, setStepDraft] = useState('');
  const [newStep, setNewStep] = useState('');
  const guard = useRef(false);
  const group = planIndex(ctx.store).groupOf('weekTasks', wt);
  const groupName = group ? settings(ctx).groupNames[group] : null;
  const steps = parseSteps(wt.steps);
  const done = steps.filter((s) => s.done).length;
  const dayCount = countDescendants(ctx.store, 'weekTasks', wt.id).dayTasks ?? 0;

  const act = (action: () => Promise<void>): void => {
    if (guard.current) return;
    guard.current = true;
    void run(action).finally(() => {
      guard.current = false;
    });
  };
  const saveSteps = (next: ReturnType<typeof parseSteps>) =>
    saveWeekTasks(ctx, [
      { id: wt.id, tacticId: wt.tacticId, week: wt.week, steps: formatSteps(next) },
    ]);

  return (
    <li class={`week-task frame${group ? ` g-${group}` : ''}`} data-testid={`week-task-${wt.id}`}>
      {group ? <span class="task-group group-name">{groupName}</span> : null}
      <h3>
        {wt.name}
        {cycleName ? <small class="task-group"> · {cycleName}</small> : null}
      </h3>
      {steps.length > 0 ? (
        <p class="task-time">{t('plan.week.stepsDone', { done, total: steps.length })}</p>
      ) : null}
      {steps.length > 0 ? (
        <ul class="plain steps" aria-label={t('plan.week.stepsLabel', { name: wt.name })}>
          {steps.map((s, i) => (
            <li key={i} class="step">
              {editStep === i ? (
                <form
                  class="field-row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    act(async () => {
                      if (stepDraft.trim()) {
                        const next = steps.map((x, j) =>
                          j === i ? { ...x, text: stepDraft.trim() } : x,
                        );
                        await saveSteps(next);
                      }
                      setEditStep(null);
                    });
                  }}
                >
                  <label class="field">
                    {t('plan.week.editStep', { text: s.text })}
                    <input value={stepDraft} onInput={(e) => setStepDraft(e.currentTarget.value)} />
                  </label>
                  <button type="submit" disabled={busy}>
                    {t('plan.week.saveStep')}
                  </button>
                </form>
              ) : (
                <div class="field-row">
                  <label class="check-row">
                    <input
                      type="checkbox"
                      checked={s.done}
                      onChange={() => act(async () => void (await toggleStep(ctx, wt.id, i)))}
                    />
                    {s.text}
                  </label>
                  {stepsOpen ? (
                    <>
                      <button
                        type="button"
                        aria-label={t('plan.week.editStep', { text: s.text })}
                        onClick={() => {
                          setEditStep(i);
                          setStepDraft(s.text);
                        }}
                      >
                        {t('plan.week.edit')}
                      </button>
                      <button
                        type="button"
                        class="danger"
                        aria-label={t('plan.week.removeStep', { text: s.text })}
                        onClick={() =>
                          act(async () => void (await saveSteps(steps.filter((_, j) => j !== i))))
                        }
                      >
                        {t('plan.week.delete')}
                      </button>
                    </>
                  ) : null}
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {stepsOpen ? (
        <form
          class="field-row"
          onSubmit={(e) => {
            e.preventDefault();
            const text = newStep.trim();
            if (!text) return;
            act(async () => {
              await saveSteps([...steps, { text, done: false }]);
              setNewStep('');
            });
          }}
        >
          <label class="field">
            {t('plan.week.newStep')}
            <input
              value={newStep}
              aria-label={`${t('plan.week.newStep')}: ${wt.name}`}
              onInput={(e) => setNewStep(e.currentTarget.value)}
            />
          </label>
          <button type="submit" disabled={busy}>
            {t('plan.week.addStep')}
          </button>
        </form>
      ) : null}
      {editing ? (
        <EditForm wt={wt} onDone={() => setEditing(false)} />
      ) : (
        <div class="field-row">
          <button type="button" onClick={() => setEditing(true)}>
            {t('plan.week.edit')}
          </button>
          <button
            type="button"
            aria-pressed={stepsOpen}
            onClick={() => {
              setStepsOpen(!stepsOpen);
              setEditStep(null);
            }}
          >
            {t('plan.week.editSteps')}
          </button>
          <ConfirmButton
            label={t('plan.week.delete')}
            confirmLabel={t('plan.week.deleteConfirm', { count: dayCount })}
            disabled={busy}
            onConfirm={() =>
              act(async () => {
                const counts = await deleteWeekTask(ctx, wt.id);
                onDeleted(wt, counts);
              })
            }
          />
        </div>
      )}
      <NoticeView notice={notice} />
    </li>
  );
}
