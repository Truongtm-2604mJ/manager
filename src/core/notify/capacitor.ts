import { t } from '../i18n/i18n';
import { REQUEST_TIMEOUT_MS, requestWithTimeout, type NotifierOptions } from './timeout';
import { CHANNEL_ID, type Notifier, type NotifyItem, type NotifyStatus } from './types';

type Plugin = (typeof import('@capacitor/local-notifications'))['LocalNotifications'];

const IDS_KEY = 'manager.notify.ids';

function loadIds(): number[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(IDS_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((x): x is number => typeof x === 'number') : [];
  } catch {
    return [];
  }
}

function saveIds(ids: number[]): void {
  try {
    localStorage.setItem(IDS_KEY, JSON.stringify(ids));
  } catch {
    // bộ nhớ bị chặn: lần sau coi như chưa hẹn gì
  }
}

/** Hẹn nền không bao giờ được mở màn hình cài đặt: chỉ hẹn chính xác khi đã được cấp quyền. */
async function exactGranted(p: Plugin): Promise<boolean> {
  try {
    return (await p.checkExactNotificationSetting()).exact_alarm === 'granted';
  } catch {
    return false;
  }
}

function fail(e: unknown): Error {
  return e instanceof Error ? e : new Error(String(e));
}

/** Bản Android: `@capacitor/local-notifications`, nạp khi dùng lần đầu. */
export function createCapacitorNotifier(opts: NotifierOptions = {}): Notifier {
  const requestTimeoutMs = opts.requestTimeoutMs ?? REQUEST_TIMEOUT_MS;
  let plugin: Promise<Plugin> | undefined;
  let channel: Promise<void> | undefined;

  const load = (): Promise<Plugin> =>
    (plugin ??= import('@capacitor/local-notifications').then((m) => m.LocalNotifications));

  const ensureChannel = (p: Plugin): Promise<void> => {
    channel ??= p
      .createChannel({
        id: CHANNEL_ID,
        name: t('common.notify.channelName'),
        importance: 5,
        vibration: true,
        visibility: 1,
      })
      .catch((e: unknown) => {
        channel = undefined;
        throw e;
      });
    return channel;
  };

  const run = async <T>(fn: (p: Plugin) => Promise<T>): Promise<T> => {
    try {
      return await fn(await load());
    } catch (e) {
      throw fail(e);
    }
  };

  return {
    support: () => 'native',
    status: () =>
      run(async (p): Promise<NotifyStatus> => {
        const perm = (await p.checkPermissions()).display;
        const permission = perm === 'granted' ? 'granted' : perm === 'denied' ? 'denied' : 'prompt';
        let exact: NotifyStatus['exact'];
        try {
          const e = (await p.checkExactNotificationSetting()).exact_alarm;
          exact = e === 'granted' ? 'granted' : 'denied';
        } catch {
          exact = undefined;
        }
        return { permission, exact };
      }),
    request: (onLate) =>
      run(async (p) =>
        requestWithTimeout(
          p.requestPermissions().then((r) => r.display === 'granted'),
          requestTimeoutMs,
          onLate,
        ),
      ),
    replaceAll: (list: readonly NotifyItem[]) =>
      run(async (p) => {
        await ensureChannel(p);
        const exact = await exactGranted(p);
        const mine = new Set(loadIds());
        const pending = (await p.getPending()).notifications;
        const stale = pending.filter((n) => mine.has(n.id)).map((n) => ({ id: n.id }));
        if (stale.length > 0) await p.cancel({ notifications: stale });
        // Lưu id mới trước khi hẹn: nếu hẹn lỗi giữa chừng thì lần sau vẫn hủy được.
        saveIds(list.map((it) => it.id));
        if (list.length === 0) return;
        await p.schedule({
          notifications: list.map((it) => ({
            id: it.id,
            title: it.title,
            body: it.body,
            schedule: { at: it.at, allowWhileIdle: true },
            channelId: CHANNEL_ID,
            isExactNotification: exact,
            extra: { route: it.route },
          })),
        });
      }),
    test: (title, body) =>
      run(async (p) => {
        await ensureChannel(p);
        const exact = await exactGranted(p);
        await p.schedule({
          notifications: [
            {
              id: 2_147_483_647,
              title,
              body,
              schedule: { at: new Date(Date.now() + 1000), allowWhileIdle: true },
              channelId: CHANNEL_ID,
              isExactNotification: exact,
            },
          ],
        });
      }),
    onOpen(cb) {
      let removed = false;
      let handle: { remove(): Promise<void> } | undefined;
      void load()
        .then((p) =>
          p.addListener('localNotificationActionPerformed', (a) => {
            const route = (a.notification.extra as { route?: unknown } | undefined)?.route;
            if (typeof route === 'string') cb(route);
          }),
        )
        .then((h) => {
          if (removed) void h.remove().catch(() => {});
          else handle = h;
        })
        .catch(() => {});
      return () => {
        removed = true;
        void handle?.remove().catch(() => {});
      };
    },
    async openExactAlarmSettings() {
      await run((p) => p.changeExactNotificationSetting());
    },
  };
}
