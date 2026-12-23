// Định tuyến theo `location.hash`: một tín hiệu `route` (đường dẫn không có dấu `#`), `navigate` đẩy lịch sử.
import { signal, type ReadonlySignal } from '@preact/signals';

export const DEFAULT_ROUTE = '/plan/today';

const ROUTES = [
  /^\/plan\/today(\/\d{4}-\d{2}-\d{2})?$/,
  /^\/plan\/day\/\d{4}-\d{2}-\d{2}\/(plan|review)$/,
  /^\/plan\/settings$/,
  /^\/plan\/week$/,
  /^\/plan\/week\/[\w-]+\/([1-9]|1[0-2])\/review$/,
  /^\/plan\/week\/[\w-]+\/([1-9]|1[0-3])$/,
  /^\/plan\/cycles$/,
  /^\/plan\/cycle\/[\w-]+(\/review)?$/,
  /^\/plan\/(goal|tactic|longgoal)\/[\w-]+$/,
  /^\/plan\/life(\/[\w-]+)?$/,
  /^\/plan\/diary(\/\d{4}-\d{2}-\d{2})?$/,
  /^\/finance(\/(balance|stats|month|funds|settings))?$/,
];

const normalize = (path: string): string =>
  ROUTES.some((r) => r.test(path)) ? path : DEFAULT_ROUTE;

const current = (): string => location.hash.replace(/^#/, '');

const state = signal<string>(normalize(current()));
export const route: ReadonlySignal<string> = state;

function sync(): void {
  const raw = current();
  const ok = normalize(raw);
  // Đường lạ hoặc trống: thay mục lịch sử hiện tại để nút Back không quay lại đường lạ.
  if (ok !== raw) history.replaceState(null, '', '#' + ok);
  state.value = ok;
}

// Độ sâu điều hướng trong ứng dụng: `navigate` (đổi hash) cộng 1; hashchange không do `navigate`
// (nút Back của trình duyệt) trừ 1. `canGoBack()` cho biết có mục lịch sử của chính ứng dụng để quay về.
let depth = 0;
let pending = 0;

export function canGoBack(): boolean {
  return depth > 0;
}

if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => {
    if (pending > 0) pending--;
    else depth = Math.max(0, depth - 1);
    sync();
  });
  sync();
}

/** `replace`: thay mục lịch sử hiện tại (không thêm mục, không đổi độ sâu Back). */
export function navigate(path: string, opts?: { replace?: boolean }): void {
  const ok = normalize(path);
  if (current() === ok) {
    state.value = ok;
    return;
  }
  if (opts?.replace) {
    history.replaceState(null, '', '#' + ok);
    state.value = ok;
    return;
  }
  pending++;
  depth++;
  location.hash = '#' + ok;
  state.value = ok;
}
