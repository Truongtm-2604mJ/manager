import { signal } from '@preact/signals';
import { render } from 'preact';
import { App } from './app/App';
import { bootPlan } from './app/boot';
import { bootFinance } from './app/boot-finance';
import { holdTabLock } from './app/tab-lock';
import { watchViewport } from './app/viewport';
import { installBackHandler } from './core/ui/back';
import { DEFAULT_ROUTE } from './core/ui/router';
import './styles.css';

watchViewport();
void installBackHandler((path) => (path.startsWith('/finance') ? '/finance' : DEFAULT_ROUTE));

const waiting = signal(false);
const locked = holdTabLock('manager.app', () => {
  waiting.value = true;
}).then(() => {
  waiting.value = false;
});
const services = locked.then(() => bootPlan());
const finance = locked.then(() => bootFinance());

render(
  <App services={services} finance={finance} waiting={waiting} />,
  document.getElementById('app')!,
);
