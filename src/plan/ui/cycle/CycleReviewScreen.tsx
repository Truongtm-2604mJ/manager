import { useRef, useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import { navigate } from '../../../core/ui/router';
import type { Cycle, Group } from '../../model/types';
import { settings } from '../../service/context';
import { cycleEnd, suggestStart } from '../../service/cycle';
import { completeCycleReview, cycleReviewView, saveCycleReview } from '../../service/review';
import { GROUPS } from '../../service/score';
import { errorText } from '../errors';
import { Link } from '../common';
import { usePlan } from '../plan-context';
import { useToday } from '../use-today';
import { fmtDate, isReadOnly, newCycleRequest, SHORT } from './cycle-util';

type Field = 'lessons' | 'carryOver';

/** Thanh phần trăm 0–100 kèm chữ; `null` hiện "—" (không dựa vào màu). */
function Bar({ label, value }: { label: string; value: number | null }) {
  const percent = value === null ? null : Math.round(value);
  const text =
    percent === null ? t('plan.cycle.none') : t('plan.goal.progressPercent', { percent });
  return (
    <span
      class="cap"
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent ?? undefined}
      aria-valuetext={text}
    >
      <span class="cap-fill" style={{ width: `${Math.min(100, Math.max(0, percent ?? 0))}%` }} />
    </span>
  );
}

/** Tổng kết chu kỳ (FR-REV-04): điểm trung bình theo nhóm, kết quả mục tiêu, hai ô ghi chú, hoàn tất thì đóng chu kỳ. */
export function CycleReviewScreen({ id }: { id: string }) {
  const { ctx } = usePlan();
  const today = useToday(ctx.now);
  const cycle = ctx.store.get<Cycle>('cycles', id);
  const names = settings(ctx).groupNames;
  const view = cycle ? cycleReviewView(ctx, id) : null;
  const review = view?.review ?? null;
  const [text, setText] = useState<Record<Field, string>>({
    lessons: review?.lessons ?? '',
    carryOver: review?.carryOver ?? '',
  });
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const busy = useRef(false);
  const [, setTick] = useState(0);

  if (!cycle || !view) {
    return (
      <section class="cycle-review">
        <h1>{t('plan.cycle.reviewTitle')}</h1>
        <p role="alert">{t('plan.cycle.notFound')}</p>
        <Link to="/plan/cycles">{t('plan.cycle.back')}</Link>
      </section>
    );
  }

  const done = review?.doneAt != null;
  const readOnly = isReadOnly(cycle);
  const end = cycleEnd(cycle);
  const early = !readOnly && !done && today < end;

  const run = async (fn: () => Promise<unknown>): Promise<boolean> => {
    try {
      await fn();
      setError(null);
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    }
  };
  const saveField = (f: Field): Promise<boolean> => {
    if ((review?.[f] ?? '') === text[f]) return Promise.resolve(true);
    return run(() => saveCycleReview(ctx, id, { [f]: text[f] }));
  };
  const complete = async (): Promise<void> => {
    if (busy.current) return;
    busy.current = true;
    setTick((n) => n + 1);
    await run(async () => {
      await saveCycleReview(ctx, id, text);
      await completeCycleReview(ctx, id);
    });
    busy.current = false;
    setTick((n) => n + 1);
  };
  const createNew = (): void => {
    newCycleRequest.value = suggestStart(ctx);
    navigate('/plan/cycles');
  };

  const head = (
    <>
      <h1>{t('plan.cycle.reviewTitle')}</h1>
      <p>
        <strong>{cycle.name}</strong>
      </p>
    </>
  );

  if (early) {
    return (
      <section class="cycle-review">
        {head}
        <p role="status">{t('plan.cycle.reviewTooEarly', { date: fmtDate(end, SHORT) })}</p>
        <Link to={`/plan/cycle/${id}`}>{t('plan.cycle.reviewBack')}</Link>
      </section>
    );
  }

  const fields: Field[] = ['lessons', 'carryOver'];
  const labels: Record<Field, string> = {
    lessons: t('plan.cycle.reviewLessons'),
    carryOver: t('plan.cycle.reviewCarryOver'),
  };

  return (
    <section class="cycle-review">
      {head}
      {error ? (
        <p role="alert">
          {error.message}
          {error.code ? <small> ({error.code})</small> : null}
        </p>
      ) : null}
      {done ? (
        <p role="status">{readOnly ? t('plan.cycle.reviewEnded') : t('plan.review.done')}</p>
      ) : null}
      {readOnly && !done ? <p role="status">{t('plan.cycle.reviewClosedNote')}</p> : null}

      <h2>{t('plan.cycle.reviewScore')}</h2>
      <ul class="plain">
        {GROUPS.map((g: Group) => {
          const s = view.score[g];
          const avg = s.average === null ? null : Math.round(s.average);
          return (
            <li key={g}>
              <span class="cap-text">
                {t('plan.cycle.reviewGroup', {
                  name: names[g],
                  average: avg === null ? t('plan.cycle.none') : `${avg}%`,
                  weeks: s.weeksPassed,
                })}
              </span>
              <Bar label={names[g]} value={s.average} />
            </li>
          );
        })}
      </ul>

      <h2>{t('plan.cycle.reviewGoals')}</h2>
      {view.goals.length === 0 ? <p class="task-time">{t('plan.cycle.reviewNoGoals')}</p> : null}
      <ul class="plain">
        {view.goals.map(({ goal, progress }) => {
          const value = progress === null ? null : progress * 100;
          const shown =
            value === null
              ? t('plan.goal.progressNone')
              : t('plan.goal.progressPercent', { percent: Math.round(value) });
          return (
            <li key={goal.id}>
              <span class="cap-text">
                {goal.name} · {shown}
              </span>
              <Bar label={goal.name} value={value} />
            </li>
          );
        })}
      </ul>

      {fields.map((f) => (
        <label key={f} class="field">
          {labels[f]}
          <textarea
            value={text[f]}
            readOnly={readOnly}
            onInput={(e) => setText({ ...text, [f]: (e.target as HTMLTextAreaElement).value })}
            onBlur={() => {
              if (!readOnly) void saveField(f);
            }}
          />
        </label>
      ))}

      {readOnly || done ? null : (
        <button
          type="button"
          class="primary"
          disabled={busy.current}
          onClick={() => void complete()}
        >
          {t('plan.review.complete')}
        </button>
      )}
      {done && readOnly ? (
        <button type="button" class="primary" onClick={createNew}>
          {t('plan.cycle.reviewCreateNew')}
        </button>
      ) : null}
      <Link to={`/plan/cycle/${id}`}>{t('plan.cycle.reviewBack')}</Link>
    </section>
  );
}
