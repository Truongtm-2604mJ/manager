import { useRef, useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import { navigate } from '../../../core/ui/router';
import type { WeekReview } from '../../model/types';
import { settings } from '../../service/context';
import { completeWeekReview, saveWeekReview } from '../../service/review';
import { weekScore } from '../../service/score';
import { errorText } from '../errors';
import { usePlan } from '../plan-context';
import { ScoreBar } from '../ScoreBar';
import { requestPlanWeek } from './PlanWeek';
import { weekLabel } from './WeekScreen';
import { BackBar } from '../BackBar';

type Field = 'good' | 'obstacles' | 'adjust' | 'commit';
const FIELDS: Field[] = ['good', 'obstacles', 'adjust', 'commit'];

/** Tổng kết tuần (FR-REV-03): điểm tuần theo nhóm, bốn ô ghi chú, hoàn tất rồi sang lập kế hoạch tuần sau. */
export function WeekReviewScreen({ cycleId, week }: { cycleId: string; week: number }) {
  const { ctx } = usePlan();
  const names = settings(ctx).groupNames;
  const score = weekScore(ctx, cycleId, week);
  const review = ctx.store.get<WeekReview>('weekReviews', `${cycleId}:${week}`) ?? null;
  const [text, setText] = useState<Record<Field, string>>({
    good: review?.good ?? '',
    obstacles: review?.obstacles ?? '',
    adjust: review?.adjust ?? '',
    commit: review?.commit ?? '',
  });
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const busy = useRef(false);
  const [, setTick] = useState(0);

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
    return run(() => saveWeekReview(ctx, cycleId, week, { [f]: text[f] }));
  };
  const complete = async (): Promise<void> => {
    if (busy.current) return;
    busy.current = true;
    setTick((n) => n + 1);
    let result: Awaited<ReturnType<typeof completeWeekReview>> | undefined;
    const ok = await run(async () => {
      await saveWeekReview(ctx, cycleId, week, text);
      result = await completeWeekReview(ctx, cycleId, week);
    });
    busy.current = false;
    setTick((n) => n + 1);
    if (!ok) return;
    const next = result?.next;
    if (result?.cycleReview) {
      navigate(`/plan/cycle/${result.cycleReview}/review`);
    } else if (next) {
      requestPlanWeek();
      navigate(`/plan/week/${next.cycleId}/${next.week}`);
    } else {
      navigate(`/plan/cycle/${cycleId}`);
    }
  };

  return (
    <section class="week-review">
      <BackBar title={t('plan.week.reviewTitle')} parent={`/plan/week/${cycleId}/${week}`} />
      <p>
        <strong>{weekLabel(week)}</strong>
      </p>
      {error ? (
        <p role="alert">
          {error.message}
          {error.code ? <small> ({error.code})</small> : null}
        </p>
      ) : null}
      <ScoreBar score={score} names={names} week />
      {FIELDS.map((f) => (
        <label key={f} class="field">
          {t(`plan.week.review.${f}`)}
          <textarea
            value={text[f]}
            onInput={(e) => setText({ ...text, [f]: (e.target as HTMLTextAreaElement).value })}
            onBlur={() => void saveField(f)}
          />
        </label>
      ))}
      <button type="button" class="primary" disabled={busy.current} onClick={() => void complete()}>
        {t('plan.review.complete')}
      </button>
      {review?.doneAt ? <p role="status">{t('plan.review.done')}</p> : null}
      <a
        href={`#/plan/week/${cycleId}/${week}`}
        class="quick-link"
        onClick={(e) => {
          e.preventDefault();
          navigate(`/plan/week/${cycleId}/${week}`);
        }}
      >
        {t('plan.week.backToWeek')}
      </a>
    </section>
  );
}
