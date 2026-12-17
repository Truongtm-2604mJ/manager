import { signal } from '@preact/signals';
import { useEffect, useMemo } from 'preact/hooks';
import { t } from '../../core/i18n/i18n';
import { isYmd } from '../../core/util/date';
import { navigate, route } from '../../core/ui/router';
import { settings } from '../service/context';
import { PlanServicesContext, type PlanServices } from './plan-context';
import { applyTheme } from './theme';
import { DayReviewScreen } from './DayReviewScreen';
import { PlanDayScreen } from './PlanDayScreen';
import { TodayScreen } from './TodayScreen';
import { SettingsScreen } from './SettingsScreen';

/** Chỉ báo đồng bộ: chữ, không chỉ màu. Ẩn khi chưa kết nối. */
function SyncIndicator({ runner }: { runner: PlanServices['runner'] }) {
  const st = runner.state.value;
  if (!st.connected) return null;
  const kind = st.running ? 'running' : st.status?.lastError ? 'error' : 'idle';
  return (
    <p class={`sync-indicator sync-${kind}`} data-testid="sync-indicator" role="status">
      {t(`plan.settings.status.indicator.${kind}`)}
    </p>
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
  useEffect(() => applyTheme(s), [s.theme, s.fontScale]);
  void version.value;

  const path = route.value;
  const planMatch = /^\/plan\/day\/([^/]+)\/plan$/.exec(path);
  const planDate = planMatch && isYmd(planMatch[1]) ? planMatch[1] : null;
  const reviewMatch = /^\/plan\/day\/([^/]+)\/review$/.exec(path);
  const reviewDate = reviewMatch && isYmd(reviewMatch[1]) ? reviewMatch[1] : null;
  const onSettings = path === '/plan/settings';
  return (
    <PlanServicesContext.Provider value={{ ...services, version }}>
      <section class="plan">
        <SyncIndicator runner={services.runner} />
        {onSettings ? (
          <SettingsScreen />
        ) : planDate ? (
          <PlanDayScreen key={planDate} date={planDate} />
        ) : reviewDate ? (
          <DayReviewScreen key={reviewDate} date={reviewDate} />
        ) : path.startsWith('/plan/day/') ? (
          <h1>
            {path.endsWith('/review') ? t('plan.today.reviewDay') : t('plan.today.planToday')}
          </h1>
        ) : (
          <TodayScreen />
        )}
      </section>
      <nav class="bottom-bar" aria-label={t('app.module.plan')}>
        <a
          href="#/plan/today"
          class="bar-item"
          aria-current={!onSettings ? 'page' : undefined}
          onClick={(e) => {
            e.preventDefault();
            navigate('/plan/today');
          }}
        >
          {t('plan.nav.today')}
        </a>
        <a
          href="#/plan/settings"
          class="bar-item"
          aria-current={onSettings ? 'page' : undefined}
          onClick={(e) => {
            e.preventDefault();
            navigate('/plan/settings');
          }}
        >
          {t('plan.nav.settings')}
        </a>
      </nav>
    </PlanServicesContext.Provider>
  );
}
