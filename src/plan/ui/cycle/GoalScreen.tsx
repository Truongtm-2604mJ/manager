import { useState } from 'preact/hooks';
import { t, tryT } from '../../../core/i18n/i18n';
import { navigate } from '../../../core/ui/router';
import type { Cycle, Goal, LongGoal, Tactic } from '../../model/types';
import { restoreCascade } from '../../service/cascade';
import { settings } from '../../service/context';
import {
  deleteGoal,
  goalProgress,
  relinkGoal,
  setGoalAchieved,
  setGoalCurrent,
} from '../../service/goal';
import { progressIndex } from '../../service/progress';
import { ChainNav } from '../ChainNav';
import { IconButton, Link, NoticeView, useRun } from '../common';
import { canAddInCycle } from '../add-rules';
import { usePlan } from '../plan-context';
import { PlanOptions } from '../PlanOptions';
import { ProgressTag } from '../ProgressTag';
import { Chips, EditButton, GoalNotes, MetricHero, Why } from '../GoalView';
import { parseNum, showNum } from '../parse-num';
import { CascadeDelete } from './CascadeDelete';
import { countsText, isReadOnly } from './cycle-util';
import { GoalForm } from './GoalForm';
import { TacticForm } from './TacticForm';
import { BackBar } from '../BackBar';

/** Thanh tiến độ: chữ phần trăm (hoặc —) đi kèm, không dựa vào màu. */
export function ProgressBar({ goal }: { goal: Goal }) {
  const p = goalProgress(goal);
  const percent = p === null ? null : Math.round(p * 100);
  const text =
    percent === null ? t('plan.goal.progressNone') : t('plan.goal.progressPercent', { percent });
  return (
    <div>
      <span class="cap-text">
        {t('plan.goal.progress')}: {text}
      </span>
      <span
        class="cap"
        role="meter"
        aria-label={t('plan.goal.progressLabel')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent ?? undefined}
        aria-valuetext={text}
      >
        <span class="cap-fill" style={{ width: `${percent ?? 0}%` }} />
      </span>
    </div>
  );
}

/** Cập nhật giá trị hiện tại (FR-GOAL-03). */
export function CurrentUpdate({
  current,
  onSave,
}: {
  current: number | null;
  onSave(v: number | null): Promise<unknown>;
}) {
  const { notice, run, busy } = useRun();
  const [value, setValue] = useState(showNum(current));
  const [bad, setBad] = useState(false);
  return (
    <div>
      <div class="field-row">
        <label class="field">
          {t('plan.goal.updateCurrent')}
          <input
            type="text"
            inputMode="decimal"
            value={value}
            onInput={(e) => {
              setValue((e.target as HTMLInputElement).value);
              setBad(false);
            }}
          />
        </label>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            const v = parseNum(value);
            if (v === undefined) {
              setBad(true);
              return;
            }
            void run(async () => {
              await onSave(v);
              return t('plan.goal.updated');
            });
          }}
        >
          {t('plan.goal.update')}
        </button>
      </div>
      {bad ? <p role="alert">{t('plan.goal.badNumber')}</p> : null}
      <NoticeView notice={notice} />
    </div>
  );
}

/** Gắn lại cha dài hạn: cho phép cả khi chu kỳ đã kết thúc (FR-GOAL-06). */
function Relink({ goal }: { goal: Goal }) {
  const { ctx } = usePlan();
  const { notice, run, busy } = useRun();
  const [parent, setParent] = useState(
    goal.longGoalId && ctx.store.get<LongGoal>('longGoals', goal.longGoalId) ? goal.longGoalId : '',
  );
  return (
    <div>
      <div class="field-row">
        <label class="field">
          {t('plan.goal.relink')}
          <select value={parent} onChange={(e) => setParent((e.target as HTMLSelectElement).value)}>
            <option value="">{t('plan.goal.parentNone')}</option>
            <PlanOptions />
          </select>
        </label>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              await relinkGoal(ctx, goal.id, parent || null);
              return t('plan.goal.relinked');
            })
          }
        >
          {t('plan.goal.relinkSave')}
        </button>
      </div>
      <NoticeView notice={notice} />
    </div>
  );
}

