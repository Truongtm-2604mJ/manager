import { signal } from '@preact/signals';
import { useEffect, useMemo } from 'preact/hooks';
import { t } from '../../core/i18n/i18n';
import { isYmd } from '../../core/util/date';
import { navigate, route } from '../../core/ui/router';
import { settings } from '../service/context';
import { Link } from './common';
import { PlanServicesContext, type PlanServices } from './plan-context';
import { applyTheme } from './theme';
import { DayReviewScreen } from './DayReviewScreen';
import { PlanDayScreen } from './PlanDayScreen';
import { TodayScreen } from './TodayScreen';
import { SettingsScreen } from './SettingsScreen';
import { CycleScreen } from './cycle/CycleScreen';
import { CycleReviewScreen } from './cycle/CycleReviewScreen';
import { CyclesScreen } from './cycle/CyclesScreen';
import { GoalScreen } from './cycle/GoalScreen';
import { TacticScreen } from './cycle/TacticScreen';
import { DiaryEntryScreen } from './diary/DiaryEntryScreen';
import { DiaryScreen } from './diary/DiaryScreen';
import { LifeScreen } from './life/LifeScreen';
import { LongGoalScreen } from './life/LongGoalScreen';
import { useWeekRef } from './week/use-week';
import { WeekReviewScreen } from './week/WeekReviewScreen';
import { WeekScreen } from './week/WeekScreen';

/** Chỉ báo đồng bộ: chữ, không chỉ màu. Ẩn khi chưa kết nối. */
function SyncIndicator({ runner }: { runner: PlanServices['runner'] }) {
  const st = runner.state.value;
  const kind = !st.connected
    ? 'local'
    : st.running
      ? 'running'
      : st.status?.lastError
        ? 'error'
        : 'idle';
  const tone = kind === 'error' ? 'off' : kind === 'local' ? '' : 'on';
  return (
    <span
      class={`pill sync-indicator sync-${kind} ${tone}`}
      data-testid="sync-indicator"
      aria-live="polite"
    >
      {t(`plan.settings.status.indicator.${kind}`)}
    </span>
  );
}

/** Ảnh nền cố định phía sau, phủ màu nền hiện tại để chữ dễ đọc. */
export function WallpaperLayer({ wallpaper }: { wallpaper: PlanServices['wallpaper'] }) {
  const { image, dim } = wallpaper.state.value;
  if (!image) return null;
  return (
    <div class="wall" aria-hidden="true" style={{ backgroundImage: `url("${image}")` }}>
      <div class="wall-dim" style={{ opacity: dim / 100 }} />
    </div>
  );
}

type TabKey = 'today' | 'week' | 'cycles' | 'life' | 'diary' | 'settings';
const TABS: { key: Exclude<TabKey, 'settings'>; path: string }[] = [
  { key: 'today', path: '/plan/today' },
  { key: 'week', path: '/plan/week' },
  { key: 'cycles', path: '/plan/cycles' },
  { key: 'life', path: '/plan/life' },
  { key: 'diary', path: '/plan/diary' },
];

/** Thẻ đang sáng theo đường dẫn; màn con (mục tiêu, nhiệm vụ…) thuộc thẻ cha của nó. */
function tabOf(path: string): TabKey {
  if (/^\/plan\/week(\/|$)/.test(path)) return 'week';
  if (/^\/plan\/(cycles?|goal|tactic)(\/|$)/.test(path)) return 'cycles';
  if (/^\/plan\/(life|longgoal)(\/|$)/.test(path)) return 'life';
  if (/^\/plan\/diary(\/|$)/.test(path)) return 'diary';
  if (/^\/plan\/settings(\/|$)/.test(path)) return 'settings';
  return 'today';
}

/** Tổng kết tuần theo đường dẫn; chu kỳ không có thì báo thân thiện. */
function WeekReviewRoute({ path }: { path: string }) {
  const ref_ = useWeekRef(path);
  if (ref_.missing) {
    return (
      <section class="week">
        <h1>{t('plan.week.reviewTitle')}</h1>
        <p role="alert">{t('plan.week.unknownCycle')}</p>
        <a
          href="#/plan/cycles"
          class="quick-link"
          onClick={(e) => {
            e.preventDefault();
            navigate('/plan/cycles');
          }}
        >
          {t('plan.week.goCycles')}
        </a>
      </section>
    );
  }
  return (
    <WeekReviewScreen
      key={`${ref_.cycleId}/${ref_.week}`}
      cycleId={ref_.cycleId}
      week={ref_.week}
    />
  );
}

