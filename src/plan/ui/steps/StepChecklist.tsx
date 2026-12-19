import { t } from '../../../core/i18n/i18n';
import { findStep, setStepDone } from '../../service/step';
import { NoticeView, useRun } from '../common';
import { usePlan } from '../plan-context';

/**
 * Các bước đã xếp (theo tên) của một nhiệm vụ, mỗi bước một ô tích trỏ tới bước gốc (FR-STEP-30).
 * Tên không còn bước sống thì bỏ qua; không còn tên nào thì không hiện gì.
 */
export function StepChecklist({
  tacticId,
  names,
  label,
}: {
  tacticId: string;
  names: string[];
  label: string;
}) {
  const { ctx } = usePlan();
  const { notice, busy, run } = useRun();
  const steps = names.flatMap((n) => {
    const s = findStep(ctx, tacticId, n);
    return s ? [s] : [];
  });
  if (steps.length === 0) return null;
  return (
    <>
      <ul class="plain steps" aria-label={label}>
        {steps.map((s) => (
          <li key={s.id} class="step-row">
            <label class="step-check">
              <input
                type="checkbox"
                checked={!!s.done}
                disabled={busy}
                aria-label={t('plan.step.toggle', { name: s.name })}
                onChange={() => void run(async () => void (await setStepDone(ctx, s.id, !s.done)))}
              />
            </label>
            <span class="step-main">
              {s.done ? (
                <>
                  <s>{s.name}</s> ✓
                </>
              ) : (
                s.name
              )}
            </span>
          </li>
        ))}
      </ul>
      <NoticeView notice={notice} />
    </>
  );
}
