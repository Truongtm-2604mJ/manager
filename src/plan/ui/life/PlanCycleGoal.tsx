import { useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import type { LongGoal } from '../../model/types';
import { currentOrNextCycle } from '../../service/cycle';
import { Link } from '../common';
import { GoalForm } from '../cycle/GoalForm';
import { usePlan } from '../plan-context';
import { useToday } from '../use-today';

/** Nút "Lập mục tiêu 12 tuần": mở biểu mẫu tại chỗ, gắn sẵn mục tiêu trung hạn và lý do (FR-LIFE-06). */
export function PlanCycleGoal({ longGoal }: { longGoal: LongGoal }) {
  const { ctx } = usePlan();
  const today = useToday(ctx.now);
  const [open, setOpen] = useState(false);
  const cycle = currentOrNextCycle(ctx, today);
  if (!open) {
    return (
      <button
        type="button"
        class="plan-12"
        aria-label={t('plan.life.planCycleFor', { name: longGoal.name })}
        onClick={() => setOpen(true)}
      >
        {t('plan.life.planCycle')}
      </button>
    );
  }
  if (!cycle) {
    return (
      <p role="status">
        {t('plan.life.noCycle')} <Link to="/plan/cycles">{t('plan.life.toCycles')}</Link>
      </p>
    );
  }
  return (
    <div class="nested-form">
      <p class="task-time">{t('plan.life.cycleOf', { name: cycle.name })}</p>
      <GoalForm
        cycleId={cycle.id}
        group={longGoal.areaId === 'ar-su-nghiep' ? 'work' : 'self'}
        longGoal={longGoal}
        onSaved={() => setOpen(false)}
        onCancel={() => setOpen(false)}
      />
    </div>
  );
}
