import { useState } from 'preact/hooks';
import { t, tryT } from '../../core/i18n/i18n';
import type { Ymd } from '../../core/util/date';
import type { Hm } from '../../core/util/time';
import type { DayTask, Goal, Percent, Tactic, WeekTask } from '../model/types';
import { deleteDayTask, moveDayTask, rateDayTask, saveDayTask } from '../service/day';
import { errorText } from './errors';
import { usePlan } from './plan-context';
import { RatingControl } from './RatingControl';

/** Tên việc ngày: tên riêng, nếu trống thì tên việc tuần. */
export function dayTaskName(task: DayTask, weekTask: WeekTask | undefined): string {
  return task.name || weekTask?.name || t('plan.today.untitled');
}

/** Chi tiết một việc ngày, hiện như tấm phủ trong trang (không phải route). */
export function TaskSheet({ id, onClose }: { id: string; onClose(): void }) {
  const { ctx } = usePlan();
  const task = ctx.store.get<DayTask>('dayTasks', id);
  const [comment, setComment] = useState<string | null>(null);
  const [start, setStart] = useState<string | null>(null);
  const [end, setEnd] = useState<string | null>(null);
  const [moveTo, setMoveTo] = useState<string>(task?.date ?? '');
  const [confirming, setConfirming] = useState(false);
  const [msg, setMsg] = useState<{ text: string; code?: string; ok?: boolean }[]>([]);
  if (!task) return null;

  const weekTask = ctx.store.get<WeekTask>('weekTasks', task.weekTaskId);
  const tactic = weekTask ? ctx.store.get<Tactic>('tactics', weekTask.tacticId) : undefined;
  const goal = tactic ? ctx.store.get<Goal>('goals', tactic.goalId) : undefined;
  const name = dayTaskName(task, weekTask);
  const chain = [
    [t('plan.task.chainWeekTask'), weekTask?.name],
    [t('plan.task.chainTactic'), tactic?.name],
    [t('plan.task.chainGoal'), goal?.name],
  ].filter((c): c is [string, string] => !!c[1]);

  const fail = (e: unknown): void => {
    const { message, code } = errorText(e);
    setMsg([{ text: message, code }]);
  };
  const run = async (action: () => Promise<void>): Promise<void> => {
    try {
      await action();
    } catch (e) {
      fail(e);
    }
  };

  const rate = (p: Percent): Promise<void> =>
    run(async () => {
      await rateDayTask(ctx, id, p, comment ?? undefined);
      setMsg([{ text: t('plan.task.saved'), ok: true }]);
    });
  const save = (): Promise<void> =>
    run(async () => {
      const { warnings } = await saveDayTask(ctx, {
        id,
        weekTaskId: task.weekTaskId,
        date: task.date,
        start: (start ?? task.start) as Hm,
        end: (end ?? task.end) as Hm,
        feedback: comment ?? task.feedback,
      });
      setMsg([
        { text: t('plan.task.saved'), ok: true },
        ...warnings.map((w) => ({ text: tryT(`plan.task.warn.${w.split('.').pop()}`) ?? w })),
      ]);
    });
  const move = (): Promise<void> =>
    run(async () => {
      await moveDayTask(ctx, id, moveTo as Ymd);
      onClose();
    });
  const remove = (): Promise<void> =>
    run(async () => {
      await deleteDayTask(ctx, id);
      onClose();
    });

  return (
    <div class="sheet-backdrop">
      <div class="sheet" role="dialog" aria-modal="true" aria-label={name}>
        <header class="sheet-head">
          <h2>{name}</h2>
          <button type="button" onClick={onClose}>
            {t('plan.task.close')}
          </button>
        </header>
        {task.desc ? (
          <p>
            <strong>{t('plan.task.desc')}:</strong> {task.desc}
          </p>
        ) : null}
        {chain.length > 0 ? (
          <dl class="chain" aria-label={t('plan.task.chain')}>
            {chain.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        <RatingControl value={task.percent ?? null} onRate={rate} label={name} />
        <label class="field">
          {t('plan.task.comment')}
          <textarea
            value={comment ?? task.feedback}
            onInput={(e) => setComment((e.target as HTMLTextAreaElement).value)}
          />
        </label>
        <div class="field-row">
          <label class="field">
            {t('plan.task.start')}
            <input
              type="time"
              value={start ?? task.start}
              onInput={(e) => setStart((e.target as HTMLInputElement).value)}
            />
          </label>
          <label class="field">
            {t('plan.task.end')}
            <input
              type="time"
              value={end ?? task.end}
              onInput={(e) => setEnd((e.target as HTMLInputElement).value)}
            />
          </label>
          <button type="button" onClick={save}>
            {t('plan.task.save')}
          </button>
        </div>
        {task.percent !== 100 ? (
          <div class="field-row">
            <label class="field">
              {t('plan.task.moveTo')}
              <input
                type="date"
                value={moveTo}
                onInput={(e) => setMoveTo((e.target as HTMLInputElement).value)}
              />
            </label>
            <button type="button" onClick={move}>
              {t('plan.task.move')}
            </button>
          </div>
        ) : null}
        {confirming ? (
          <div class="field-row">
            <button type="button" class="danger" onClick={remove}>
              {t('plan.task.confirmDelete')}
            </button>
            <button type="button" onClick={() => setConfirming(false)}>
              {t('plan.task.cancel')}
            </button>
          </div>
        ) : (
          <button type="button" class="danger" onClick={() => setConfirming(true)}>
            {t('plan.task.delete')}
          </button>
        )}
        {msg.map((m) => (
          <p key={m.text} role={m.ok ? 'status' : 'alert'}>
            {m.text}
            {m.code ? <small> ({m.code})</small> : null}
          </p>
        ))}
      </div>
    </div>
  );
}
