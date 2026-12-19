import { useRef, useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import { saveStep, stepChoices, stepKey, type StepChoice } from '../../service/step';
import { errorText } from '../errors';
import { usePlan } from '../plan-context';

/**
 * Chọn các bước (theo tên) cho việc tuần / việc ngày. Không có lựa chọn và không có `onAdd`
 * thì không hiện gì. `onAdd` có thì thêm ô "＋ Bước mới": Enter tạo bước rồi chọn luôn.
 */
export function StepPicker({
  choices,
  value,
  onChange,
  label,
  onAdd,
}: {
  choices: StepChoice[];
  value: string[];
  onChange(names: string[]): void;
  label: string;
  onAdd?(name: string): Promise<void>;
}) {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  if (choices.length === 0 && !onAdd) return null;
  const chosen = new Set(value.map(stepKey));
  const toggle = (name: string, on: boolean): void => {
    const k = stepKey(name);
    onChange(on ? [...value, name] : value.filter((n) => stepKey(n) !== k));
  };
  const add = async (): Promise<void> => {
    if (!onAdd || !draft.trim()) return;
    try {
      await onAdd(draft);
      setDraft('');
      setError(null);
    } catch (err) {
      setError(errorText(err));
    }
  };
  return (
    <fieldset class="step-picker">
      <legend>{label}</legend>
      {choices.map((c) => (
        <label key={c.step.id} class="step-pick-row">
          <span class="step-check">
            <input
              type="checkbox"
              aria-label={c.step.name}
              checked={chosen.has(stepKey(c.step.name))}
              onChange={(e) => toggle(c.step.name, e.currentTarget.checked)}
            />
          </span>
          <span class="step-main">
            {c.step.done ? (
              <>
                <s>{c.step.name}</s> ✓
              </>
            ) : (
              c.step.name
            )}
            {c.leftover ? <small class="step-leftover">{t('plan.step.leftover')}</small> : null}
            {c.weeks.length > 0 ? (
              <small class="step-weeks">
                {t('plan.step.weeks', { weeks: c.weeks.join(', ') })}
              </small>
            ) : null}
          </span>
        </label>
      ))}
      {onAdd ? (
        <div class="step-pick-add">
          <input
            type="text"
            aria-label={t('plan.step.newName')}
            placeholder={`＋ ${t('plan.step.newName')}`}
            value={draft}
            onInput={(e) => setDraft(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              e.stopPropagation();
              void add();
            }}
          />
        </div>
      ) : null}
      {error ? (
        <p role="alert">
          {error.message}
          {error.code ? <small> ({error.code})</small> : null}
        </p>
      ) : null}
    </fieldset>
  );
}

/** Chọn bước của tuần `week` trong nhiệm vụ `tacticId`; ô "＋ Bước mới" tạo bước rồi chọn luôn. */
export function WeekStepPicker({
  tacticId,
  week,
  value,
  onChange,
}: {
  tacticId: string;
  week: number;
  value: string[];
  onChange(names: string[]): void;
}) {
  const { ctx } = usePlan();
  // Sau `await`, `value` của lần vẽ cũ đã lỗi thời: nối vào lựa chọn hiện tại.
  const latest = useRef(value);
  latest.current = value;
  if (!tacticId) return null;
  return (
    <StepPicker
      label={t('plan.step.pickWeek')}
      choices={stepChoices(ctx, tacticId, { week, keep: value })}
      value={value}
      onChange={onChange}
      onAdd={async (name) => {
        const step = await saveStep(ctx, { tacticId, name });
        const cur = latest.current;
        if (!cur.some((n) => stepKey(n) === stepKey(step.name))) onChange([...cur, step.name]);
      }}
    />
  );
}
