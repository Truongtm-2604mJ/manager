import { useState } from 'preact/hooks';
import { t } from '../../core/i18n/i18n';
import { navigate } from '../../core/ui/router';
import { addDays, type Ymd } from '../../core/util/date';
import type { Percent, WeekTask } from '../model/types';
import { settings } from '../service/context';
import { rateDayTask } from '../service/day';
import { completeDayReview, dayReviewView, saveDayReview } from '../service/review';
import { Link } from './common';
import { errorText } from './errors';
import { usePlan } from './plan-context';
import { RatingControl } from './RatingControl';
import { ScoreBar } from './ScoreBar';
import { dayTaskName } from './TaskSheet';
import { BackBar } from './BackBar';

type Field = 'gratitude' | 'oneSentence' | 'notes';
const FIELDS: Field[] = ['gratitude', 'oneSentence', 'notes'];

export function DayReviewScreen({ date }: { date: Ymd }) {
  const { ctx } = usePlan();
  const { unrated, score, review } = dayReviewView(ctx, date);
  const names = settings(ctx).groupNames;
  const [text, setText] = useState<Record<Field, string>>({
    gratitude: review?.gratitude ?? '',
    oneSentence: review?.oneSentence ?? '',
    notes: review?.notes ?? '',
  });
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<unknown>): Promise<void> => {
    try {
      await fn();
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
  };

  const rate = (id: string, p: Percent): Promise<void> => run(() => rateDayTask(ctx, id, p));
  const saveField = (f: Field): Promise<void> => {
    if ((review?.[f] ?? '') === text[f]) return Promise.resolve();
    return run(() => saveDayReview(ctx, date, { [f]: text[f] }));
  };
  const complete = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    await run(async () => {
      await saveDayReview(ctx, date, text);
      await completeDayReview(ctx, date);
    });
    setBusy(false);
  };

  return (
    <section class="day-review">
      <BackBar title={t('plan.today.reviewDay')} parent="/plan/today" />
      {error ? (
        <p role="alert">
          {error.message}
          {error.code ? <small> ({error.code})</small> : null}
        </p>
      ) : null}
      <ScoreBar score={score} names={names} />
      <h2>{t('plan.review.unrated')}</h2>
      {unrated.length === 0 ? (
        <p>{t('plan.review.allRated')}</p>
      ) : (
        <ul class="timeline">
          {unrated.map((task) => {
            const name = dayTaskName(task, ctx.store.get<WeekTask>('weekTasks', task.weekTaskId));
            return (
              <li key={task.id} class="task-row">
                <span class="task-time time-range">
                  {task.start}–{task.end}
                </span>
                <span class="task-name">{name}</span>
                <RatingControl value={null} label={name} onRate={(p) => void rate(task.id, p)} />
              </li>
            );
          })}
        </ul>
      )}
      {FIELDS.map((f) => (
        <label key={f} class="field">
          {t(`plan.review.${f}`)}
          <textarea
            value={text[f]}
            onInput={(e) => setText({ ...text, [f]: (e.target as HTMLTextAreaElement).value })}
            onBlur={() => void saveField(f)}
          />
        </label>
      ))}
      <button type="button" disabled={busy} onClick={() => void complete()}>
        {t('plan.review.complete')}
      </button>
      {review?.doneAt ? <p role="status">{t('plan.review.done')}</p> : null}
      <a
        href={`#/plan/day/${addDays(date, 1)}/plan`}
        class="quick-link"
        onClick={(e) => {
          e.preventDefault();
          navigate(`/plan/day/${addDays(date, 1)}/plan`);
        }}
      >
        {t('plan.today.planTomorrow')}
      </a>
      <Link to={`/plan/diary/${date}`}>{t('plan.review.writeDiary')}</Link>
    </section>
  );
}
