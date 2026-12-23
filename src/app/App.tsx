import type { ReadonlySignal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import { t } from '../core/i18n/i18n';
import { navigate, route } from '../core/ui/router';
import { FinanceApp } from '../finance/ui/FinanceApp';
import type { FinanceServices } from '../finance/ui/finance-context';
import { settings } from '../plan/service/context';
import { applyTheme } from '../plan/ui/theme';
import { errorText } from '../plan/ui/errors';
import { PlanApp, WallpaperLayer } from '../plan/ui/PlanApp';
import type { PlanServices } from '../plan/ui/plan-context';
import { MODULES, type ModuleId } from './modules';
import { versionLabel } from '../core/version';

const HOME: Record<ModuleId, string> = { plan: '/plan/today', finance: '/finance' };

type Loaded<S> =
  { state: 'loading' } | { state: 'ready'; services: S } | { state: 'error'; error: unknown };

function useLoaded<S>(p: Promise<S> | undefined): Loaded<S> {
  const [loaded, setLoaded] = useState<Loaded<S>>({ state: 'loading' });
  useEffect(() => {
    if (!p) return;
    let live = true;
    p.then(
      (s) => live && setLoaded({ state: 'ready', services: s }),
      (error) => live && setLoaded({ state: 'error', error }),
    );
    return () => {
      live = false;
    };
  }, [p]);
  return loaded;
}

function ErrorView({ error }: { error: unknown }) {
  const e = errorText(error);
  return (
    <p role="alert">
      {e.message}
      {e.code ? <small> ({e.code})</small> : null}
    </p>
  );
}

export function App({
  services,
  finance,
  waiting,
}: {
  services: Promise<PlanServices>;
  finance?: Promise<FinanceServices>;
  /** Đúng khi tab khác đang giữ khóa. */
  waiting?: ReadonlySignal<boolean>;
}) {
  const loaded = useLoaded(services);
  const fin = useLoaded(finance);
  // Màu và cỡ chữ của Cài đặt áp cả khi mở thẳng vào Chi tiêu (PlanApp chưa dựng).
  useEffect(() => {
    if (loaded.state === 'ready') applyTheme(settings(loaded.services.ctx));
  }, [loaded]);

  const active: ModuleId = route.value.startsWith('/finance') ? 'finance' : 'plan';

  let body;
  if (loaded.state === 'ready') {
    if (active === 'plan') body = <PlanApp services={loaded.services} />;
    else if (fin.state === 'ready') {
      body = (
        <>
          <WallpaperLayer wallpaper={loaded.services.wallpaper} />
          <FinanceApp services={fin.services} />
        </>
      );
    } else if (fin.state === 'error') body = <ErrorView error={fin.error} />;
    else body = <p role="status">{t('app.loading')}</p>;
  } else if (loaded.state === 'error') {
    body = <ErrorView error={loaded.error} />;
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
