import type { ReadonlySignal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import { t } from '../core/i18n/i18n';
import { navigate, route } from '../core/ui/router';
import { FinanceHome } from '../finance/FinanceHome';
import { errorText } from '../plan/ui/errors';
import { PlanApp } from '../plan/ui/PlanApp';
import type { PlanServices } from '../plan/ui/plan-context';
import { MODULES, type ModuleId } from './modules';
import { versionLabel } from '../core/version';

const HOME: Record<ModuleId, string> = { plan: '/plan/today', finance: '/finance' };

type Loaded =
  | { state: 'loading' }
  | { state: 'ready'; services: PlanServices }
  | { state: 'error'; error: unknown };

export function App({
  services,
  waiting,
}: {
  services: Promise<PlanServices>;
  /** Đúng khi tab khác đang giữ khóa. */
  waiting?: ReadonlySignal<boolean>;
}) {
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  useEffect(() => {
    let live = true;
    services.then(
      (s) => live && setLoaded({ state: 'ready', services: s }),
      (error) => live && setLoaded({ state: 'error', error }),
    );
    return () => {
      live = false;
    };
  }, [services]);

  const active: ModuleId = route.value.startsWith('/finance') ? 'finance' : 'plan';

  let body;
  if (loaded.state === 'ready') {
    body = active === 'plan' ? <PlanApp services={loaded.services} /> : <FinanceHome />;
  } else if (loaded.state === 'error') {
    const e = errorText(loaded.error);
    body = (
      <p role="alert">
        {e.message}
        {e.code ? <small> ({e.code})</small> : null}
      </p>
    );
  } else if (waiting?.value) {
    body = <p role="status">{t('app.waiting')}</p>;
  } else {
    body = <p role="status">{t('app.loading')}</p>;
  }

  return (
    <div class="app">
      <main class="content">{body}</main>
      <footer class="version">{versionLabel()}</footer>
      <nav class="bottom-bar" aria-label={t('app.moduleNav')}>
        {[...MODULES].reverse().map((m) => (
          <a
            key={m.id}
            href={`#${HOME[m.id]}`}
            class="bar-item"
            aria-current={m.id === active ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              navigate(HOME[m.id]);
            }}
          >
            <span class="bar-icon" aria-hidden="true">
              {m.icon}
            </span>
            {t(m.labelKey)}
          </a>
        ))}
      </nav>
    </div>
  );
}
