import { signal } from '@preact/signals';
import type { Notifier } from '../core/notify';
import { navigate } from '../core/ui/router';
import type { PlanCtx } from '../plan/service/context';
import { planReminders } from '../plan/service/reminders';
import type { ReminderHandle, ReminderStatus } from '../plan/ui/plan-context';

export type { ReminderHandle, ReminderStatus };

const DEBOUNCE_MS = 2000;

/** Thời gian đến nửa đêm địa phương kế tiếp, cộng 1 giây để chắc chắn đã sang ngày mới. */
function untilMidnight(now: Date): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
  return Math.max(1000, next.getTime() - now.getTime());
}

/**
 * Hẹn lại nhắc việc khi bắt đầu, sau mỗi thay đổi dữ liệu (gộp 2 giây), lúc nửa đêm và khi quay lại ứng dụng.
 * Các lần hẹn chạy lần lượt; lỗi chỉ ghi vào `status.error`.
 */
export function startReminders(opts: {
  ctx: PlanCtx;
  notifier: Notifier;
  now?: () => Date;
  debounceMs?: number;
}): ReminderHandle {
  const { ctx, notifier } = opts;
  const now = opts.now ?? ctx.now;
  const debounceMs = opts.debounceMs ?? DEBOUNCE_MS;
  const status = signal<ReminderStatus>({ scheduled: 0, next: null, error: null });
  let stopped = false;
  let debounce: ReturnType<typeof setTimeout> | undefined;
  let midnight: ReturnType<typeof setTimeout> | undefined;
  let chain: Promise<void> = Promise.resolve();
  let queued: Promise<void> | null = null;

  async function run(): Promise<void> {
    if (stopped) return;
    try {
      const list = planReminders(ctx, now());
      await notifier.replaceAll(
        list.map(({ id, at, title, body, route }) => ({ id, at, title, body, route })),
      );
      if (stopped) return;
      const next = list.reduce<Date | null>((m, r) => (m && m <= r.at ? m : r.at), null);
      status.value = { scheduled: list.length, next, error: null };
    } catch (e) {
      if (stopped) return;
      const code = e instanceof Error && 'code' in e ? String((e as { code: unknown }).code) : '';
      // Bản Android đã hủy các lần hẹn cũ trước khi lỗi, nên không còn nhắc nào đang hẹn.
      status.value = { scheduled: 0, next: null, error: code || 'notify.failed' };
    }
  }

  /** Chạy lần lượt; nếu đã có một lần đang chờ tới lượt thì dùng chung lần đó. */
  function refresh(): Promise<void> {
    if (stopped) return Promise.resolve();
    if (queued) return queued;
    const p = chain.then(() => {
      queued = null;
      return run();
    });
    queued = p;
    chain = p;
    return p;
  }

  const refreshQuietly = (): void => void refresh();

  function armMidnight(): void {
    midnight = setTimeout(() => {
      refreshQuietly();
      armMidnight();
    }, untilMidnight(now()));
  }

  const onVisible = (): void => {
    if (document.visibilityState === 'visible') refreshQuietly();
  };

  const unsubscribe = ctx.store.subscribe(() => {
    if (stopped) return;
    clearTimeout(debounce);
    debounce = setTimeout(refreshQuietly, debounceMs);
  });
  const offOpen = notifier.onOpen((route) => {
    if (!stopped) navigate(route);
  });
  document.addEventListener('visibilitychange', onVisible);
  armMidnight();
  refreshQuietly();

  return {
    notifier,
    status,
    refresh,
    stop() {
      if (stopped) return;
      stopped = true;
      clearTimeout(debounce);
      clearTimeout(midnight);
      unsubscribe();
      offOpen();
      document.removeEventListener('visibilitychange', onVisible);
    },
  };
}
