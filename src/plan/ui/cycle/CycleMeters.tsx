import { t } from '../../../core/i18n/i18n';
import type { Ymd } from '../../../core/util/date';
import type { Cycle, Goal } from '../../model/types';
import { progressIndex } from '../../service/progress';
import { cycleTime } from '../../service/time-spent';
import { Meter } from '../Meter';
import { usePlan } from '../plan-context';

/** Thời gian đã qua của 12 tuần, so với tiến độ trung bình các mục tiêu (FR-STAT-06). */
export function CycleMeters({ cycle, today }: { cycle: Cycle; today: Ymd }) {
  const { ctx } = usePlan();
  const goals = ctx.store.all<Goal>('goals').filter((g) => g.cycleId === cycle.id);
  const prog = progressIndex(ctx);
  const done = goals.reduce((sum, g) => sum + prog.of('goals', g.id).value, 0);
  return (
    <div class="meters">
      <Meter label={t('plan.meter.time')} percent={cycleTime(cycle, today)} tone="time" />
      {goals.length > 0 ? (
        <Meter label={t('plan.meter.progress')} percent={done / goals.length} />
      ) : null}
    </div>
  );
}
