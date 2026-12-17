// Định tuyến theo `location.hash`: một tín hiệu `route` (đường dẫn không có dấu `#`), `navigate` đẩy lịch sử.
import { signal, type ReadonlySignal } from '@preact/signals';

export const DEFAULT_ROUTE = '/plan/today';

const ROUTES = [
  /^\/plan\/today$/,
  /^\/plan\/day\/\d{4}-\d{2}-\d{2}\/(plan|review)$/,
  /^\/plan\/settings$/,
  /^\/finance$/,
  // Tạm thời, chỉ khi phát triển (bỏ ở Task 7): nạp dữ liệu mẫu rồi về Hôm nay.
  ...(import.meta.env.DEV ? [/^\/plan\/dev\/sample$/] : []),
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

if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', sync);
  sync();
}

export function navigate(path: string): void {
  const ok = normalize(path);
  if (current() === ok) {
    state.value = ok;
    return;
  }
  location.hash = '#' + ok;
  state.value = ok;
}
