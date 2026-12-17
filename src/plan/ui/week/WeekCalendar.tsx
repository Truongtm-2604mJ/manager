import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import { addDays, weekday, type Ymd } from '../../../core/util/date';
import { toMinutes } from '../../../core/util/time';
import type { Block, WeekTask } from '../../model/types';
import { settings } from '../../service/context';
import { weekOf } from '../../service/cycle';
import { dayAgenda } from '../../service/day';
import { usePlan } from '../plan-context';
import { dayTaskName, TaskSheet } from '../TaskSheet';
import { useToday } from '../use-today';
import type { WeekRef } from './use-week';

/** Một giờ cao 48 px (FR-WEEK-05). */
export const HOUR_PX = 48;
const px = (minutes: number): number => (minutes * HOUR_PX) / 60;

/** Màn hẹp (≤ 480 px); không có matchMedia (jsdom) thì coi là hẹp. */
function useNarrow(): boolean {
  const query = (): MediaQueryList | null =>
    typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 480px)') : null;
  const [narrow, setNarrow] = useState(() => query()?.matches ?? true);
  useEffect(() => {
    const mq = query();
    if (!mq) return;
    const on = (): void => setNarrow(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return narrow;
}

interface Item {
  id: string;
  start: number;
  end: number;
}
/** Xếp các việc trùng giờ thành làn cạnh nhau: trả làn của từng việc và tổng số làn. */
function lanes(items: Item[]): { lane: Map<string, number>; count: number } {
  const ends: number[] = [];
  const lane = new Map<string, number>();
  for (const it of [...items].sort((a, b) => a.start - b.start || a.end - b.end)) {
    let i = ends.findIndex((e) => e <= it.start);
    if (i < 0) i = ends.length;
    ends[i] = it.end;
    lane.set(it.id, i);
  }
  return { lane, count: Math.max(1, ends.length) };
}

const fmt = (d: Ymd, opts: Intl.DateTimeFormatOptions): string =>
  new Date(d + 'T12:00:00').toLocaleDateString(document.documentElement.lang, opts);

/** Lịch theo giờ: khối là dải màu, việc ngày là ô đặt theo giờ bắt đầu / kết thúc (FR-WEEK-05). */
export function WeekCalendar({ ref_ }: { ref_: WeekRef }) {
  const { ctx } = usePlan();
  const today = useToday(ctx.now);
  const narrow = useNarrow();
  const from = ref_.start as Ymd;
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const [dayIdx, setDayIdx] = useState(() => Math.max(0, days.indexOf(today)));
  const [open, setOpen] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const shown = new Set(ref_.cycles.map((c) => c.id));
  const allBlocks = ctx.store.all<Block>('blocks');

  // Cuộn tới giờ làm việc đầu tiên khi mở.
  useEffect(() => {
    const first = settings(ctx).workHours[0]?.start ?? '08:00';
    if (scroller.current) scroller.current.scrollTop = px(toMinutes(first));
  }, []);

  const visible = narrow ? [days[Math.min(dayIdx, 6)]] : days;
  const hours = Array.from({ length: 24 }, (_, h) => h);

  const column = (d: Ymd) => {
    const wd = weekday(d);
    const blocks = allBlocks.filter((b) => {
      const c = ref_.cycles.find((x) => x.id === b.cycleId);
      return c && b.days.includes(wd) && weekOf(c, d) === b.week;
    });
    const items = dayAgenda(ctx, d).filter((a) => !a.cycle || shown.has(a.cycle.id));
    const { lane, count } = lanes(
      items.map((a) => ({
        id: a.task.id,
        start: toMinutes(a.task.start),
        end: toMinutes(a.task.end),
      })),
    );
    return (
      <div class="cal-col" key={d} data-testid={`cal-day-${d}`}>
        {blocks.map((b) => (
          <div
            key={b.id}
            class={`cal-block block-${b.color}`}
            data-testid={`cal-block-${b.id}`}
            style={{
              top: `${px(toMinutes(b.start))}px`,
              height: `${px(toMinutes(b.end) - toMinutes(b.start))}px`,
            }}
          >
            {b.name}
          </div>
        ))}
        {items.map(({ task }) => {
          const wt = ctx.store.get<WeekTask>('weekTasks', task.weekTaskId);
          const l = lane.get(task.id) ?? 0;
          return (
            <button
              key={task.id}
              type="button"
              class="cal-task"
              data-testid={`cal-task-${task.id}`}
              style={{
                top: `${px(toMinutes(task.start))}px`,
                height: `${px(toMinutes(task.end) - toMinutes(task.start))}px`,
                left: `${(l / count) * 100}%`,
                width: `${100 / count}%`,
              }}
              onClick={() => setOpen(task.id)}
            >
              {dayTaskName(task, wt)}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div class="week-calendar">
      {narrow ? (
        <div class="field-row week-picker">
          <button type="button" disabled={dayIdx <= 0} onClick={() => setDayIdx(dayIdx - 1)}>
            {t('plan.week.prevDay')}
          </button>
          <p class="week-title">
            <strong>
              {fmt(visible[0], { weekday: 'long', day: 'numeric', month: 'numeric' })}
            </strong>
          </p>
          <button type="button" disabled={dayIdx >= 6} onClick={() => setDayIdx(dayIdx + 1)}>
            {t('plan.week.nextDay')}
          </button>
        </div>
      ) : (
        <div class="cal-head">
          <span class="cal-gutter" />
          {visible.map((d) => (
            <strong key={d}>
              {fmt(d, { weekday: 'short', day: 'numeric', month: 'numeric' })}
            </strong>
          ))}
        </div>
      )}
      <div class="cal-scroll" ref={scroller} data-testid="cal-scroll">
        <div class="cal-grid" style={{ height: `${24 * HOUR_PX}px` }}>
          <div class="cal-gutter">
            {hours.map((h) => (
              <span key={h} class="cal-hour" style={{ top: `${h * HOUR_PX}px` }}>
                {String(h).padStart(2, '0')}:00
              </span>
            ))}
          </div>
          {visible.map(column)}
        </div>
      </div>
      {open ? <TaskSheet id={open} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}
