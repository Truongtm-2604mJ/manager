import { signal } from '@preact/signals';
import { useEffect, useMemo } from 'preact/hooks';
import { t } from '../../core/i18n/i18n';
import { navigate, route } from '../../core/ui/router';
import { SyncIndicator } from '../../core/ui/SheetSection';
import { BalanceScreen } from './BalanceScreen';
import { EntryScreen } from './EntryScreen';
import { FundScreen } from './FundScreen';
import { MonthScreen } from './MonthScreen';
import { SettingsScreen } from './SettingsScreen';
import { StatsScreen } from './StatsScreen';
import { FinanceContext, type FinanceServices } from './finance-context';

const TABS = [
  { key: 'entry', path: '/finance', icon: '✎' },
  { key: 'balance', path: '/finance/balance', icon: '◔' },
  { key: 'stats', path: '/finance/stats', icon: '▤' },
  { key: 'month', path: '/finance/month', icon: '◷' },
  { key: 'funds', path: '/finance/funds', icon: '◈' },
] as const;
const SETTINGS = '/finance/settings';
type TabKey = (typeof TABS)[number]['key'] | 'settings';

export function FinanceApp({ services }: { services: FinanceServices }) {
  const version = useMemo(() => signal(0), []);
  useEffect(
    () =>
      services.ctx.store.subscribe(() => {
        version.value++;
      }),
    [services, version],
  );
  const path = route.value;
  const tab: TabKey =
    path === SETTINGS ? 'settings' : (TABS.find((x) => x.path === path)?.key ?? 'entry');
  return (
    <FinanceContext.Provider value={{ ...services, version }}>
      <div class="top" role="banner">
        <div class="top-title">
          <span class="app-title">
            {t('app.title')} · {t('app.module.finance')}
          </span>
          {services.runner ? <SyncIndicator runner={services.runner} /> : null}
          <button
            type="button"
            class="ib fin-gear"
            aria-label={t('finance.settings.open')}
            title={t('finance.settings.open')}
            aria-pressed={tab === 'settings'}
            onClick={() => navigate(tab === 'settings' ? '/finance' : SETTINGS)}
          >
            <span aria-hidden="true">⚙</span>
          </button>
        </div>
      </div>
      <nav class="subtabs fin-tabs" aria-label={t('finance.nav')}>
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
            <span class="subtab-icon" aria-hidden="true">
              {item.icon}
            </span>
            <span>{t(`finance.tab.${item.key}`)}</span>
          </a>
        ))}
      </nav>
      <section class="finance">
        {tab === 'settings' ? (
          <SettingsScreen runner={services.runner} />
        ) : tab === 'balance' ? (
          <BalanceScreen />
        ) : tab === 'stats' ? (
          <StatsScreen />
        ) : tab === 'month' ? (
          <MonthScreen />
        ) : tab === 'funds' ? (
          <FundScreen />
        ) : (
          <EntryScreen />
        )}
      </section>
    </FinanceContext.Provider>
  );
}
