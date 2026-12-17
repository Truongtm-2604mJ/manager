import { REQUEST_TIMEOUT_MS, requestWithTimeout, type NotifierOptions } from './timeout';
import type { Notifier, NotifyItem, NotifyStatus } from './types';

const WINDOW_MS = 24 * 3600_000;

function api(): typeof Notification | undefined {
  return typeof Notification === 'undefined' ? undefined : Notification;
}

/** Bản trình duyệt: Notification API và bộ hẹn giờ khi trang còn mở. Chỉ để thử trên máy tính. */
export function createWebNotifier(opts: NotifierOptions = {}): Notifier {
  const requestTimeoutMs = opts.requestTimeoutMs ?? REQUEST_TIMEOUT_MS;
  let timers: ReturnType<typeof setTimeout>[] = [];
  const listeners = new Set<(route: string) => void>();

  const show = (title: string, body: string, route?: string): void => {
    const N = api();
    if (!N || N.permission !== 'granted') return;
    const n = new N(title, { body });
    n.onclick = () => {
      try {
        window.focus();
      } catch {
        // không focus được thì vẫn điều hướng
      }
      if (route !== undefined) for (const cb of [...listeners]) cb(route);
      n.close();
    };
  };

  return {
    support: () => (api() ? 'web' : 'none'),
    async status(): Promise<NotifyStatus> {
      const N = api();
      if (!N) return { permission: 'denied', exact: undefined };
      const p = N.permission;
      return { permission: p === 'default' ? 'prompt' : p, exact: undefined };
    },
    async request(onLate) {
      const N = api();
      if (!N) return false;
      return requestWithTimeout(
        N.requestPermission().then((a) => a === 'granted'),
        requestTimeoutMs,
        onLate,
      );
    },
    async replaceAll(list: readonly NotifyItem[]) {
      for (const t of timers) clearTimeout(t);
      timers = [];
      if (!api()) return;
      const now = Date.now();
      for (const it of list) {
        const wait = it.at.getTime() - now;
        if (wait < 0 || wait > WINDOW_MS) continue;
        timers.push(setTimeout(() => show(it.title, it.body, it.route), wait));
      }
    },
    async test(title, body) {
      show(title, body);
    },
    onOpen(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
  };
}
