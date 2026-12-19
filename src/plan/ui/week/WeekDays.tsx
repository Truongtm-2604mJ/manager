import { signal } from '@preact/signals';
import { t } from '../../../core/i18n/i18n';
import { addDays, type Ymd } from '../../../core/util/date';
import type { Group } from '../../model/types';
import { settings } from '../../service/context';
import { dayScore, weekScore } from '../../service/score';
import { usePlan } from '../plan-context';
import { PeriodGrid, periodLabel, periodState, type PeriodCell } from '../PeriodGrid';
import { useToday } from '../use-today';
import type { WeekRef } from './use-week';

/** Thứ (1 = T2 … 7 = CN) người dùng đã chọn; giữ trong phiên để đổi tuần vẫn giữ ngày. Chưa chọn thì suy ra. */
const chosen = signal<number | null>(null);
/** Chỉ cho test: quên lựa chọn đã nhớ. */
export const resetWeekDay = (): void => {
  chosen.value = null;
};

const dm = (d: Ymd): string => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;
const long = (d: Ymd): string =>
  new Date(d + 'T12:00:00').toLocaleDateString(document.documentElement.lang, { weekday: 'long' });

/** Thứ đang chọn (1–7) và ngày tương ứng của tuần đang xem. Chưa chọn: hôm nay nếu tuần chứa hôm nay, không thì T2. */
export function useSelectedDay(ref_: WeekRef): { weekday: number; date: Ymd } {
  const { ctx } = usePlan();
  const today = useToday(ctx.now);
  const from = ref_.start as Ymd;
  const inWeek = today >= from && today <= addDays(from, 6);
  const todayIdx = inWeek ? Math.round((Date.parse(today) - Date.parse(from)) / 86_400_000) + 1 : 1;
  const weekday = chosen.value ?? todayIdx;
  return { weekday, date: addDays(from, weekday - 1) };
}

/** Dải 7 ngày của tuần: mỗi ô là một nút có điểm từng nhóm; chạm để lọc danh sách theo ngày. */
export function WeekDayStrip({ ref_ }: { ref_: WeekRef }) {
  const { ctx } = usePlan();
  const today = useToday(ctx.now);
  const cfg = settings(ctx);
  const names = cfg.groupNames;
  const from = ref_.start as Ymd;
  const { weekday } = useSelectedDay(ref_);
  const thresholds = weekScore(ctx, ref_.cycleId, ref_.week);

  const cells: PeriodCell[] = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(from, i);
    const wd = i + 1;
    const score = dayScore(ctx, date, ref_.cycleId);
    const finished = date < today;
    const groups = (['work', 'self'] as Group[]).map((g) => ({
      group: g,
      value: score[g].value,
      threshold: thresholds[g].threshold,
      name: names[g],
    }));
    const title = t(`plan.timeline.wd${wd}` as 'plan.timeline.wd1');
    const sub = dm(date);
    return {
      key: date,
      title,
      sub,
      groups,
      state: periodState(groups, finished),
      current: date === today,
      future: date > today,
      muted: cfg.workDays.includes(wd) ? undefined : ['work'],
      selected: wd === weekday,
      onSelect: () => {
        chosen.value = wd;
      },
      label: periodLabel(`${long(date)}`, sub, groups, finished),
    };
  });
  return (
    <div class="week-strip">
      <PeriodGrid
        cells={cells}
        columns={7}
        caption={t('plan.week.daysCaption')}
        legend={`${t('plan.cycle.gridLegend', { work: names.work, self: names.self })} · ${t('plan.cycle.legend')}`}
      />
    </div>
  );
}
