import { useRef, useState } from 'preact/hooks';
import { t, type MessageKey } from '../../core/i18n/i18n';
import type { Ymd } from '../../core/util/date';
import type { Hm } from '../../core/util/time';
import type { DayTask, Goal, Notify, Priority, Tactic, WeekTask } from '../model/types';
import { REVIEW_WEEK, runningCycles, weekOf } from '../service/cycle';
import { deleteDayTask, saveDayTask, type DayTaskInput } from '../service/day';
import { findStep, stepWeeks, type StepChoice } from '../service/step';
import { ConfirmButton, enterSubmits } from './common';
import { errorText } from './errors';
import { usePlan } from './plan-context';
import { StepPicker } from './steps/StepPicker';
import { WeekTaskForm } from './week/WeekTaskForm';

const NEW = '__new';

/** Cảnh báo cần người dùng quyết định (giữ hay hoàn tác) → khóa i18n; cảnh báo khác chỉ báo. */
const CONFIRM_WARN: Record<string, MessageKey> = {
  'plan.day.non_working_day': 'plan.task.warn.non_working_day',
  'plan.day.outside_week': 'plan.task.warn.outside_week',
};
const INFO_WARN: Record<string, MessageKey> = {
  'plan.day.overlap': 'plan.task.warn.overlap',
};

interface Pending {
  confirm: string[];
  undo: () => Promise<void>;
}

