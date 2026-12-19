import { useRef, useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import type { Hm } from '../../../core/util/time';
import type { Goal, Priority, Tactic } from '../../model/types';
import { planIndex } from '../../service/index';
import { saveWeekTasks } from '../../service/week';
import { errorText } from '../errors';
import { usePlan } from '../plan-context';
import { PRIORITIES } from './WeekTaskItem';

/**
 * Thêm một việc tuần ở tuần `week` của chu kỳ. Cha là nhiệm vụ 12 tuần; tên và Hoạt động điền sẵn
 * theo nhiệm vụ và đi theo khi đổi nhiệm vụ, cho tới khi người dùng tự sửa.
 */
export function WeekTaskForm({
  cycleId,
  week,
  defaultTacticId,
  onDone,
}: {
  cycleId: string;
  week: number;
  defaultTacticId?: string;
  onDone(): void;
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
  const [name, setName] = useState(first?.name ?? '');
  const [desc, setDesc] = useState(first?.desc ?? '');
  const [priority, setPriority] = useState<Priority>(first?.priority ?? 'medium');
  const [start, setStart] = useState<string>(first?.start ?? '');
  const [end, setEnd] = useState<string>(first?.end ?? '');
  const touched = useRef({ name: false, desc: false });
  const busy = useRef(false);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);

  const pickTactic = (id: string): void => {
    setTacticId(id);
    const x = tactics.find((y) => y.id === id);
    if (!x) return;
    if (!touched.current.name) setName(x.name);
    if (!touched.current.desc) setDesc(x.desc);
    setPriority(x.priority);
    setStart(x.start ?? '');
    setEnd(x.end ?? '');
  };

  const submit = async (e: Event): Promise<void> => {
    e.preventDefault();
    if (busy.current) return;
    if (!tacticId) {
      setError({ message: t('plan.week.tacticRequired') });
      return;
    }
    busy.current = true;
    try {
      await saveWeekTasks(ctx, [
        {
          tacticId,
          week,
          name,
          desc,
          priority,
          start: (start || null) as Hm | null,
          end: (end || null) as Hm | null,
        },
      ]);
      onDone();
    } catch (err) {
      setError(errorText(err));
    } finally {
      busy.current = false;
    }
  };

  return (
    <form class="week-task-form" onSubmit={(e) => void submit(e)}>
      <label class="field">
        {t('plan.week.tactic')}
        <select value={tacticId} onChange={(e) => pickTactic(e.currentTarget.value)}>
          <option value="">{t('plan.week.pickTactic')}</option>
          {tactics.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </label>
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
        <button type="submit" class="big">
          {t('plan.week.save')}
        </button>
        <button type="button" onClick={onDone}>
          {t('plan.settings.cancel')}
        </button>
      </div>
    </form>
  );
}
