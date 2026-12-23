import { signal } from '@preact/signals';
import { useEffect, useMemo } from 'preact/hooks';
import { t } from '../../core/i18n/i18n';
import { navigate, route } from '../../core/ui/router';
import { BalanceScreen } from './BalanceScreen';
import { EntryScreen } from './EntryScreen';
import { FinanceContext, type FinanceServices } from './finance-context';

const TABS = [
  { key: 'entry', path: '/finance' },
  { key: 'balance', path: '/finance/balance' },
] as const;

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
  const tab = path === '/finance/balance' ? 'balance' : 'entry';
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
      <section class="finance">{tab === 'balance' ? <BalanceScreen /> : <EntryScreen />}</section>
    </FinanceContext.Provider>
  );
}
