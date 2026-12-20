import { t } from '../../../core/i18n/i18n';
import type { Goal, LongGoal } from '../../model/types';
import { usePlan } from '../plan-context';

/** Một dòng nhỏ dưới mục tiêu 12 tuần: phục vụ mục tiêu trung hạn nào, vì sao. Chỉ để đọc (FR-GOAL-07). */
export function GoalRationale({ goal }: { goal: Goal }) {
  const { ctx } = usePlan();
  const parent = goal.longGoalId
    ? ctx.store.get<LongGoal>('longGoals', goal.longGoalId)
    : undefined;
  const why = goal.why || parent?.why;
  return (
    <p class="rationale">
      {parent ? t('plan.goal.serves', { name: parent.name }) : t('plan.goal.servesNone')}
      {why ? ` · ${why}` : ''}
    </p>
  );
}
