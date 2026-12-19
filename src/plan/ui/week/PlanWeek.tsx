import { signal } from '@preact/signals';
import { useRef, useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import type { Hm } from '../../../core/util/time';
import type { Goal, Priority, Tactic, Weekday } from '../../model/types';
import { REVIEW_WEEK } from '../../service/cycle';
import { planIndex } from '../../service/index';
import { saveWeekTasks, suggestWeek } from '../../service/week';
import { errorText } from '../errors';
import { usePlan } from '../plan-context';
import { WeekStepPicker } from '../steps/StepPicker';
import { DAY_KEYS, PRIORITIES, WEEKDAYS } from './WeekTaskItem';

/**
 * Yêu cầu mở bảng "Lên kế hoạch tuần" từ nơi khác (ví dụ sau khi tổng kết tuần xong, tác vụ 6):
 * gọi `requestPlanWeek()` rồi chuyển tới màn Tuần; WeekScreen mở bảng và tự xóa yêu cầu.
 */
export const planWeekRequest = signal(false);
export const requestPlanWeek = (): void => {
  planWeekRequest.value = true;
};

interface Row {
  key: string;
  tacticId: string;
  name: string;
  desc: string;
  priority: Priority;
  days: Weekday[];
  start: string;
  end: string;
  steps: string[];
  keep: boolean;
}

function RowEditor({
  row,
  week,
  onChange,
}: {
  row: Row;
  week: number;
  onChange(patch: Partial<Row>): void;
}) {
  return (
    <div class="plan-week-edit">
      <label class="field">
        {t('plan.week.name')}
        <input value={row.name} onInput={(e) => onChange({ name: e.currentTarget.value })} />
      </label>
      <label class="field">
        {t('plan.week.priority')}
        <select
          value={row.priority}
          onChange={(e) => onChange({ priority: e.currentTarget.value as Priority })}
        >
          {PRIORITIES.map((p) => (
            <option key={p.value} value={p.value}>
              {t(`plan.day.${p.key}`)}
            </option>
          ))}
        </select>
      </label>
      <WeekStepPicker
        tacticId={row.tacticId}
        week={week}
        value={row.steps}
        onChange={(steps) => onChange({ steps })}
      />
      <fieldset>
        <legend>{t('plan.week.days')}</legend>
        {WEEKDAYS.map((d) => (
          <label key={d} class="check-row">
            <input
              type="checkbox"
              checked={row.days.includes(d)}
              onChange={(e) =>
                onChange({
                  days: e.currentTarget.checked
                    ? [...row.days, d].sort()
                    : row.days.filter((x) => x !== d),
                })
              }
            />
            {t(`plan.settings.days.${DAY_KEYS[d - 1]}`)}
          </label>
        ))}
      </fieldset>
      <div class="field-row">
        <label class="field">
          {t('plan.week.start')}
          <input
            type="time"
            value={row.start}
            onInput={(e) => onChange({ start: e.currentTarget.value })}
          />
        </label>
        <label class="field">
          {t('plan.week.end')}
          <input
            type="time"
            value={row.end}
            onInput={(e) => onChange({ end: e.currentTarget.value })}
          />
        </label>
      </div>
    </div>
  );
}

/** Bảng lên kế hoạch tuần: đề xuất giữ / bỏ / sửa, thêm tay, một nút Lưu (FR-WEEK-01, FR-WEEK-02). */
export function PlanWeek({
  cycleId,
  week,
  onClose,
  onSaved,
}: {
  cycleId: string;
  week: number;
  onClose(): void;
  onSaved(count: number): void;
}) {
  const { ctx } = usePlan();
  const [rows, setRows] = useState<Row[]>(() =>
    suggestWeek(ctx, cycleId, week).map((d) => ({
      key: d.tacticId,
      tacticId: d.tacticId,
      name: d.name,
      desc: d.desc,
      priority: d.priority,
      days: d.days,
      start: d.start ?? '',
      end: d.end ?? '',
      steps: [],
      keep: true,
    })),
  );
  const [editing, setEditing] = useState<string | null>(null);
  const [pick, setPick] = useState('');
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const counter = useRef(0);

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

  const patch = (key: string, p: Partial<Row>): void =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));

  const addByHand = (): void => {
    const tactic = tactics.find((x) => x.id === pick);
    if (!tactic) {
      setError({ message: t('plan.week.tacticRequired') });
      return;
    }
    setError(null);
    const key = `hand-${counter.current++}`;
    setRows((rs) => [
      ...rs,
      {
        key,
        tacticId: tactic.id,
        name: tactic.name,
        desc: tactic.desc,
        priority: tactic.priority,
        days: [...tactic.days],
        start: tactic.start ?? '',
        end: tactic.end ?? '',
        steps: [],
        keep: true,
      },
    ]);
    setEditing(key);
    setPick('');
  };

  const kept = rows.filter((r) => r.keep);
  const save = async (): Promise<void> => {
    if (busy.current || kept.length === 0) return;
    busy.current = true;
    setSaving(true);
    setError(null);
    try {
      const saved = await saveWeekTasks(
        ctx,
        kept.map((r) => ({
          tacticId: r.tacticId,
          week,
          steps: r.steps,
          name: r.name,
          desc: r.desc,
          priority: r.priority,
          days: r.days,
          start: (r.start || null) as Hm | null,
          end: (r.end || null) as Hm | null,
        })),
      );
      onSaved(saved.length);
    } catch (e) {
      setError(errorText(e));
      busy.current = false;
      setSaving(false);
    }
  };

  return (
    <section class="card plan-week" aria-label={t('plan.week.planTitle', { week })}>
      <h2>{t('plan.week.planTitle', { week })}</h2>
      {error ? (
        <p role="alert">
          {error.message}
          {error.code ? <small> ({error.code})</small> : null}
        </p>
      ) : null}
      {rows.length === 0 ? (
        week === REVIEW_WEEK ? null : (
          <p>{t('plan.week.noSuggestions')}</p>
        )
      ) : (
        <ul class="suggestions">
          {rows.map((r) => (
            <li key={r.key} class="task-row" data-testid={`plan-row-${r.key}`}>
              <label class="suggestion">
                <input
                  type="checkbox"
                  aria-label={t('plan.week.keep', { name: r.name })}
                  checked={r.keep}
                  onChange={(e) => patch(r.key, { keep: e.currentTarget.checked })}
                />{' '}
                <span class="task-name">{r.name}</span>
                {r.start && r.end ? (
                  <span class="task-time time-range">
                    {r.start}–{r.end}
                  </span>
                ) : null}
              </label>
              <button
                type="button"
                aria-expanded={editing === r.key}
                aria-label={t('plan.week.editRow', { name: r.name })}
                onClick={() => setEditing(editing === r.key ? null : r.key)}
              >
                {t('plan.week.edit')}
              </button>
              {editing === r.key ? (
                <RowEditor row={r} week={week} onChange={(p) => patch(r.key, p)} />
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <h3>{t('plan.week.addByHand')}</h3>
      <div class="field-row">
        <label class="field">
          {t('plan.week.tactic')}
          <select value={pick} onChange={(e) => setPick(e.currentTarget.value)}>
            <option value="">{t('plan.week.pickTactic')}</option>
            {tactics.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={addByHand}>
          {t('plan.week.addRow')}
        </button>
      </div>
      <div class="field-row">
        <button
          type="button"
          class="big"
          disabled={saving || kept.length === 0}
          onClick={() => void save()}
        >
          {t('plan.week.save')}
        </button>
        <button type="button" onClick={onClose}>
          {t('plan.settings.cancel')}
        </button>
      </div>
    </section>
  );
}
