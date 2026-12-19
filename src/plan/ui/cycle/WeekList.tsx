import { t } from '../../../core/i18n/i18n';
import { addDays } from '../../../core/util/date';
import type { Cycle, DayTask, Group, WeekTask } from '../../model/types';
import { REVIEW_WEEK } from '../../model/weeks';
import { settings } from '../../service/context';
import { cycleStatus, weekOf } from '../../service/cycle';
import { planIndex } from '../../service/index';
import { progressIndex } from '../../service/progress';
import { isDayDone, weekTable } from '../../service/score';
import { findStep } from '../../service/step';
import { navigate } from '../../../core/ui/router';
import { GroupFrames } from '../GroupFrames';
import { ProgressTag } from '../ProgressTag';
import { usePlan } from '../plan-context';
import { ScoreChips, type ScoreChip } from '../ScoreChips';
import { useToday } from '../use-today';
import { fmtDate } from './cycle-util';

const DM: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'numeric' };
const GROUPS: Group[] = ['work', 'self'];

/**
 * Danh sách tóm tắt từng tuần của một chu kỳ đang chạy, luôn hiện sẵn (không cần chạm): mỗi tuần một hàng gọn
 * gồm ngày, nhãn điểm từng nhóm, việc tuần theo nhóm (chỉ xem; ✓ khi mọi việc ngày xong) và liên kết mở tuần.
 * Tuần 13 không chấm điểm nên chỉ có ngày và liên kết.
 */
export function WeekList({ cycle }: { cycle: Cycle }) {
  const { ctx } = usePlan();
  const today = useToday(ctx.now);
  const names = settings(ctx).groupNames;
  const idx = planIndex(ctx.store);
  const current = cycleStatus(cycle, today, false) === 'closed' ? null : weekOf(cycle, today);
  const table = weekTable(ctx, cycle.id);
  const dayTasks = ctx.store.all<DayTask>('dayTasks');
  const prog = progressIndex(ctx);

  const weekTasks = ctx.store
    .all<WeekTask>('weekTasks')
    .filter((wt) => idx.cycleIdOf('weekTasks', wt) === cycle.id)
    .map((wt) => {
      const days = dayTasks.filter((d) => d.weekTaskId === wt.id);
      return {
        wt,
        group: idx.groupOf('weekTasks', wt),
        // Có bước thì xong khi mọi bước xong (như «n/m bước» ở trang Tuần); không có bước thì xét các việc ngày.
        done:
          wt.steps.length > 0
            ? wt.steps.every((n) => findStep(ctx, wt.tacticId, n)?.done === true)
            : days.length > 0 && days.every(isDayDone),
      };
    })
    .sort((a, b) => a.wt.name.localeCompare(b.wt.name));

  const rows = Array.from({ length: REVIEW_WEEK }, (_, i) => i + 1);
  return (
    <ol class="week-list plain" aria-label={t('plan.cycle.weekListLabel')}>
      {rows.map((n) => {
        const from = addDays(cycle.start, 7 * (n - 1));
        const score = n === REVIEW_WEEK ? null : table[n - 1];
        const chips: ScoreChip[] | null = score
          ? GROUPS.map((g) => {
              const s = score[g];
              return {
                group: g,
                name: names[g],
                value: s.value,
                threshold: s.threshold,
                detail:
                  s.value === null
                    ? t('plan.today.scoreNone', { name: names[g] })
                    : t('plan.week.score', {
                        name: names[g],
                        done: s.done,
                        planned: s.planned,
                        percent: Math.round(s.value),
                        threshold: Math.round(s.threshold),
                        status: s.passed ? t('plan.week.passed') : t('plan.week.notYet'),
                      }),
              };
            })
          : null;
        const tasks = weekTasks.filter((x) => x.wt.week === n);
        const scoredChips = chips?.some((c) => c.value !== null) ? chips : null;
        const scored = scoredChips !== null;
        const empty = n === REVIEW_WEEK || (!scored && tasks.length === 0);
        const href = `/plan/week/${cycle.id}/${n}`;
        return (
          <li
            key={n}
            class={`week-row${empty ? ' compact' : ''}`}
            aria-current={current === n ? 'date' : undefined}
            data-testid={`week-row-${cycle.id}-${n}`}
          >
            <div class="week-row-head">
              <strong>
                {n === REVIEW_WEEK
                  ? t('plan.cycle.gridReview')
                  : t('plan.cycle.gridWeek', { week: n })}
              </strong>
              <span class="task-time time-range">
                {t('plan.week.range', {
                  from: fmtDate(from, DM),
                  to: fmtDate(addDays(from, 6), DM),
                })}
              </span>
              {empty && n !== REVIEW_WEEK ? (
                <span class="task-time week-none">{t('plan.cycle.weekListNone')}</span>
              ) : null}
              <a
                href={`#${href}`}
                class="go-link week-open"
                aria-label={t('plan.cycle.openWeek', { week: n })}
                title={t('plan.cycle.openWeek', { week: n })}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(href);
                }}
              >
                <span aria-hidden="true">›</span>
              </a>
            </div>
            {scoredChips ? <ScoreChips items={scoredChips} /> : null}
            {tasks.length === 0 || n === REVIEW_WEEK ? null : (
              <GroupFrames
                items={tasks}
                names={names}
                level={4}
                render={({ wt, done }) => (
                  <li key={wt.id} class="week-list-task">
                    <span aria-hidden="true">{done ? '✓' : '○'}</span> <span>{wt.name}</span>
                    <span class="sr-only">
                      {' '}
                      {t(done ? 'plan.cycle.weekTaskDone' : 'plan.cycle.weekTaskOpen')}
                    </span>{' '}
                    <ProgressTag progress={prog.of('weekTasks', wt.id)} />
                  </li>
                )}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}
