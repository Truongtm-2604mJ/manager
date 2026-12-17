import type { Notifier, NotifyItem, NotifyStatus } from './types';

export interface MemoryNotifier extends Notifier {
  calls: { replaceAll: NotifyItem[][]; test: [string, string][]; request: number };
  /** Giả lập người dùng bấm vào một thông báo. */
  open(route: string): void;
}

/** Bản giả cho test: ghi lại các lần gọi. */
export function createMemoryNotifier(
  initial: NotifyStatus = { permission: 'granted' },
): MemoryNotifier {
  let state = initial;
  const listeners = new Set<(route: string) => void>();
  const calls: MemoryNotifier['calls'] = { replaceAll: [], test: [], request: 0 };
  return {
    calls,
    support: () => 'native',
    status: async () => state,
    request: async () => {
      calls.request += 1;
      state = { ...state, permission: 'granted' };
      return true;
    },
    replaceAll: async (list) => {
      calls.replaceAll.push([...list]);
    },
    test: async (title, body) => {
      calls.test.push([title, body]);
    },
    onOpen: (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    open: (route) => {
      for (const cb of [...listeners]) cb(route);
    },
  };
}
