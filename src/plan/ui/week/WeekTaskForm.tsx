import { useRef, useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import type { Hm } from '../../../core/util/time';
import type { Goal, Priority, Tactic, WeekTask } from '../../model/types';
import { planIndex } from '../../service/index';
import { saveWeekTasks } from '../../service/week';
import { enterSubmits } from '../common';
import { errorText } from '../errors';
import { usePlan } from '../plan-context';
import { WeekStepPicker } from '../steps/StepPicker';
import { TacticForm } from '../cycle/TacticForm';
import { PRIORITIES } from './WeekTaskItem';

const NEW = '__new';

/**
 * Thêm một việc tuần ở tuần `week` của chu kỳ. Cha là nhiệm vụ 12 tuần; tên và Hoạt động điền sẵn
 * theo nhiệm vụ và đi theo khi đổi nhiệm vụ, cho tới khi người dùng tự sửa.
 */
export function WeekTaskForm({
  cycleId,
  week,
  defaultTacticId,
  onDone,
  onSaved,
  onCancel,
}: {
  cycleId: string;
  week: number;
  defaultTacticId?: string;
  /** Gọi sau khi lưu và sau khi hủy, trừ khi có `onSaved` / `onCancel` thay thế. */
  onDone(): void;
  /** Form lồng: nhận việc tuần vừa lưu thay cho `onDone`. */
  onSaved?(wt: WeekTask): void;
  /** Form lồng: Hủy thay cho `onDone`. */
  onCancel?(): void;
}) {
  const { ctx } = usePlan();
  const idx = planIndex(ctx.store);
  const goalIds = new Set(
    ctx.store
      .all<Goal>('goals')
      .filter((g) => g.cycleId === cycleId)
      .map((g) => g.id),
  );
  const tactics = ctx.store
    .all<Tactic>('tactics')
    .filter((x) => x.active && goalIds.has(x.goalId) && idx.cycleIdOf('tactics', x) === cycleId)
    .sort((a, b) => a.name.localeCompare(b.name));
  const first = tactics.find((x) => x.id === defaultTacticId);

  const [tacticId, setTacticId] = useState(first?.id ?? '');
  const [creating, setCreating] = useState(false);
  const firstGoal = ctx.store
    .all<Goal>('goals')
    .filter((g) => g.cycleId === cycleId)
    .sort((a, b) => a.name.localeCompare(b.name))[0];
  const [name, setName] = useState(first?.name ?? '');
  const [desc, setDesc] = useState(first?.desc ?? '');
  const [priority, setPriority] = useState<Priority>(first?.priority ?? 'medium');
  const [start, setStart] = useState<string>(first?.start ?? '');
  const [end, setEnd] = useState<string>(first?.end ?? '');
  const [steps, setSteps] = useState<string[]>([]);
  const touched = useRef({ name: false, desc: false });
  const busy = useRef(false);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);

  const pickTactic = (id: string, found?: Tactic): void => {
    setTacticId(id);
    setSteps([]);
    const x = found ?? tactics.find((y) => y.id === id);
    if (!x) return;
    if (!touched.current.name) setName(x.name);
    if (!touched.current.desc) setDesc(x.desc);
    setPriority(x.priority);
    setStart(x.start ?? '');
    setEnd(x.end ?? '');
  };

  const submit = async (): Promise<void> => {
    if (busy.current) return;
    if (!tacticId) {
      setError({ message: t('plan.week.tacticRequired') });
      return;
    }
    busy.current = true;
    try {
      const [saved] = await saveWeekTasks(ctx, [
        {
          tacticId,
          week,
          steps,
          name,
          desc,
          priority,
          start: (start || null) as Hm | null,
          end: (end || null) as Hm | null,
        },
      ]);
      if (onSaved) onSaved(saved);
      else onDone();
    } catch (err) {
      setError(errorText(err));
    } finally {
      busy.current = false;
    }
  };

  return (
    <div class="week-task-form" onKeyDown={enterSubmits(() => void submit())}>
      <label class="field">
        {t('plan.week.tactic')}
        <select
          value={creating ? NEW : tacticId}
          onChange={(e) => {
            const v = e.currentTarget.value;
            if (v === NEW) setCreating(true);
            else pickTactic(v);
          }}
        >
          <option value="">{t('plan.week.pickTactic')}</option>
          {tactics.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
          {firstGoal ? <option value={NEW}>{t('plan.week.newTactic')}</option> : null}
        </select>
      </label>
      {creating && firstGoal ? (
        <div class="nested-form">
          <h3>{t('plan.week.nestedTactic')}</h3>
          <TacticForm
            defaultGoalId={firstGoal.id}
            onSaved={(x) => {
              setCreating(false);
              pickTactic(x.id, x);
            }}
            onCancel={() => setCreating(false)}
          />
        </div>
      ) : null}
      <WeekStepPicker tacticId={tacticId} week={week} value={steps} onChange={setSteps} />
      <label class="field">
        {t('plan.week.weekTaskName')}
        <input
          value={name}
          onInput={(e) => {
            touched.current.name = true;
            setName(e.currentTarget.value);
          }}
        />
      </label>
      <label class="field">
        {t('plan.task.desc')}
        <textarea
          value={desc}
          onInput={(e) => {
            touched.current.desc = true;
            setDesc(e.currentTarget.value);
          }}
        />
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
      {error ? (
        <p role="alert">
          {error.message}
          {error.code ? <small> ({error.code})</small> : null}
        </p>
      ) : null}
      <div class="field-row">
        <button type="button" class="big" onClick={() => void submit()}>
          {t('plan.week.save')}
        </button>
        <button type="button" onClick={onCancel ?? onDone}>
          {t('plan.settings.cancel')}
        </button>
      </div>
    </div>
  );
}
