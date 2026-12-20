import { useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import { navigate } from '../../../core/ui/router';
import type { Cycle, Goal, LongGoal, Tactic } from '../../model/types';
import { settings } from '../../service/context';
import { progressIndex, type ProgressIndex } from '../../service/progress';
import { canAddInCycle } from '../add-rules';
import { IconButton, Link } from '../common';
import { ExpandRow } from '../ExpandRow';
import { GroupFrames } from '../GroupFrames';
import { usePlan } from '../plan-context';
import { ProgressTag } from '../ProgressTag';
import { Rationale } from '../Rationale';
import { GoalForm } from './GoalForm';
import { TacticForm } from './TacticForm';

function GoalCard({ goal, prog, canAdd }: { goal: Goal; prog: ProgressIndex; canAdd: boolean }) {
  const { ctx } = usePlan();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const parent = goal.longGoalId
    ? ctx.store.get<LongGoal>('longGoals', goal.longGoalId)
    : undefined;
  const tactics = ctx.store.all<Tactic>('tactics').filter((x) => x.goalId === goal.id);
  return (
    <li class="goal-card">
      <ExpandRow name={goal.name} open={open} onToggle={() => setOpen(!open)}>
        <ProgressTag progress={prog.of('goals', goal.id)} />
      </ExpandRow>
      {open ? (
        <div class="expand-body">
          <Rationale
            name={parent?.name}
            sub={goal.why || parent?.why}
            path={parent ? `/plan/life/${parent.id}` : undefined}
          />
          {goal.target == null ? null : (
            <p>
              {goal.metric || t('plan.longgoal.metric')}:{' '}
              <strong>
                {goal.current ?? '—'} / {goal.target} {goal.unit}
              </strong>
            </p>
          )}
          <h5>{t('plan.goal.tactics')}</h5>
          {tactics.length === 0 ? (
            <p class="task-time">{t('plan.goal.noTactics')}</p>
          ) : (
            <ul class="plain tactic-lines">
              {tactics.map((x) => (
                <li key={x.id}>
                  <Link to={`/plan/tactic/${x.id}`}>{x.name}</Link>
                  <ProgressTag progress={prog.of('tactics', x.id)} />
                </li>
              ))}
            </ul>
          )}
          {adding && canAdd ? (
            <TacticForm
              defaultGoalId={goal.id}
              onSaved={(saved) => {
                setAdding(false);
                navigate(`/plan/tactic/${saved.id}`);
              }}
              onCancel={() => setAdding(false)}
            />
          ) : (
            <div class="expand-actions">
              {canAdd ? (
                <button
                  type="button"
                  aria-label={t('plan.goal.addTacticFor', { goal: goal.name })}
                  onClick={() => setAdding(true)}
                >
                  {t('plan.goal.addTactic')}
                </button>
              ) : null}
              <Link to={`/plan/goal/${goal.id}`}>{t('plan.goal.open')}</Link>
            </div>
          )}
        </div>
      ) : null}
    </li>
  );
}

/** Mục tiêu của một chu kỳ: một dấu ＋ duy nhất, mỗi mục tiêu một hàng gọn, bấm vào mới hiện chi tiết (FR-GOAL-07). */
export function CycleGoals({ cycle, level }: { cycle: Cycle; level: 2 | 4 }) {
  const { ctx } = usePlan();
  const [adding, setAdding] = useState(false);
  const prog = progressIndex(ctx);
  const canAdd = canAddInCycle(cycle);
  const goals = ctx.store.all<Goal>('goals').filter((g) => g.cycleId === cycle.id);
  const H = `h${level}` as 'h2' | 'h4';
  return (
    <section class="cycle-goals" aria-label={t('plan.cycle.goals')}>
      <div class="heading-row group-head">
        <H>{t('plan.cycle.goals')}</H>
        {canAdd && !adding ? (
          <IconButton
            icon="＋"
            tone="add"
            label={t('plan.goal.add')}
            onClick={() => setAdding(true)}
          />
        ) : null}
      </div>
      {adding && canAdd ? (
        <GoalForm
          cycleId={cycle.id}
          group="work"
          onSaved={() => setAdding(false)}
          onCancel={() => setAdding(false)}
        />
      ) : null}
      {goals.length === 0 ? (
        <p class="task-time">{t('plan.cycle.noGoals')}</p>
      ) : (
        <GroupFrames
          items={goals}
          names={settings(ctx).groupNames}
          level={level === 2 ? 3 : 4}
          render={(g) => <GoalCard key={g.id} goal={g} prog={prog} canAdd={canAdd} />}
        />
      )}
    </section>
  );
}
