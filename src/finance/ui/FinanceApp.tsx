import { signal } from '@preact/signals';
import { useEffect, useMemo } from 'preact/hooks';
import { t } from '../../core/i18n/i18n';
import { navigate, route } from '../../core/ui/router';
import { BalanceScreen } from './BalanceScreen';
import { EntryScreen } from './EntryScreen';
import { FundScreen } from './FundScreen';
import { MonthScreen } from './MonthScreen';
import { StatsScreen } from './StatsScreen';
import { FinanceContext, type FinanceServices } from './finance-context';

const TABS = [
  { key: 'entry', path: '/finance' },
  { key: 'balance', path: '/finance/balance' },
  { key: 'stats', path: '/finance/stats' },
  { key: 'month', path: '/finance/month' },
  { key: 'funds', path: '/finance/funds' },
] as const;
type TabKey = (typeof TABS)[number]['key'];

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
  const tab: TabKey = TABS.find((x) => x.path === path)?.key ?? 'entry';
  return (
    <FinanceContext.Provider value={{ ...services, version }}>
      <div class="top" role="banner">
        <div class="top-title">
          <span class="app-title">
            {t('app.title')} · {t('app.module.finance')}
          </span>
        </div>
      </div>
      <nav class="subtabs" aria-label={t('finance.nav')}>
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
            {t(`finance.tab.${item.key}`)}
          </a>
        ))}
      </nav>
      <section class="finance">
        {tab === 'balance' ? (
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
