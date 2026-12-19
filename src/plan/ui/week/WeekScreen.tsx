import { useEffect, useRef, useState } from 'preact/hooks';
import { lang, t } from '../../../core/i18n/i18n';
import { navigate, route } from '../../../core/ui/router';
import { addDays, type Ymd } from '../../../core/util/date';
import type { WeekTask } from '../../model/types';
import { settings } from '../../service/context';
import { DateHeader } from '../DateHeader';
import { GroupFrames } from '../GroupFrames';
import { dayAgenda } from '../../service/day';
import { restoreCascade } from '../../service/cascade';
import { REVIEW_WEEK } from '../../service/cycle';
import { planIndex } from '../../service/index';
import { progressIndex } from '../../service/progress';
import { weekScore } from '../../service/score';
import { canAddDayTask, canAddWeekTask } from '../add-rules';
import { IconButton, NoticeView, useRun } from '../common';
import { usePlan } from '../plan-context';
import { ScoreBar } from '../ScoreBar';
import { TaskForm } from '../TaskForm';
import { dayTaskName, TaskSheet } from '../TaskSheet';
import { useToday } from '../use-today';
import { labelWeek, useWeekRef, weeksIn, type WeekRef } from './use-week';
import { PlanWeek, planWeekRequest } from './PlanWeek';
import { WeekTaskItem } from './WeekTaskItem';
import { WeekTaskForm } from './WeekTaskForm';
import { BlocksSection } from './Blocks';
import { WeekTimeline } from '../timeline/WeekTimeline';
import { WeekCalendar } from './WeekCalendar';
import { selectedDay, WeekDayStrip } from './WeekDays';

function Link({ to, children }: { to: string; children: string }) {
  return (
    <a
      href={`#${to}`}
      class="quick-link"
      onClick={(e) => {
        e.preventDefault();
        navigate(to);
      }}
    >
      {children}
    </a>
  );
}

/** Nhãn tuần: tuần 1–12 ghi «n/12», tuần 13 ghi «Tuần 13 · Tổng kết». */
export const weekLabel = (week: number): string =>
  week === REVIEW_WEEK ? t('plan.week.reviewWeek') : t('plan.week.weekOf', { week });

const fmt = (d: Ymd, opts: Intl.DateTimeFormatOptions): string =>
  new Date(d + 'T12:00:00').toLocaleDateString(lang.value, opts);

