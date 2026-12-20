import { t } from '../../../core/i18n/i18n';
import type { Area, Cycle, Goal, LongGoal } from '../../model/types';
import type { GoalTreeNode } from '../../service/life';
import type { ProgressIndex } from '../../service/progress';
import { Link } from '../common';
import { ProgressTag } from '../ProgressTag';
import { usePlan } from '../plan-context';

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

function Node({ node, prog, root }: { node: GoalTreeNode; prog: ProgressIndex; root: boolean }) {
  const { ctx } = usePlan();
  const { longGoal } = node;
  // Gốc của cây trong mặt mình nhưng có cha: cha ở mặt khác (hoặc mặt đã mất), ghi rõ để biết nó phục vụ gì.
  const parent =
    root && longGoal.parentId ? ctx.store.get<LongGoal>('longGoals', longGoal.parentId) : undefined;
  const parentArea = parent ? ctx.store.get<Area>('areas', parent.areaId) : undefined;
  return (
    <li class="flat-row">
      <Link to={`/plan/longgoal/${longGoal.id}`}>{longGoal.name}</Link>
      <small class="meta">
        <ProgressTag progress={prog.of('longGoals', longGoal.id)} />{' '}
        {[
          node.milestone ? t('plan.life.milestoneOf', { name: node.milestone.name }) : '',
          t(STATUS_KEY[longGoal.status]),
          parent
            ? t('plan.life.under', {
                parent: parentArea ? `${parent.name} (${parentArea.name})` : parent.name,
              })
            : '',
        ]
          .filter(Boolean)
          .join(' · ')}
      </small>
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