/** Màn mục tiêu 12 tuần: tiến độ, giá trị hiện tại, đã đạt, gắn lại cha, nhiệm vụ con, xóa và hoàn tác (FR-GOAL-01..06). */
export function GoalScreen({ id }: { id: string }) {
  const { ctx } = usePlan();
  const { notice, run, busy, setNotice } = useRun();
  const [editing, setEditing] = useState(false);
  const [addingTactic, setAddingTactic] = useState(false);
  const [deleted, setDeleted] = useState<{
    name: string;
    cycleId: string;
    counts: Record<string, number>;
  } | null>(null);
  const goal = ctx.store.get<Goal>('goals', id);

  if (!goal) {
    return (
      <section class="goal">
        <h1>{t('plan.goal.title')}</h1>
        {deleted ? (
          <div role="status">
            <p>
              {(() => {
                const counts = countsText(deleted.counts, tryT);
                return counts
                  ? t('plan.goal.deleted', { name: deleted.name, counts })
                  : t('plan.goal.deletedNone', { name: deleted.name });
              })()}
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await restoreCascade(ctx, 'goals', id);
                  setDeleted(null);
                  return t('plan.goal.restored');
                })
              }
            >
              {t('plan.goal.undo')}
            </button>
          </div>
        ) : (
          <p role="alert">{t('plan.goal.notFound')}</p>
        )}
        <NoticeView notice={notice} />
        <Link to={deleted ? `/plan/cycle/${deleted.cycleId}` : '/plan/cycles'}>
          {t('plan.goal.back')}
        </Link>
      </section>
    );
  }

  const cycle = ctx.store.get<Cycle>('cycles', goal.cycleId);
  const readOnly = cycle ? isReadOnly(cycle) : false;
  const canAdd = cycle ? canAddInCycle(cycle) : true;
  const names = settings(ctx).groupNames;
  const parent = goal.longGoalId
    ? ctx.store.get<LongGoal>('longGoals', goal.longGoalId)
    : undefined;
  const tactics = ctx.store.all<Tactic>('tactics').filter((x) => x.goalId === id);
  const prog = progressIndex(ctx);
  const { start, current, target, unit } = goal;

  return (
    <section class="goal">
      <BackBar title={goal.name} parent={`/plan/cycle/${goal.cycleId}`}>
        {readOnly ? null : (
          <EditButton
            label={t('plan.goal.edit')}
            expanded={editing}
            onClick={() => setEditing((v) => !v)}
          />
        )}
      </BackBar>
      <NoticeView notice={notice} />
      {editing && !readOnly ? (
        <section class="card">
          <h2>{t('plan.goal.edit')}</h2>
          <GoalForm
            key={`${goal.updatedAt}`}
            cycleId={goal.cycleId}
            group={goal.group}
            goal={goal}
            onSaved={() => {
              setEditing(false);
              setNotice({ text: t('plan.goal.saved'), ok: true });
            }}
            onCancel={() => setEditing(false)}
          />
        </section>
      ) : (
        <section class="card goal-view">
          <Chips>
            <span class="chip area">{names[goal.group]}</span>
            {cycle ? <Link to={`/plan/cycle/${cycle.id}`}>{cycle.name}</Link> : null}
            <ProgressTag progress={prog.of('goals', id)} />
          </Chips>
          {readOnly ? <p role="status">{t('plan.goal.readOnly')}</p> : null}
          <Why text={goal.why} />
          <p>
            {t('plan.goal.parent')}:{' '}
            {parent ? (
              <Link to={`/plan/longgoal/${parent.id}`}>{parent.name}</Link>
            ) : (
              <strong>{t('plan.goal.parentNone')}</strong>
            )}
          </p>
          <MetricHero
            name={goal.metric || t('plan.goal.progress')}
            from={start}
            now={current}
            to={target}
            unit={unit}
          >
            {readOnly ? null : (
              <CurrentUpdate
                key={`${goal.current}`}
                current={goal.current}
                onSave={(v) => setGoalCurrent(ctx, id, v)}
              />
            )}
          </MetricHero>
          <ProgressBar goal={goal} />
          <GoalNotes goal={goal} />
          {readOnly ? (
            goal.achieved ? (
              <p role="status">{t('plan.goal.achieved')}</p>
            ) : null
          ) : (
            <label class="check-row">
              <input
                type="checkbox"
                checked={goal.achieved}
                disabled={busy}
                onChange={(e) => {
                  const on = e.currentTarget.checked;
                  void run(async () => {
                    await setGoalAchieved(ctx, id, on);
                  });
                }}
              />
              {t('plan.goal.achieved')}
            </label>
          )}
          <details class="more-fields">
            <summary>{t('plan.goalView.relink')}</summary>
            <Relink key={goal.longGoalId ?? ''} goal={goal} />
          </details>
        </section>
      )}

      <section class="card">
        <h2>{t('plan.goal.tactics')}</h2>
        {tactics.length === 0 ? (
          <p class="task-time">{t('plan.goal.noTactics')}</p>
        ) : (
          <ul class="plain">
            {tactics.map((x) => (
              <li key={x.id}>
                <div class="row-main">
                  <Link to={`/plan/tactic/${x.id}`}>
                    {x.active ? x.name : `${x.name} ${t('plan.goal.paused')}`}
                  </Link>
                </div>
                <p class="meta row-meta">
                  <ProgressTag progress={prog.of('tactics', x.id)} />
                </p>
              </li>
            ))}
          </ul>
        )}
        {!canAdd ? null : addingTactic ? (
          <TacticForm
            defaultGoalId={id}
            onSaved={(saved) => {
              setAddingTactic(false);
              navigate(`/plan/tactic/${saved.id}`);
            }}
            onCancel={() => setAddingTactic(false)}
          />
        ) : (
          <IconButton
            icon="＋"
            tone="add"
            label={t('plan.goal.addTacticFor', { goal: goal.name })}
            onClick={() => setAddingTactic(true)}
          />
        )}
      </section>

      <section class="card">
        <ChainNav table="goals" id={id} />

        {readOnly ? null : (
          <CascadeDelete
            kind="goal"
            table="goals"
            id={id}
            remove={() => deleteGoal(ctx, id)}
            onDeleted={(counts) => setDeleted({ name: goal.name, cycleId: goal.cycleId, counts })}
          />
        )}
      </section>
    </section>
  );
}
