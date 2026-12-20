import { t } from '../../../core/i18n/i18n';
import type { Cycle, Goal } from '../../model/types';
import { settings } from '../../service/context';
import { progressIndex } from '../../service/progress';
import { GROUPS } from '../../service/score';
import { Link } from '../common';
import { usePlan } from '../plan-context';
import { ProgressTag } from '../ProgressTag';
import { GoalRationale } from './GoalRationale';

/** Mục tiêu của chu kỳ trên thẻ ở tab 12 tuần: tên, nhóm, tiến độ và lý do. Thêm, sửa ở trang chu kỳ. */
export function CycleGoals({ cycle }: { cycle: Cycle }) {
  const { ctx } = usePlan();
  const names = settings(ctx).groupNames;
  const prog = progressIndex(ctx);
  const all = ctx.store.all<Goal>('goals').filter((g) => g.cycleId === cycle.id);
  const goals = GROUPS.flatMap((k) => all.filter((g) => g.group === k));
  return (
    <section class="cycle-goals" aria-label={t('plan.cycle.goals')}>
      <h4>{t('plan.cycle.goals')}</h4>
      {goals.length === 0 ? (
        <p class="task-time">{t('plan.cycle.noGoals')}</p>
      ) : (
        <ul class="plain">
          {goals.map((g) => (
            <li key={g.id}>
              <Link to={`/plan/goal/${g.id}`}>{g.name}</Link>
              <p class="meta row-meta">
                {names[g.group]} <ProgressTag progress={prog.of('goals', g.id)} />
              </p>
              <GoalRationale goal={g} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