export function PlanApp({ services }: { services: PlanServices }) {
  const version = useMemo(() => signal(0), []);
  useEffect(
    () =>
      services.ctx.store.subscribe(() => {
        version.value++;
      }),
    [services, version],
  );
  const s = settings(services.ctx);
  useEffect(() => applyTheme(s), [s.theme, s.color, s.fontScale]);
  void version.value;

  const path = route.value;
  const planMatch = /^\/plan\/day\/([^/]+)\/plan$/.exec(path);
  const planDate = planMatch && isYmd(planMatch[1]) ? planMatch[1] : null;
  const reviewMatch = /^\/plan\/day\/([^/]+)\/review$/.exec(path);
  const reviewDate = reviewMatch && isYmd(reviewMatch[1]) ? reviewMatch[1] : null;
  const weekReview = /^\/plan\/week\/[\w-]+\/\d+\/review$/.test(path);
  const lifeMatch = /^\/plan\/life(?:\/([\w-]+))?$/.exec(path);
  const cycleReviewMatch = /^\/plan\/cycle\/([\w-]+)\/review$/.exec(path);
  const cycleMatch = /^\/plan\/cycle\/([\w-]+)$/.exec(path);
  const goalMatch = /^\/plan\/goal\/([\w-]+)$/.exec(path);
  const tacticMatch = /^\/plan\/tactic\/([\w-]+)$/.exec(path);
  const longGoalMatch = /^\/plan\/longgoal\/([\w-]+)$/.exec(path);
  const diaryMatch = /^\/plan\/diary\/([^/]+)$/.exec(path);
  const diaryDate = diaryMatch && isYmd(diaryMatch[1]) ? diaryMatch[1] : null;
  const onSettings = path === '/plan/settings';
  const tab = tabOf(path);
  return (
    <PlanServicesContext.Provider value={{ ...services, version }}>
      <WallpaperLayer wallpaper={services.wallpaper} />
      <div class="top" role="banner">
        <div class="top-title">
          <span class="app-title">
            {t('app.title')} · {t('app.module.plan')}
          </span>
          <SyncIndicator runner={services.runner} />
        </div>
        <button
          type="button"
          class="gear"
          aria-label={t('plan.nav.settings')}
          aria-current={tab === 'settings' ? 'page' : undefined}
          onClick={() => navigate('/plan/settings')}
        >
          <span aria-hidden="true">⚙</span>
        </button>
      </div>
      <nav class="subtabs" aria-label={t('app.module.plan')}>
        {TABS.map((item) => (
          <a
            key={item.key}
            href={`#${item.path}`}
            class="subtab"
            aria-current={tab === item.key ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              navigate(item.path);
            }}
          >
            {t(`plan.nav.${item.key}`)}
          </a>
        ))}
      </nav>
      <section class="plan">
        {onSettings ? (
          <SettingsScreen />
        ) : planDate ? (
          <PlanDayScreen key={planDate} date={planDate} />
        ) : reviewDate ? (
          <DayReviewScreen key={reviewDate} date={reviewDate} />
        ) : weekReview ? (
          <WeekReviewRoute path={path} />
        ) : tab === 'week' ? (
          <WeekScreen />
        ) : path === '/plan/cycles' ? (
          <CyclesScreen />
        ) : cycleReviewMatch ? (
          <CycleReviewScreen key={cycleReviewMatch[1]} id={cycleReviewMatch[1]} />
        ) : cycleMatch ? (
          <CycleScreen key={cycleMatch[1]} id={cycleMatch[1]} />
        ) : goalMatch ? (
          <GoalScreen key={goalMatch[1]} id={goalMatch[1]} />
        ) : tacticMatch ? (
          <TacticScreen key={tacticMatch[1]} id={tacticMatch[1]} />
        ) : lifeMatch ? (
          <LifeScreen focusId={lifeMatch[1]} />
        ) : longGoalMatch ? (
          <LongGoalScreen key={longGoalMatch[1]} id={longGoalMatch[1]} />
        ) : path === '/plan/diary' ? (
          <DiaryScreen />
        ) : diaryMatch ? (
          diaryDate ? (
            <DiaryEntryScreen key={diaryDate} date={diaryDate} />
          ) : (
            <section class="diary">
              <h1>{t('plan.diary.title')}</h1>
              <p role="alert">{t('plan.diary.badDate')}</p>
              <Link to="/plan/diary">{t('plan.diary.back')}</Link>
            </section>
          )
        ) : tab !== 'today' ? (
          // Màn thật thay chỗ giữ này ở các tác vụ sau.
          <h1>{t(`plan.nav.${tab}`)}</h1>
        ) : path.startsWith('/plan/day/') ? (
          <h1>
            {path.endsWith('/review') ? t('plan.today.reviewDay') : t('plan.today.planToday')}
          </h1>
        ) : (
          <TodayScreen />
        )}
      </section>
    </PlanServicesContext.Provider>
  );
}
