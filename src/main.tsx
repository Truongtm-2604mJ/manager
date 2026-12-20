import { signal } from '@preact/signals';
import { render } from 'preact';
import { App } from './app/App';
import { bootPlan } from './app/boot';
import { holdTabLock } from './app/tab-lock';
import { watchViewport } from './app/viewport';
import './styles.css';

watchViewport();

const waiting = signal(false);
const services = holdTabLock('manager.app', () => {
  waiting.value = true;
}).then(() => {
  waiting.value = false;
  return bootPlan();
});

render(<App services={services} waiting={waiting} />, document.getElementById('app')!);
