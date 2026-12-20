import { useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import type { Area, Cycle, Goal, LongGoal } from '../../model/types';
import { longGoalTime } from '../../service/time-spent';
import type { GoalTreeNode } from '../../service/life';
import type { ProgressIndex } from '../../service/progress';
import { Link } from '../common';
import { ProgressTag } from '../ProgressTag';
import { EditButton } from '../GoalView';
import { Meter } from '../Meter';
import { usePlan } from '../plan-context';
import { useToday } from '../use-today';
import { LongGoalForm } from './LongGoalForm';
import { PlanCycleGoal } from './PlanCycleGoal';

const STATUS_KEY = {
  active: 'plan.longgoal.statusActive',
  achieved: 'plan.longgoal.statusAchieved',
  dropped: 'plan.longgoal.statusDropped',
} as const;

/** Một mục tiêu 12 tuần: liên kết, chu kỳ chứa nó (kể cả chu kỳ đã đóng) và nhãn tiến độ. */
export function GoalItem({ goal, prog }: { goal: Goal; prog: ProgressIndex }) {
  const { ctx } = usePlan();
  const cycle = ctx.store.get<Cycle>('cycles', goal.cycleId);
  return (
    <li class="flat-row">
      <Link to={`/plan/goal/${goal.id}`}>{goal.name}</Link>
      <small class="meta">
        <ProgressTag progress={prog.of('goals', goal.id)} />{' '}
        {cycle ? t('plan.life.cycleOf', { name: cycle.name }) : '—'}
      </small>
    </li>
  );
}

/** Thời gian đã qua đặt trên tiến độ để thấy ngay đang nhanh hay chậm; "cả đời" không có thanh thời gian. */
export function LongGoalMeters({ longGoal, prog }: { longGoal: LongGoal; prog: ProgressIndex }) {
  const { ctx } = usePlan();
  const time = longGoalTime(ctx, longGoal, useToday(ctx.now));
  return (
    <div class="meters">
      {time === null ? null : <Meter label={t('plan.meter.time')} percent={time} tone="time" />}
      <Meter label={t('plan.meter.progress')} percent={prog.of('longGoals', longGoal.id).value} />
    </div>
  );
}

function Node({ node, prog, root }: { node: GoalTreeNode; prog: ProgressIndex; root: boolean }) {
  const { ctx } = usePlan();
  const [editing, setEditing] = useState(false);
  const { longGoal } = node;
  // Gốc của cây trong mặt mình nhưng có cha: cha ở mặt khác (hoặc mặt đã mất), ghi rõ để biết nó phục vụ gì.
  const parent =
    root && longGoal.parentId ? ctx.store.get<LongGoal>('longGoals', longGoal.parentId) : undefined;
  const parentArea = parent ? ctx.store.get<Area>('areas', parent.areaId) : undefined;
  return (
    <li class="flat-row mid-goal">
      <div class="mid-goal-head">
        <Link to={`/plan/longgoal/${longGoal.id}`}>{longGoal.name}</Link>
        <EditButton
          label={t('plan.life.editGoal', { name: longGoal.name })}
          expanded={editing}
          onClick={() => setEditing((v) => !v)}
        />
      </div>
      {editing ? (
        <div class="nested-form">
          <LongGoalForm
            key={longGoal.updatedAt}
            longGoal={longGoal}
            onSaved={() => setEditing(false)}
            onCancel={() => setEditing(false)}
          />
        </div>
      ) : null}
      <small class="meta">
        {[
          node.milestone?.name ?? '',
          longGoal.status === 'active' ? '' : t(STATUS_KEY[longGoal.status]),
          parent
            ? t('plan.life.under', {
                parent: parentArea ? `${parent.name} (${parentArea.name})` : parent.name,
              })
            : '',
        ]
          .filter(Boolean)
          .join(' · ')}
      </small>
      {longGoal.why ? (
        <p class="why">
          {t('plan.longgoal.why')}: {longGoal.why}
        </p>
      ) : null}
      <LongGoalMeters longGoal={longGoal} prog={prog} />
      {node.goals.length > 0 || node.children.length > 0 ? (
        <ul class="plain tree">
          {node.goals.map((g) => (
            <GoalItem key={g.id} goal={g} prog={prog} />
          ))}
          {node.children.map((c) => (
            <Node key={c.longGoal.id} node={c} prog={prog} root={false} />
          ))}
        </ul>
      ) : null}
      {longGoal.status === 'active' ? <PlanCycleGoal longGoal={longGoal} /> : null}
    </li>
  );
}

/** Cây kế hoạch của một mặt, mốc dài nhất trước; mỗi kế hoạch kèm mục tiêu 12 tuần qua mọi chu kỳ (FR-LIFE-05). */
export function PlanTree({ nodes, prog }: { nodes: GoalTreeNode[]; prog: ProgressIndex }) {
  return (
    <ul class="plain tree goal-tree">
      {nodes.map((n) => (
        <Node key={n.longGoal.id} node={n} prog={prog} root />
      ))}
    </ul>
  );
}
