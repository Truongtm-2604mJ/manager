import { t } from '../../../core/i18n/i18n';
import type { Area, Cycle, Goal, Group } from '../../model/types';
import { settings } from '../../service/context';
import { goalProgress } from '../../service/goal';
import { goalTree, unlinkedGoals, type GoalTreeNode } from '../../service/life';
import { GROUPS } from '../../service/score';
import { progressIndex, type ProgressIndex } from '../../service/progress';
import { Link } from '../common';
import { ProgressTag } from '../ProgressTag';
import { usePlan } from '../plan-context';

const STATUS_KEY = {
  active: 'plan.longgoal.statusActive',
  achieved: 'plan.longgoal.statusAchieved',
  dropped: 'plan.longgoal.statusDropped',
} as const;

/** Một mục tiêu 12 tuần: liên kết, chu kỳ chứa nó (kể cả chu kỳ đã đóng) và phần trăm chữ. */
function GoalItem({ goal, prog }: { goal: Goal; prog: ProgressIndex }) {
  const { ctx } = usePlan();
  const cycle = ctx.store.get<Cycle>('cycles', goal.cycleId);
  const p = goalProgress(goal);
  const pct =
    p === null
      ? t('plan.goal.progressNone')
      : t('plan.goal.progressPercent', { percent: Math.round(p * 100) });
  return (
    <li class="flat-row">
      <Link to={`/plan/goal/${goal.id}`}>{goal.name}</Link>{' '}
      <ProgressTag progress={prog.of('goals', goal.id)} />
      <small class="meta">
        {cycle ? t('plan.life.cycleOf', { name: cycle.name }) : '—'}
        {' · '}
        {pct}
      </small>
    </li>
  );
}

function Node({ node, prog }: { node: GoalTreeNode; prog: ProgressIndex }) {
  const { ctx } = usePlan();
  const area = node.longGoal.areaId
    ? ctx.store.get<Area>('areas', node.longGoal.areaId)
    : undefined;
  return (
    <li class="flat-row">
      <Link to={`/plan/longgoal/${node.longGoal.id}`}>{node.longGoal.name}</Link>{' '}
      <ProgressTag progress={prog.of('longGoals', node.longGoal.id)} />
      <small class="meta">
        {[
          node.milestone ? t('plan.life.milestoneOf', { name: node.milestone.name }) : '',
          area?.name ?? '',
          t(STATUS_KEY[node.longGoal.status]),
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
            <Node key={c.longGoal.id} node={c} prog={prog} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

/** Cây mục tiêu theo nhóm rồi mốc (dài nhất trước), kèm mục "Chưa gắn" (FR-LIFE-05). */
export function GoalTree() {
  const { ctx } = usePlan();
  const names = settings(ctx).groupNames;
  const unlinked = unlinkedGoals(ctx);
  const prog = progressIndex(ctx);
  const trees = GROUPS.map((g: Group) => ({ group: g, nodes: goalTree(ctx, g) }));
  return (
    <div class="goal-tree">
      {trees.map(({ group, nodes }) => (
        <section key={group} aria-label={names[group]}>
          <h3>{names[group]}</h3>
          {nodes.length === 0 ? (
            <p class="task-time">{t('plan.life.noLongGoals')}</p>
          ) : (
            <ul class="plain tree">
              {nodes.map((n) => (
                <Node key={n.longGoal.id} node={n} prog={prog} />
              ))}
            </ul>
          )}
        </section>
      ))}
      <section aria-label={t('plan.life.unlinked')}>
        <h3>{t('plan.life.unlinked')}</h3>
        {unlinked.length === 0 ? (
          <p class="task-time">{t('plan.life.noUnlinked')}</p>
        ) : (
          <ul class="plain tree">
            {unlinked.map((g) => (
              <GoalItem key={g.id} goal={g} prog={prog} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
