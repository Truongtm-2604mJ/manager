import { useState } from 'preact/hooks';
import { FinanceHome } from '../finance/FinanceHome';
import { PlanHome } from '../plan/PlanHome';
import { MODULES, type ModuleId } from './modules';
import { versionLabel } from './version';

const STORAGE_KEY = 'manager.module';

function loadModule(): ModuleId {
  const saved = localStorage.getItem(STORAGE_KEY);
  return MODULES.find((m) => m.id === saved)?.id ?? 'plan';
}

export function App() {
  const [active, setActive] = useState<ModuleId>(loadModule);

  const select = (id: ModuleId) => {
    setActive(id);
    localStorage.setItem(STORAGE_KEY, id);
  };

  return (
    <div class="app">
      <div class="tabs" role="tablist">
        {MODULES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="tab"
            class="tab"
            aria-selected={m.id === active}
            onClick={() => select(m.id)}
          >
            {m.label}
          </button>
        ))}
      </div>
      <main class="content">{active === 'plan' ? <PlanHome /> : <FinanceHome />}</main>
      <footer class="version">{versionLabel()}</footer>
    </div>
  );
}
