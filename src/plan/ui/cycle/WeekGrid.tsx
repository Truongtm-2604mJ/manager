import { t } from '../../../core/i18n/i18n';
import { addDays } from '../../../core/util/date';
import { navigate } from '../../../core/ui/router';
import type { Cycle } from '../../model/types';
import { settings } from '../../service/context';
import { cycleStatus, weekOf } from '../../service/cycle';
import { weekTable, type WeekScore } from '../../service/score';
import { REVIEW_WEEK } from '../../model/weeks';
import { usePlan } from '../plan-context';
import { useToday } from '../use-today';
import { fmtDate } from './cycle-util';

type Row = { work: WeekScore; self: WeekScore };
export type CellState = 'ok' | 'no' | 'none';

/** Màu ô tuần: chỉ tuần đã xong (cả chu kỳ đã đóng, hoặc tuần trước tuần hiện tại) mới tô màu. */
export function cellState(
  row: Row,
  week: number,
  current: number | null,
  closed: boolean,
): CellState {
  const finished = closed || (current !== null && week < current);
  if (!finished) return 'none';
  const passes = [row.work.passed, row.self.passed];
  if (passes.includes(false)) return 'no';
  return passes.includes(true) ? 'ok' : 'none';
}

const DM: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'numeric' };
const val = (s: WeekScore): string => (s.value === null ? '·' : `${Math.round(s.value)}%`);

/** Lưới 12 tuần tô màu cộng ô tuần 13 (tổng kết, không chấm điểm); bảng điểm bên dưới vẫn giữ (FR-STAT-02). */
export function WeekGrid({ cycle }: { cycle: Cycle }) {
  const { ctx } = usePlan();
  const today = useToday(ctx.now);
  const names = settings(ctx).groupNames;
  const current = weekOf(cycle, today);
  const closed = cycleStatus(cycle, today, false) === 'closed';
  const upcoming = current === null && today < cycle.start;
  const isFuture = (n: number): boolean =>
    !closed && (upcoming || (current !== null && n > current));
  const go = (n: number) => (e: Event) => {
    e.preventDefault();
    navigate(`/plan/week/${cycle.id}/${n}`);
  };
  const cur = (n: number) => (!closed && current === n ? 'true' : undefined);
  return (
    <>
      <div class="week-grid">
        {weekTable(ctx, cycle.id).map((r) => {
          const state = cellState(r, r.week, current, closed);
          const future = isFuture(r.week);
          const status = state === 'none' ? null : state === 'ok' ? 'passed' : 'notYet';
          return (
            <a
              key={r.week}
              href={`#/plan/week/${cycle.id}/${r.week}`}
              class={[state === 'none' ? '' : state, future ? 'future' : ''].join(' ').trim()}
              aria-current={cur(r.week)}
              onClick={go(r.week)}
            >
              <strong>{t('plan.cycle.gridWeek', { week: r.week })}</strong>
              <span>{fmtDate(addDays(cycle.start, 7 * (r.week - 1)), DM)}</span>
              <span>
                <span class="gw">{val(r.work)}</span> <span class="gs">{val(r.self)}</span>
              </span>
              {status ? <span>{t(`plan.week.${status}`)}</span> : null}
            </a>
          );
        })}
        <a
          href={`#/plan/week/${cycle.id}/${REVIEW_WEEK}`}
          class={`review${isFuture(REVIEW_WEEK) ? ' future' : ''}`}
          aria-current={cur(REVIEW_WEEK)}
          onClick={go(REVIEW_WEEK)}
        >
          <strong>{t('plan.cycle.gridReview')}</strong>
          <span>{fmtDate(addDays(cycle.start, 7 * (REVIEW_WEEK - 1)), DM)}</span>
        </a>
      </div>
      <p class="grid-legend">
        {t('plan.cycle.gridLegend', { work: names.work, self: names.self })}
      </p>
    </>
  );
}