/** Thêm tay hoặc sửa một việc ngày; việc ngoài tuần / ngày không làm việc được lưu rồi hỏi Giữ hay Hoàn tác. */
export function TaskForm({
  date,
  task,
  defaultWeekTaskId,
  onDone,
}: {
  date: Ymd;
  task?: DayTask;
  /** Việc tuần chọn sẵn khi thêm mới; tên điền sẵn theo việc tuần cho tới khi người dùng tự sửa. */
  defaultWeekTaskId?: string;
  onDone(): void;
}) {
  const { ctx } = usePlan();
  const initial = task ? undefined : ctx.store.get<WeekTask>('weekTasks', defaultWeekTaskId ?? '');
  const nameTouched = useRef(false);
  const [weekTaskId, setWeekTaskId] = useState(task?.weekTaskId ?? initial?.id ?? '');
  const [start, setStart] = useState<string>(task?.start ?? '09:00');
  const [end, setEnd] = useState<string>(task?.end ?? '10:00');
  const [priority, setPriority] = useState<string>(task?.priority ?? '');
  const [name, setName] = useState(task?.name ?? initial?.name ?? '');
  const [notify, setNotify] = useState<Notify>(task?.notify ?? '');
  const [desc, setDesc] = useState(task?.desc ?? '');
  const [steps, setSteps] = useState<string[]>(task?.steps ?? []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [info, setInfo] = useState<string[]>([]);
  const [pending, setPending] = useState<Pending | null>(null);
  const [creating, setCreating] = useState(false);
  // Chu kỳ chứa ngày và tuần của ngày: nơi tạo việc tuần lồng.
  const parentSlot = runningCycles(ctx, date)
    .map((c) => ({ cycle: c, week: weekOf(c, date) }))
    .find((x) => x.week !== null && x.week < REVIEW_WEEK);

  // Việc tuần của các chu kỳ đang chạy trong ngày, gom theo mục tiêu.
  const groups: { goal: Goal; items: WeekTask[] }[] = [];
  const byGoal = new Map<string, WeekTask[]>();
  const goals = new Map<string, Goal>();
  for (const cycle of runningCycles(ctx, date)) {
    for (const g of ctx.store.all<Goal>('goals').filter((x) => x.cycleId === cycle.id)) {
      goals.set(g.id, g);
    }
  }
  for (const wt of ctx.store.all<WeekTask>('weekTasks')) {
    const tactic = ctx.store.get<Tactic>('tactics', wt.tacticId);
    const goal = tactic ? goals.get(tactic.goalId) : undefined;
    if (!goal) continue;
    if (!byGoal.has(goal.id)) byGoal.set(goal.id, []);
    byGoal.get(goal.id)?.push(wt);
  }
  for (const [id, items] of byGoal) {
    const goal = goals.get(id) as Goal;
    items.sort((a, b) => a.week - b.week || a.name.localeCompare(b.name));
    groups.push({ goal, items });
  }
  groups.sort((a, b) => a.goal.name.localeCompare(b.goal.name));

  // Bước đã xếp vào việc tuần đang chọn; chưa xong trước, đã xong sau.
  const chosenWeekTask = ctx.store.get<WeekTask>('weekTasks', weekTaskId);
  const dayChoices: StepChoice[] = (chosenWeekTask?.steps ?? [])
    .flatMap((n) => {
      const step = findStep(ctx, chosenWeekTask?.tacticId ?? '', n);
      return step ? [{ step, weeks: stepWeeks(ctx, step), leftover: false }] : [];
    })
    .sort((a, b) => Number(!!a.step.done) - Number(!!b.step.done));

  const submit = async (): Promise<void> => {
    if (saving) return;
    setSaving(true);
    setError(null);
    setInfo([]);
    const input: DayTaskInput = {
      id: task?.id,
      weekTaskId,
      date,
      start: start as Hm,
      end: end as Hm,
      name,
      desc,
      notify,
      steps,
      ...(priority ? { priority: priority as Priority } : {}),
    };
    try {
      const { task: saved, warnings } = await saveDayTask(ctx, input);
      const confirm = warnings.filter((w) => w in CONFIRM_WARN);
      const rest = warnings.filter((w) => w in INFO_WARN).map((w) => t(INFO_WARN[w]));
      if (confirm.length > 0) {
        setInfo(rest);
        setPending({
          confirm,
          undo: async () => {
            if (task) await saveDayTask(ctx, { ...task, weekTaskId: task.weekTaskId });
            else await deleteDayTask(ctx, saved.id);
          },
        });
      } else if (rest.length > 0) {
        setInfo(rest);
        onDone();
      } else {
        onDone();
      }
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string): Promise<void> => {
    try {
      await deleteDayTask(ctx, id);
      onDone();
    } catch (err) {
      setError(errorText(err));
    }
  };

  const undo = async (): Promise<void> => {
    try {
      await pending?.undo();
      setPending(null);
      onDone();
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <div class="task-form" onKeyDown={enterSubmits(() => void submit())}>
      <label class="field">
        {t('plan.day.weekTask')}
        <select
          value={creating ? NEW : weekTaskId}
          onChange={(e) => {
            const id = (e.target as HTMLSelectElement).value;
            if (id === NEW) {
              setCreating(true);
              return;
            }
            setWeekTaskId(id);
            setSteps([]);
            const wt = ctx.store.get<WeekTask>('weekTasks', id);
            if (!task && wt && !nameTouched.current) setName(wt.name);
          }}
        >
          <option value="">{t('plan.day.chooseWeekTask')}</option>
          {groups.map(({ goal, items }) => (
            <optgroup key={goal.id} label={goal.name}>
              {items.map((wt) => (
                <option key={wt.id} value={wt.id}>
                  {t('plan.day.weekOption', { week: wt.week, name: wt.name })}
                </option>
              ))}
            </optgroup>
          ))}
          {parentSlot && !task ? <option value={NEW}>{t('plan.day.newWeekTask')}</option> : null}
        </select>
      </label>
      {creating && parentSlot ? (
        <div class="nested-form">
          <h3>{t('plan.day.nestedWeekTask')}</h3>
          <WeekTaskForm
            cycleId={parentSlot.cycle.id}
            week={parentSlot.week as number}
            onDone={() => setCreating(false)}
            onCancel={() => setCreating(false)}
            onSaved={(wt) => {
              setCreating(false);
              setWeekTaskId(wt.id);
              setSteps([]);
              if (!task && !nameTouched.current) setName(wt.name);
            }}
          />
        </div>
      ) : null}
      <StepPicker
        label={t('plan.step.pickDay')}
        choices={dayChoices}
        value={steps}
        onChange={setSteps}
      />
      <label class="field">
        {t('plan.day.name')}
        <input
          value={name}
          onInput={(e) => {
            nameTouched.current = true;
            setName((e.target as HTMLInputElement).value);
          }}
        />
      </label>
      <div class="field-row">
        <label class="field">
          {t('plan.task.start')}
          <input
            type="time"
            value={start}
            onInput={(e) => setStart((e.target as HTMLInputElement).value)}
          />
        </label>
        <label class="field">
          {t('plan.task.end')}
          <input
            type="time"
            value={end}
            onInput={(e) => setEnd((e.target as HTMLInputElement).value)}
          />
        </label>
        <label class="field">
          {t('plan.day.priority')}
          <select
            value={priority}
            onChange={(e) => setPriority((e.target as HTMLSelectElement).value)}
          >
            <option value="">{t('plan.day.priorityAuto')}</option>
            <option value="high">{t('plan.day.priorityHigh')}</option>
            <option value="medium">{t('plan.day.priorityMedium')}</option>
            <option value="low">{t('plan.day.priorityLow')}</option>
          </select>
        </label>
      </div>
      <label class="field">
        {t('plan.tactic.notify')}
        <select
          value={notify}
          onChange={(e) => setNotify((e.target as HTMLSelectElement).value as Notify)}
        >
          <option value="">{t('plan.tactic.notifyDefault')}</option>
          <option value="on">{t('plan.tactic.notifyOn')}</option>
          <option value="off">{t('plan.tactic.notifyOff')}</option>
        </select>
      </label>
      <label class="field">
        {t('plan.task.desc')}
        <textarea value={desc} onInput={(e) => setDesc((e.target as HTMLTextAreaElement).value)} />
      </label>
      {error ? (
        <p role="alert">
          {error.message}
          {error.code ? <small> ({error.code})</small> : null}
        </p>
      ) : null}
      {info.map((m) => (
        <p key={m} role="status">
          {m}
        </p>
      ))}
      {pending ? (
        <div role="alert" class="confirm">
          {pending.confirm.map((w) => (
            <p key={w}>{t(CONFIRM_WARN[w])}</p>
          ))}
          <button
            type="button"
            onClick={() => {
              setPending(null);
              onDone();
            }}
          >
            {t('plan.day.keep')}
          </button>
          <button type="button" class="danger" onClick={() => void undo()}>
            {t('plan.day.undo')}
          </button>
        </div>
      ) : (
        <div class="field-row">
          <button type="button" class="big" disabled={saving} onClick={() => void submit()}>
            {t('plan.task.save')}
          </button>
          <button type="button" onClick={onDone}>
            {t('plan.task.cancel')}
          </button>
        </div>
      )}
      {task && !pending ? (
        <ConfirmButton
          label={t('plan.task.delete')}
          confirmLabel={t('plan.task.confirmDelete')}
          disabled={saving}
          onConfirm={() => void remove(task.id)}
        />
      ) : null}
    </div>
  );
}
