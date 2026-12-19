import { useRef, useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import type { Hm } from '../../../core/util/time';
import type { Goal, Notify, Priority, Tactic, TacticKind, Weekday } from '../../model/types';
import { saveTactic } from '../../service/tactic';
import { PLAN_WEEKS } from '../../service/cycle';
import { errorText } from '../errors';
import { usePlan } from '../plan-context';
import { Seg } from '../Seg';
import { DAY_KEYS, WEEKDAYS } from '../week/WeekTaskItem';

const text = (e: Event): string => (e.target as HTMLInputElement | HTMLTextAreaElement).value;
const WEEKS = Array.from({ length: PLAN_WEEKS }, (_, i) => i + 1);

/**
 * Biểu mẫu nhiệm vụ 12 tuần (FR-TACT-01). Nhóm kế thừa từ mục tiêu nên không có ô chọn nhóm.
 * Mục tiêu chưa có ưu tiên riêng, nên ưu tiên mặc định là "Vừa".
 */
export function TacticForm({
  defaultGoalId,
  tactic,
  onSaved,
  onCancel,
}: {
  /** Mục tiêu chọn sẵn (mục tiêu của nhiệm vụ khi sửa); khi thêm mới đổi được trong cùng chu kỳ. */
  defaultGoalId: string;
  tactic?: Tactic;
  onSaved(x: Tactic): void;
  onCancel(): void;
}) {
  const { ctx } = usePlan();
  const goals = ctx.store.get<Goal>('goals', defaultGoalId)
    ? ctx.store
        .all<Goal>('goals')
        .filter((g) => g.cycleId === ctx.store.get<Goal>('goals', defaultGoalId)?.cycleId)
        .sort((a, b) => a.name.localeCompare(b.name))
    : [];
  const [goalId, setGoalId] = useState(defaultGoalId);
  const nameTouched = useRef(false);
  const [name, setName] = useState(
    tactic?.name ?? ctx.store.get<Goal>('goals', defaultGoalId)?.name ?? '',
  );
  const [desc, setDesc] = useState(tactic?.desc ?? '');
  const [kind, setKind] = useState<TacticKind>(tactic?.kind ?? 'weekly');
  const [fromWeek, setFromWeek] = useState(tactic?.fromWeek ?? 1);
  const [toWeek, setToWeek] = useState(tactic?.toWeek ?? PLAN_WEEKS);
  const [priority, setPriority] = useState<Priority>(tactic?.priority ?? 'medium');
  const [days, setDays] = useState<Weekday[]>(tactic?.days ?? []);
  const [sessions, setSessions] = useState(tactic?.sessions == null ? '' : String(tactic.sessions));
  const [start, setStart] = useState<string>(tactic?.start ?? '');
  const [end, setEnd] = useState<string>(tactic?.end ?? '');
  const [notify, setNotify] = useState<Notify>(tactic?.notify ?? '');
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const busy = useRef(false);

  const submit = async (e: Event): Promise<void> => {
    e.preventDefault();
    if (busy.current) return;
    const sv = sessions.trim();
    if (sv !== '' && !/^\d+$/.test(sv)) {
      setError({ message: t('plan.tactic.badNumber') });
      return;
    }
    busy.current = true;
    try {
      const saved = await saveTactic(ctx, {
        id: tactic?.id,
        goalId,
        name,
        desc,
        kind,
        fromWeek,
        toWeek,
        priority,
        days,
        sessions: sv === '' ? null : Number(sv),
        start: start ? (start as Hm) : null,
        end: end ? (end as Hm) : null,
        notify,
      });
      setError(null);
      onSaved(saved);
    } catch (err) {
      setError(errorText(err));
    } finally {
      busy.current = false;
    }
  };

  const weekSelect = (label: string, value: number, set: (n: number) => void) => (
    <label class="field">
      {label}
      <select value={String(value)} onChange={(e) => set(Number(text(e)))}>
        {WEEKS.map((w) => (
          <option key={w} value={String(w)}>
            {w}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <form class="tactic-form" onSubmit={(e) => void submit(e)}>
      {tactic || goals.length === 0 ? null : (
        <label class="field">
          {t('plan.tactic.goal')}
          <select
            value={goalId}
            onChange={(e) => {
              const id = text(e);
              setGoalId(id);
              const g = goals.find((x) => x.id === id);
              if (g && !nameTouched.current) setName(g.name);
            }}
          >
            {goals.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label class="field">
        {t('plan.tactic.name')}
        <input
          value={name}
          onInput={(e) => {
            nameTouched.current = true;
            setName(text(e));
          }}
        />
      </label>
      <label class="field">
        {t('plan.tactic.desc')}
        <textarea value={desc} onInput={(e) => setDesc(text(e))} />
      </label>
      <Seg<TacticKind>
        label={t('plan.tactic.kind')}
        value={kind}
        options={[
          { value: 'weekly', label: t('plan.tactic.kindWeekly') },
          { value: 'habit', label: t('plan.tactic.kindHabit') },
        ]}
        onChange={setKind}
      />
      <div class="field-row">
        {weekSelect(t('plan.tactic.fromWeek'), fromWeek, setFromWeek)}
        {weekSelect(t('plan.tactic.toWeek'), toWeek, setToWeek)}
      </div>
      <Seg<Priority>
        label={t('plan.tactic.priority')}
        value={priority}
        options={[
          { value: 'high', label: t('plan.day.priorityHigh') },
          { value: 'medium', label: t('plan.day.priorityMedium') },
          { value: 'low', label: t('plan.day.priorityLow') },
        ]}
        onChange={setPriority}
      />
      <fieldset>
        <legend>{t('plan.tactic.days')}</legend>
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
      <label class="field">
        {t('plan.tactic.sessions')}
        <input
          type="text"
          inputMode="numeric"
          value={sessions}
          onInput={(e) => setSessions(text(e))}
        />
      </label>
      <div class="field-row">
        <label class="field">
          {t('plan.tactic.start')}
          <input type="time" value={start} onInput={(e) => setStart(text(e))} />
        </label>
        <label class="field">
          {t('plan.tactic.end')}
          <input type="time" value={end} onInput={(e) => setEnd(text(e))} />
        </label>
      </div>
      <label class="field">
        {t('plan.tactic.notify')}
        <select value={notify} onChange={(e) => setNotify(text(e) as Notify)}>
          <option value="">{t('plan.tactic.notifyDefault')}</option>
          <option value="on">{t('plan.tactic.notifyOn')}</option>
          <option value="off">{t('plan.tactic.notifyOff')}</option>
        </select>
      </label>
      {error ? (
        <p role="alert">
          {error.message}
          {error.code ? <small> ({error.code})</small> : null}
        </p>
      ) : null}
      <div class="field-row">
        <button type="submit" class="big">
          {tactic ? t('plan.tactic.save') : t('plan.tactic.create')}
        </button>
        <button type="button" onClick={onCancel}>
          {t('plan.tactic.cancel')}
        </button>
      </div>
    </form>
  );
}
