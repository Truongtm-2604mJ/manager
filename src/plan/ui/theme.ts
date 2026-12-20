import type { Settings } from '../model/settings';

/** Đặt `data-theme` (system | light | dark), `data-color` và cỡ chữ gốc theo tỉ lệ. */
export function applyTheme(s: Pick<Settings, 'theme' | 'color' | 'fontScale'>): void {
  const el = document.documentElement;
  el.dataset.theme = s.theme;
  el.dataset.color = s.color;
  el.style.fontSize = `${Math.round(s.fontScale * 100)}%`;
}
