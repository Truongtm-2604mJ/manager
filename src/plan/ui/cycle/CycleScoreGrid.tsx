import { t } from '../../../core/i18n/i18n';
import { addDays } from '../../../core/util/date';
import type { Cycle } from '../../model/types';
import { REVIEW_WEEK } from '../../model/weeks';
import { settings } from '../../service/context';
import { cycleStatus, weekOf } from '../../service/cycle';
import { weekTable } from '../../service/score';
import { usePlan } from '../plan-context';
import { useToday } from '../use-today';
import { PeriodGrid, periodLabel, periodState, type PeriodCell } from '../PeriodGrid';
import { fmtDate } from './cycle-util';

const DM: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'numeric' };

/** Lưới điểm các tuần của chu kỳ: 12 ô tuần cộng ô tuần 13 (tổng kết, không chấm điểm). Là phần tóm tắt điểm duy nhất của trang chu kỳ (FR-STAT-02). */
export function CycleScoreGrid({ cycle }: { cycle: Cycle }) {
  const { ctx } = usePlan();
  const today = useToday(ctx.now);
  const names = settings(ctx).groupNames;
  const current = weekOf(cycle, today);
  const closed = cycleStatus(cycle, today, false) === 'closed';
  const upcoming = current === null && today < cycle.start;
  const isFuture = (n: number): boolean =>
    !closed && (upcoming || (current !== null && n > current));
  const isCurrent = (n: number): boolean => !closed && current === n;
  const sub = (n: number): string => fmtDate(addDays(cycle.start, 7 * (n - 1)), DM);

  const cells: PeriodCell[] = weekTable(ctx, cycle.id).map((r) => {
    const finished = closed || (current !== null && r.week < current);
    const groups = (['work', 'self'] as const).map((g) => ({
      group: g,
      value: r[g].value,
      threshold: r[g].threshold,
      name: names[g],
    }));
    const title = t('plan.cycle.gridWeek', { week: r.week });
    return {
      key: String(r.week),
      title,
      sub: sub(r.week),
      groups,
      state: periodState(groups, finished),
      current: isCurrent(r.week),
      future: isFuture(r.week),
      href: `/plan/week/${cycle.id}/${r.week}`,
      label: periodLabel(title, sub(r.week), groups, finished),
    };
  });
  const review = t('plan.cycle.gridReview');
  cells.push({
    key: String(REVIEW_WEEK),
    title: review,
    sub: sub(REVIEW_WEEK),
    groups: [],
    state: 'none',
    current: isCurrent(REVIEW_WEEK),
    future: isFuture(REVIEW_WEEK),
    review: true,
    href: `/plan/week/${cycle.id}/${REVIEW_WEEK}`,
    label: periodLabel(review, sub(REVIEW_WEEK), [], false),
  });
  return (
    <PeriodGrid
      cells={cells}
      columns={4}
      caption={t('plan.cycle.scoreCaption')}
      legend={`${t('plan.cycle.gridLegend', { work: names.work, self: names.self })} · ${t('plan.cycle.legend')}`}
    />
  );
}