/** Đầu màn: chọn chu kỳ, đi tuần trước / sau, điểm tuần của chu kỳ chọn. */
function WeekHeader({ ref_ }: { ref_: WeekRef }) {
  const { ctx } = usePlan();
  const names = settings(ctx).groupNames;
  const { cycles, cycleId, week, start } = ref_;
  const cycle = cycles[0];
  const from = start as Ymd;
  const score = weekScore(ctx, cycleId, week);
  const go = (w: number): void => navigate(`/plan/week/${cycleId}/${w}`);
  const pick = (id: string): void => {
    const c = cycles.find((x) => x.id === id);
    if (c) navigate(`/plan/week/${id}/${labelWeek(c, from)}`);
  };
  return (
    <header class="week-header">
      <DateHeader
        title={weekLabel(week)}
        sub={
          <>
            <span class="sub-dates">
              {t('plan.week.range', {
                from: fmt(from, { day: 'numeric', month: 'numeric' }),
                to: fmt(addDays(from, 6), { day: 'numeric', month: 'numeric' }),
              })}
            </span>
            <span class="sub-cycle" title={cycle.name}>
              {cycle.name}
            </span>
          </>
        }
        prevLabel={t('plan.week.prev')}
        nextLabel={t('plan.week.next')}
        prevDisabled={week <= 1}
        nextDisabled={week >= REVIEW_WEEK}
        onPrev={() => go(week - 1)}
        onNext={() => go(week + 1)}
      />
      {cycles.length > 1 ? (
        <label class="field">
          {t('plan.week.cycle')}
          <select value={cycleId} onChange={(e) => pick(e.currentTarget.value)}>
            {cycles.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <ScoreBar score={score} names={names} week />
      {week === REVIEW_WEEK ? (
        <Link to={`/plan/cycle/${cycleId}/review`}>{t('plan.cycle.review')}</Link>
      ) : (
        <Link to={`/plan/week/${cycleId}/${week}/review`}>{t('plan.week.reviewLink')}</Link>
      )}
    </header>
  );
}

/** Bảng ngày được chọn, mở ngay dưới dải 7 ngày: việc của ngày đó theo nhóm và liên kết sang Hôm nay. */
function DayPanel({ ref_, date }: { ref_: WeekRef; date: Ymd }) {
  const { ctx } = usePlan();
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const several = ref_.cycles.length > 1;
  const shown = new Set(ref_.cycles.map((c) => c.id));
  const names = settings(ctx).groupNames;
  const items = dayAgenda(ctx, date).filter((a) => !a.cycle || shown.has(a.cycle.id));
  return (
    <div class="day-panel">
      <div class="day-panel-head">
        <h3>{fmt(date, { weekday: 'long', day: 'numeric', month: 'numeric' })}</h3>
        <a
          href={`#/plan/today/${date}`}
          class="go-link"
          aria-label={t('plan.week.openDay', {
            date: fmt(date, { day: 'numeric', month: 'numeric' }),
          })}
          title={t('plan.week.openDay', { date: fmt(date, { day: 'numeric', month: 'numeric' }) })}
          onClick={(e) => {
            e.preventDefault();
            navigate(`/plan/today/${date}`);
          }}
        >
          <span aria-hidden="true">›</span>
        </a>
        {canAddDayTask(ctx, date) && !adding ? (
          <IconButton
            icon="＋"
            tone="add"
            label={t('plan.day.addDayTask')}
            onClick={() => setAdding(true)}
          />
        ) : null}
      </div>
      {adding && canAddDayTask(ctx, date) ? (
        <TaskForm key={date} date={date} onDone={() => setAdding(false)} />
      ) : null}
      {items.length === 0 ? (
        <p class="task-time">{t('plan.week.noDayTasks')}</p>
      ) : (
        <GroupFrames
          items={items}
          names={names}
          level={4}
          render={({ task, cycle }) => {
            const wt = ctx.store.get<WeekTask>('weekTasks', task.weekTaskId);
            return (
              <li key={task.id} class="task-row">
                <span class="task-time time-range">
                  {task.start}–{task.end}
                </span>
                <button type="button" class="task-name" onClick={() => setOpen(task.id)}>
                  {dayTaskName(task, wt)}
                </button>
                {several && cycle ? <span class="task-group">{cycle.name}</span> : null}
              </li>
            );
          }}
        />
      )}
      {open ? <TaskSheet id={open} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

/** Danh sách việc tuần kèm các bước (FR-WEEK-05, FR-WEEK-03). */
function ListView({
  ref_,
  onDeleted,
}: {
  ref_: WeekRef;
  onDeleted(wt: WeekTask, counts: Record<string, number>): void;
}) {
  const { ctx } = usePlan();
  const { cycles, start } = ref_;
  const from = start as Ymd;
  const several = cycles.length > 1;
  const idx = planIndex(ctx.store);
  const prog = progressIndex(ctx);
  const today = useToday(ctx.now);
  const [adding, setAdding] = useState(false);
  const week = ref_.week;
  const canAddWeek = canAddWeekTask(
    cycles.find((c) => c.id === ref_.cycleId),
    week,
  );
  // Ngày mặc định cho việc ngày mới: ngày đang chọn, không thì hôm nay nếu thuộc tuần, không thì ngày đầu tuần.
  const chosenDate = selectedDay(ref_).date;
  const defaultDate: Ymd =
    chosenDate ?? (today >= from && today <= addDays(from, 6) ? today : from);

  const weekTasks = ctx.store
    .all<WeekTask>('weekTasks')
    .flatMap((wt) => {
      const cycle = cycles.find((c) => c.id === idx.cycleIdOf('weekTasks', wt));
      return cycle && weeksIn(cycle, from).includes(wt.week) ? [{ wt, cycle }] : [];
    })
    .sort(
      (a, b) =>
        cycles.indexOf(a.cycle) - cycles.indexOf(b.cycle) || a.wt.name.localeCompare(b.wt.name),
    );

  return (
    <>
      <section class="card">
        <div class="heading-row">
          <h2>{t('plan.week.weekTasks')}</h2>
          {canAddWeek && !adding ? (
            <IconButton
              icon="＋"
              tone="add"
              label={t('plan.week.addWeekTask')}
              onClick={() => setAdding(true)}
            />
          ) : null}
        </div>
        {adding && canAddWeek ? (
          <WeekTaskForm
            key={`${ref_.cycleId}/${week}`}
            cycleId={ref_.cycleId}
            week={week}
            onDone={() => setAdding(false)}
          />
        ) : null}
        {weekTasks.length === 0 ? (
          <p>{t('plan.week.noWeekTasks')}</p>
        ) : (
          <GroupFrames
            items={weekTasks.map((x) => ({ ...x, group: idx.groupOf('weekTasks', x.wt) }))}
            names={settings(ctx).groupNames}
            label={t('plan.week.weekTasks')}
            render={({ wt, cycle }) => (
              <WeekTaskItem
                key={wt.id}
                wt={wt}
                progress={prog.of('weekTasks', wt.id)}
                defaultDate={defaultDate}
                cycleName={several ? `${cycle.name} · ${weekLabel(wt.week)}` : undefined}
                onDeleted={onDeleted}
              />
            )}
          />
        )}
      </section>
    </>
  );
}

/** Màn Tuần: đầu màn, vùng xem (danh sách; lịch ở tác vụ sau) và chỗ cho các bảng thêm (lên kế hoạch, khối giờ, tổng kết). */
export function WeekScreen() {
  const path = route.value;
  const ref_ = useWeekRef(path);
  const { ctx } = usePlan();
  const { notice, run, setNotice } = useRun();
  const [undo, setUndo] = useState<{ id: string; name: string; count: number } | null>(null);

  const [planning, setPlanning] = useState(false);
  const [view, setView] = useState<'list' | 'calendar'>('list');

  // Đổi tuần / chu kỳ thì đóng bảng và bỏ gợi ý hoàn tác. Không chạy ở lần dựng đầu: hiệu ứng
  // đầu có thể đến muộn, sau khi người dùng đã mở bảng, và sẽ đóng nó oan.
  const lastPath = useRef(path);
  useEffect(() => {
    if (lastPath.current === path) return;
    lastPath.current = path;
    setUndo(null);
    setPlanning(false);
  }, [path]);
  // Yêu cầu mở bảng từ nơi khác (requestPlanWeek); đọc xong thì xóa.
  useEffect(() => {
    if (planWeekRequest.value) {
      planWeekRequest.value = false;
      setPlanning(true);
    }
  }, [planWeekRequest.value]);
  // Màn đóng thì bỏ yêu cầu chưa dùng, để nó không mở bảng ở lần vào sau.
  useEffect(
    () => () => {
      planWeekRequest.value = false;
    },
    [],
  );

  if (ref_.missing) {
    return (
      <section class="week">
        <h1>{t('plan.week.title')}</h1>
        <p role="alert">{t('plan.week.unknownCycle')}</p>
        <Link to="/plan/cycles">{t('plan.week.goCycles')}</Link>
      </section>
    );
  }
  if (ref_.cycles.length === 0) {
    return (
      <section class="week">
        <h1>{t('plan.week.title')}</h1>
        <p>{t('plan.week.noCycle')}</p>
        <Link to="/plan/cycles">{t('plan.week.goCycles')}</Link>
      </section>
    );
  }
  const onDeleted = (wt: WeekTask, counts: Record<string, number>): void => {
    setNotice(null);
    setUndo({ id: wt.id, name: wt.name, count: counts.dayTasks ?? 0 });
  };
  return (
    <section class="week">
      <section class="card">
        <WeekHeader ref_={ref_} />
        <WeekDayStrip ref_={ref_} />
        {view === 'list' ? (
          selectedDay(ref_).date === null ? (
            <p class="task-time">{t('plan.week.tapDay')}</p>
          ) : (
            <DayPanel ref_={ref_} date={selectedDay(ref_).date!} />
          )
        ) : null}
        {undo ? (
          <div class="field-row" role="status">
            <span>{t('plan.week.deleted', { name: undo.name, count: undo.count })}</span>
            <button
              type="button"
              onClick={() =>
                void run(async () => {
                  await restoreCascade(ctx, 'weekTasks', undo.id);
                  setUndo(null);
                  return t('plan.week.restored');
                })
              }
            >
              {t('plan.week.undo')}
            </button>
          </div>
        ) : null}
        <NoticeView notice={notice} />
        <div class="week-actions">
          {planning ? null : (
            <button type="button" class="primary" onClick={() => setPlanning(true)}>
              {t('plan.week.planWeek')}
            </button>
          )}
          <div class="view-switch" role="group" aria-label={t('plan.week.viewLabel')}>
            <IconButton
              icon="☰"
              label={t('plan.week.viewList')}
              pressed={view === 'list'}
              onClick={() => setView('list')}
            />
            <IconButton
              icon="📅"
              label={t('plan.week.viewCalendar')}
              pressed={view === 'calendar'}
              onClick={() => setView('calendar')}
            />
          </div>
        </div>
      </section>
      {planning ? (
        <PlanWeek
          key={`plan:${ref_.cycleId}/${ref_.week}`}
          cycleId={ref_.cycleId}
          week={ref_.week}
          onClose={() => setPlanning(false)}
          onSaved={(count) => {
            setPlanning(false);
            setNotice({ text: t('plan.week.planSaved', { count }), ok: true });
          }}
        />
      ) : null}
      <section class="card">
        <details class="timeline-fold">
          <summary>{t('plan.timeline.week')}</summary>
          <WeekTimeline
            key={`tl:${ref_.cycleId}/${ref_.week}`}
            cycleId={ref_.cycleId}
            week={ref_.week}
          />
        </details>
      </section>
      {view === 'list' ? (
        <ListView ref_={ref_} onDeleted={onDeleted} />
      ) : (
        <section class="card">
          <WeekCalendar key={`cal:${ref_.cycleId}/${ref_.week}`} ref_={ref_} />
        </section>
      )}
      <BlocksSection
        key={`blocks:${ref_.cycleId}/${ref_.week}`}
        cycleId={ref_.cycleId}
        week={ref_.week}
      />
    </section>
  );
}
