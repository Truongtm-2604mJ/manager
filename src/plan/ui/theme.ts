import type { Settings } from '../model/settings';

/** Đặt `data-theme` (system | light | dark) và cỡ chữ gốc theo tỉ lệ. */
export function applyTheme(s: Pick<Settings, 'theme' | 'fontScale'>): void {
  const el = document.documentElement;
  el.dataset.theme = s.theme;
  el.style.fontSize = `${Math.round(s.fontScale * 100)}%`;
}
