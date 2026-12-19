import { useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import { weekday, type Ymd } from '../../../core/util/date';
import type { Block, WeekTask } from '../../model/types';
import { settings } from '../../service/context';
import { runningCycles, weekOf } from '../../service/cycle';
import { dayAgenda, overlaps } from '../../service/day';
import { usePlan } from '../plan-context';
import { dayTaskName, TaskSheet } from '../TaskSheet';
import { dayRange, hm, pct, ticks } from './axis';

interface Row {
  id: string;
  kind: 'task' | 'block';
  name: string;
  start: string;
  end: string;
  group?: 'work' | 'self' | null;
  color?: string;
  done?: boolean;
  clash?: boolean;
}

/** Sơ đồ ngày: mỗi việc ngày và mỗi khối thời gian một hàng trên trục giờ. Chỉ để xem; chạm thanh việc mở chi tiết. */
export function DayTimeline({ date, nowMin }: { date: Ymd; nowMin: number | null }) {
  // `version` đổi sau mỗi lần ghi (PlanApp), nên đọc nó để vẽ lại.
  const { ctx } = usePlan();
  const [open, setOpen] = useState<string | null>(null);
  const cfg = settings(ctx);
  const wd = weekday(date);
  const clash = new Set(overlaps(ctx, date).flat());

  const blocks = runningCycles(ctx, date).flatMap((c) => {
    const week = weekOf(c, date);
    return ctx.store
      .all<Block>('blocks')
      .filter((b) => b.cycleId === c.id && b.week === week && b.days.includes(wd));
  });
  const rows: Row[] = [
    ...dayAgenda(ctx, date).map(({ task, group }): Row => ({
      id: task.id,
      kind: 'task',
      name: dayTaskName(task, ctx.store.get<WeekTask>('weekTasks', task.weekTaskId)),
      start: task.start,
      end: task.end,
      group,
      done: task.percent === 100,
      clash: clash.has(task.id),
    })),
    ...blocks.map((b): Row => ({
      id: b.id,
      kind: 'block',
      name: b.name,
      start: b.start,
      end: b.end,
      color: b.color,
    })),
  ].sort((a, b) => hm(a.start) - hm(b.start) || hm(a.end) - hm(b.end));

  const { lo, hi } = dayRange(rows.map((r) => ({ start: hm(r.start), end: hm(r.end) })));
  const marks = ticks(lo, hi);
  const band = cfg.workDays.includes(wd) ? cfg.workHours : [];
  const grid = marks.map((m) => (
    <i key={m} class="tl-grid" style={{ left: `${pct(m, lo, hi)}%` }} />
  ));
  const bands = band.map((h) => (
    <div
      key={h.start}
      class="tl-band"
      style={{
        left: `${pct(hm(h.start), lo, hi)}%`,
        width: `${pct(hm(h.end), lo, hi) - pct(hm(h.start), lo, hi)}%`,
      }}
    />
  ));
  const showNow = nowMin !== null && nowMin >= lo && nowMin <= hi;
  const anyBlock = rows.some((r) => r.kind === 'block');
  const anyClash = rows.some((r) => r.clash);

  return (
    <section class="card timeline-card">
      <details class="timeline-fold">
        <summary>{t('plan.timeline.day')}</summary>
        {rows.length === 0 ? (
          <p>{t('plan.timeline.emptyDay')}</p>
        ) : (
          <>
            <div class="tl">
              <div class="tl-axis" aria-hidden="true">
                <span class="tl-lab" />
                <div class="tl-track">
                  {marks.map((m) => (
                    <span key={m} style={{ left: `${pct(m, lo, hi)}%` }}>
                      {String(m / 60).padStart(2, '0')}h
                    </span>
                  ))}
                </div>
              </div>
              {rows.map((r) => {
                const left = pct(hm(r.start), lo, hi);
                const w = Math.min(100 - left, Math.max(1.5, pct(hm(r.end), lo, hi) - left));
                const style = { left: `${left}%`, width: `${w}%` };
                const range = `${r.start}–${r.end}`;
                return (
                  <div class="tl-row" key={`${r.kind}-${r.id}`}>
                    <span class="tl-lab" title={r.name}>
                      {r.name}
                      <small>{range}</small>
                    </span>
                    <div class="tl-track">
                      {bands}
                      {grid}
                      {showNow ? (
                        <i
                          class="tl-now"
                          style={{ left: `${pct(nowMin, lo, hi)}%` }}
                          title={t('plan.timeline.now')}
                        />
                      ) : null}
                      {r.kind === 'block' ? (
                        <div class={`tl-bar block block-${r.color}`} style={style} />
                      ) : (
                        <button
                          type="button"
                          class={`tl-bar ${r.group === 'self' ? 'self' : 'work'}${r.done ? ' done' : ''}${r.clash ? ' clash' : ''}`}
                          style={{ ...style, '--l': left, '--w': w }}
                          aria-label={`${r.name}, ${range}`}
                          onClick={() => setOpen(r.id)}
                        >
                          <span class="tl-fill" aria-hidden="true">
                            {r.done ? '✓' : null}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <div class="tl-legend">
              <span>
                <i class="work" />
                {cfg.groupNames.work}
              </span>
              <span>
                <i class="self" />
                {cfg.groupNames.self}
              </span>
              {anyBlock ? (
                <span>
                  <i class="block-gray" />
                  {t('plan.timeline.blocks')}
                </span>
              ) : null}
              {band.length > 0 ? (
                <span>
                  <i class="band" />
                  {t('plan.timeline.workHours')}
                </span>
              ) : null}
              {anyClash ? (
                <span>
                  <i class="clash" />
                  {t('plan.timeline.clash')}
                </span>
              ) : null}
            </div>
          </>
        )}
      </details>
      {open ? <TaskSheet id={open} onClose={() => setOpen(null)} /> : null}
    </section>
  );
}
