import { useState } from 'preact/hooks';
import { t, tryT } from '../../../core/i18n/i18n';
import type { Cycle, Goal, Tactic } from '../../model/types';
import { restoreCascade } from '../../service/cascade';
import { settings } from '../../service/context';
import { deleteTactic, setTacticActive } from '../../service/tactic';
import { ChainNav } from '../ChainNav';
import { progressIndex } from '../../service/progress';
import { Link, NoticeView, useRun } from '../common';
import { ProgressTag } from '../ProgressTag';
import { usePlan } from '../plan-context';
import { DAY_KEYS } from '../week/WeekTaskItem';
import { CascadeDelete } from './CascadeDelete';
import { countsText, isReadOnly } from './cycle-util';
import { TacticForm } from './TacticForm';
import { BackBar } from '../BackBar';
import { StepList } from '../steps/StepList';

const PRIORITY = {
  high: 'plan.day.priorityHigh',
  medium: 'plan.day.priorityMedium',
  low: 'plan.day.priorityLow',
} as const;

/** Màn nhiệm vụ 12 tuần: chi tiết, sửa, tạm dừng / tiếp tục, xóa và hoàn tác (FR-TACT-01..02). */
export function TacticScreen({ id }: { id: string }) {
  const { ctx } = usePlan();
  const { notice, run, busy, setNotice } = useRun();
  const [editing, setEditing] = useState(false);
  const [deleted, setDeleted] = useState<{
    name: string;
    goalId: string;
    counts: Record<string, number>;
  } | null>(null);
  const tactic = ctx.store.get<Tactic>('tactics', id);

  if (!tactic) {
    return (
      <section class="tactic">
        <h1>{t('plan.tactic.title')}</h1>
        {deleted ? (
          <div role="status">
            <p>
              {(() => {
                const counts = countsText(deleted.counts, tryT);
                return counts
                  ? t('plan.tactic.deleted', { name: deleted.name, counts })
                  : t('plan.tactic.deletedNone', { name: deleted.name });
              })()}
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await restoreCascade(ctx, 'tactics', id);
                  setDeleted(null);
                  return t('plan.tactic.restored');
                })
              }
            >
              {t('plan.tactic.undo')}
            </button>
          </div>
        ) : (
          <p role="alert">{t('plan.tactic.notFound')}</p>
        )}
        <NoticeView notice={notice} />
        <Link to={deleted ? `/plan/goal/${deleted.goalId}` : '/plan/cycles'}>
          {t('plan.tactic.back')}
        </Link>
      </section>
    );
  }

  const goal = ctx.store.get<Goal>('goals', tactic.goalId);
  const cycle = goal ? ctx.store.get<Cycle>('cycles', goal.cycleId) : undefined;
  const readOnly = cycle ? isReadOnly(cycle) : false;
  const names = settings(ctx).groupNames;
  const days = [...tactic.days].sort().map((d) => t(`plan.settings.days.${DAY_KEYS[d - 1]}`));

  return (
    <section class="tactic">
      <BackBar title={tactic.name} parent={`/plan/goal/${tactic.goalId}`} />
      <section class="card">
        <p class="task-time">
          {goal ? `${t('plan.tactic.group')}: ${names[goal.group]} · ` : ''}
          {t('plan.tactic.weeks', { from: tactic.fromWeek, to: tactic.toWeek })} ·{' '}
          {tactic.active ? t('plan.tactic.active') : t('plan.tactic.pausedState')}
        </p>
        {goal ? (
          <p>
            {t('plan.tactic.goal')}: <Link to={`/plan/goal/${goal.id}`}>{goal.name}</Link>
          </p>
        ) : null}
        {readOnly ? <p role="status">{t('plan.tactic.readOnly')}</p> : null}
        <NoticeView notice={notice} />

        {editing && !readOnly ? (
          <TacticForm
            key={`${tactic.updatedAt}`}
            defaultGoalId={tactic.goalId}
            tactic={tactic}
            onSaved={() => {
              setEditing(false);
              setNotice({ text: t('plan.tactic.saved'), ok: true });
            }}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <div>
            <p>
              <ProgressTag progress={progressIndex(ctx).of('tactics', id)} />
            </p>
            {tactic.desc ? <p>{tactic.desc}</p> : null}
            <ul class="plain">
              <li>
                {t('plan.tactic.kind')}:{' '}
                {tactic.kind === 'habit' ? t('plan.tactic.kindHabit') : t('plan.tactic.kindWeekly')}
              </li>
              <li>
                {t('plan.tactic.priority')}: {t(PRIORITY[tactic.priority])}
              </li>
              {days.length > 0 ? (
                <li>
                  {t('plan.tactic.days')}: {days.join(', ')}
                </li>
              ) : null}
              {tactic.sessions != null ? (
                <li>
                  {t('plan.tactic.sessions')}: {tactic.sessions}
                </li>
              ) : null}
              {tactic.start && tactic.end ? (
                <li class="time-range">
                  {tactic.start}–{tactic.end}
                </li>
              ) : null}
            </ul>
          </div>
        )}

        {readOnly ? null : (
          <div class="field-row">
            {editing ? null : (
              <button type="button" onClick={() => setEditing(true)}>
                {t('plan.tactic.edit')}
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await setTacticActive(ctx, id, !tactic.active);
                })
              }
            >
              {tactic.active ? t('plan.tactic.pause') : t('plan.tactic.resume')}
            </button>
          </div>
        )}
      </section>

      <StepList tacticId={id} readOnly={readOnly} />

      <section class="card">
        <ChainNav table="tactics" id={id} />

        {readOnly ? null : (
          <CascadeDelete
            kind="tactic"
            table="tactics"
            id={id}
            remove={() => deleteTactic(ctx, id)}
            onDeleted={(counts) => setDeleted({ name: tactic.name, goalId: tactic.goalId, counts })}
          />
        )}
      </section>
    </section>
  );
}
