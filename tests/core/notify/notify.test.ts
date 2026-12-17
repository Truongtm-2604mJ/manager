import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createMemoryNotifier } from '../../../src/core/notify/memory';
import { createWebNotifier } from '../../../src/core/notify/web';
import type { NotifyItem } from '../../../src/core/notify/types';

const item = (id: number, at: Date, route = '/plan/today'): NotifyItem => ({
  id,
  at,
  title: `t${id}`,
  body: `b${id}`,
  route,
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
  vi.doUnmock('@capacitor/local-notifications');
  vi.doUnmock('@capacitor/core');
});

test('FR-NOTI-07 không hỗ trợ thông báo thì báo none, không ném lỗi', async () => {
  vi.stubGlobal('Notification', undefined);
  const n = createWebNotifier();
  expect(n.support()).toBe('none');
  expect((await n.status()).permission).toBe('denied');
  expect(await n.request()).toBe(false);
  await expect(n.replaceAll([item(1, new Date(Date.now() + 1000))])).resolves.toBeUndefined();
  await expect(n.test('a', 'b')).resolves.toBeUndefined();
  const off = n.onOpen(() => {});
  expect(() => off()).not.toThrow();
});

class FakeNotification {
  static permission = 'default';
  static instances: FakeNotification[] = [];
  onclick: (() => void) | null = null;
  constructor(
    public title: string,
    public options?: { body?: string; data?: unknown },
  ) {
    FakeNotification.instances.push(this);
  }
  close() {}
  static requestPermission = vi.fn(async () => {
    FakeNotification.permission = 'granted';
    return 'granted';
  });
}

beforeEach(() => {
  localStorage.clear();
  FakeNotification.permission = 'default';
  FakeNotification.instances = [];
});

test('FR-NOTI-01 bản web hẹn trong 24 giờ và hủy khi hẹn lại', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-17T08:00:00'));
  vi.stubGlobal('Notification', FakeNotification);
  FakeNotification.permission = 'granted';
  const n = createWebNotifier();
  expect(n.support()).toBe('web');
  expect((await n.status()).permission).toBe('granted');
  const now = Date.now();
  await n.replaceAll([
    item(1, new Date(now + 60_000)),
    item(2, new Date(now + 25 * 3600_000)),
    item(3, new Date(now + 120_000)),
  ]);
  vi.advanceTimersByTime(61_000);
  expect(FakeNotification.instances.map((x) => x.title)).toEqual(['t1']);
  await n.replaceAll([]);
  vi.advanceTimersByTime(3600_000);
  expect(FakeNotification.instances).toHaveLength(1);
});

test('FR-NOTI-07 bản web: default là prompt, request xin quyền, test hiện ngay', async () => {
  vi.stubGlobal('Notification', FakeNotification);
  const n = createWebNotifier();
  expect(await n.status()).toEqual({ permission: 'prompt', exact: undefined });
  expect(await n.request()).toBe(true);
  await n.test('Xin chào', 'thử');
  expect(FakeNotification.instances.map((x) => x.title)).toEqual(['Xin chào']);
});

test('FR-NOTI-08 bấm thông báo web gọi onOpen với đường dẫn', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('Notification', FakeNotification);
  FakeNotification.permission = 'granted';
  const focus = vi.fn();
  vi.stubGlobal('focus', focus);
  const n = createWebNotifier();
  const opened: string[] = [];
  const off = n.onOpen((r) => opened.push(r));
  await n.replaceAll([item(1, new Date(Date.now() + 1000), '/plan/day/2026-12-17/review')]);
  vi.advanceTimersByTime(1500);
  FakeNotification.instances[0]!.onclick?.();
  expect(opened).toEqual(['/plan/day/2026-12-17/review']);
  expect(focus).toHaveBeenCalled();
  off();
  FakeNotification.instances[0]!.onclick?.();
  expect(opened).toHaveLength(1);
});

test('4c-bộ nhớ giả ghi lại lần hẹn', async () => {
  const n = createMemoryNotifier({ permission: 'granted' });
  expect(n.support()).toBe('native');
  const list = [item(1, new Date(1000))];
  await n.replaceAll(list);
  await n.replaceAll([]);
  await n.test('a', 'b');
  expect(n.calls.replaceAll).toEqual([list, []]);
  expect(n.calls.test).toEqual([['a', 'b']]);
  const opened: string[] = [];
  n.onOpen((r) => opened.push(r));
  n.open('/plan/week');
  expect(opened).toEqual(['/plan/week']);
  expect(await n.status()).toEqual({ permission: 'granted' });
});

test('FR-NOTI-01 bản Capacitor tạo kênh, hẹn đúng tham số, chỉ hủy mã của Manager', async () => {
  let pending = [{ id: 11 }, { id: 99 }];
  let actionCb: ((a: { notification: { extra?: { route?: string } } }) => void) | undefined;
  const plugin = {
    createChannel: vi.fn(async () => {}),
    getPending: vi.fn(async () => ({ notifications: pending })),
    cancel: vi.fn(async () => {}),
    schedule: vi.fn(async () => ({ notifications: [] })),
    checkPermissions: vi.fn(async () => ({ display: 'prompt-with-rationale' })),
    requestPermissions: vi.fn(async () => ({ display: 'granted' })),
    checkExactNotificationSetting: vi.fn(async () => ({ exact_alarm: 'denied' })),
    changeExactNotificationSetting: vi.fn(async () => ({ exact_alarm: 'granted' })),
    addListener: vi.fn(async (_e: string, cb: typeof actionCb) => {
      actionCb = cb;
      return { remove: vi.fn(async () => {}) };
    }),
  };
  vi.doMock('@capacitor/local-notifications', () => ({ LocalNotifications: plugin }));
  const { createCapacitorNotifier } = await import('../../../src/core/notify/capacitor');
  const n = createCapacitorNotifier();
  expect(n.support()).toBe('native');

  const at = new Date('2026-12-17T09:00:00');
  await n.replaceAll([item(11, at, '/plan/today'), item(12, at, '/plan/week')]);
  expect(plugin.createChannel).toHaveBeenCalledTimes(1);
  expect(plugin.createChannel).toHaveBeenCalledWith(
    expect.objectContaining({
      id: 'manager-reminders',
      importance: 5,
      vibration: true,
      visibility: 1,
    }),
  );
  // lần đầu Manager chưa hẹn gì: mã 11 và 99 trong getPending không phải của ta nên không bị hủy
  expect(plugin.cancel).not.toHaveBeenCalled();
  expect(plugin.schedule).toHaveBeenCalledWith({
    notifications: [
      {
        id: 11,
        title: 't11',
        body: 'b11',
        schedule: { at, allowWhileIdle: true },
        channelId: 'manager-reminders',
        isExactNotification: false,
        extra: { route: '/plan/today' },
      },
      {
        id: 12,
        title: 't12',
        body: 'b12',
        schedule: { at, allowWhileIdle: true },
        channelId: 'manager-reminders',
        isExactNotification: false,
        extra: { route: '/plan/week' },
      },
    ],
  });

  // lần hai: chỉ hủy mã Manager đã hẹn (11, 12) còn nằm trong getPending; 99 của app khác giữ nguyên
  pending = [{ id: 11 }, { id: 12 }, { id: 99 }];
  plugin.cancel.mockClear();
  await n.replaceAll([item(13, at)]);
  expect(plugin.cancel).toHaveBeenCalledWith({ notifications: [{ id: 11 }, { id: 12 }] });
  expect(plugin.createChannel).toHaveBeenCalledTimes(1);

  expect(await n.status()).toEqual({ permission: 'prompt', exact: 'denied' });
  expect(await n.request()).toBe(true);
  expect(plugin.changeExactNotificationSetting).not.toHaveBeenCalled();
  await n.openExactAlarmSettings?.();
  expect(plugin.changeExactNotificationSetting).toHaveBeenCalledTimes(1);

  const opened: string[] = [];
  const off = n.onOpen((r) => opened.push(r));
  await vi.waitFor(() => expect(actionCb).toBeDefined());
  actionCb!({ notification: { extra: { route: '/plan/week' } } });
  expect(opened).toEqual(['/plan/week']);
  off();
});

test('FR-NOTI-01 bản Capacitor biến lỗi plugin thành lời từ chối', async () => {
  const plugin = {
    createChannel: vi.fn(async () => {
      throw new Error('boom');
    }),
    getPending: vi.fn(async () => ({ notifications: [] })),
    cancel: vi.fn(),
    schedule: vi.fn(),
  };
  vi.doMock('@capacitor/local-notifications', () => ({ LocalNotifications: plugin }));
  const { createCapacitorNotifier } = await import('../../../src/core/notify/capacitor');
  const n = createCapacitorNotifier();
  await expect(n.replaceAll([item(1, new Date())])).rejects.toThrow('boom');
});

test('FR-NOTI-07 createNotifier chọn bản web khi không phải native', async () => {
  vi.stubGlobal('Notification', FakeNotification);
  const { createNotifier } = await import('../../../src/core/notify');
  expect(createNotifier().support()).toBe('web');
});

test('FR-NOTI-01 hẹn nền chỉ chính xác khi đã cấp quyền, không mở cài đặt', async () => {
  const mk = (exact: string) => ({
    createChannel: vi.fn(async () => {}),
    getPending: vi.fn(async () => ({ notifications: [] })),
    cancel: vi.fn(async () => {}),
    schedule: vi.fn(async () => ({ notifications: [] })),
    checkExactNotificationSetting: vi.fn(async () => ({ exact_alarm: exact })),
    changeExactNotificationSetting: vi.fn(async () => ({ exact_alarm: 'granted' })),
  });
  const flags = (p: ReturnType<typeof mk>) =>
    (
      p.schedule.mock.calls as unknown as [{ notifications: { isExactNotification: boolean }[] }][]
    )[0]![0].notifications.map((x) => x.isExactNotification);
  for (const [setting, want] of [
    ['denied', false],
    ['granted', true],
  ] as const) {
    vi.resetModules();
    const plugin = mk(setting);
    vi.doMock('@capacitor/local-notifications', () => ({ LocalNotifications: plugin }));
    const { createCapacitorNotifier } = await import('../../../src/core/notify/capacitor');
    const n = createCapacitorNotifier();
    await n.replaceAll([item(1, new Date())]);
    expect(flags(plugin)).toEqual([want]);
    plugin.schedule.mockClear();
    await n.test('a', 'b');
    expect(flags(plugin)).toEqual([want]);
    expect(plugin.changeExactNotificationSetting).not.toHaveBeenCalled();
  }
});

test('FR-NOTI-01 hẹn lỗi giữa chừng vẫn nhớ mã mới để lần sau hủy được', async () => {
  localStorage.clear();
  let pending: { id: number }[] = [];
  let failNext = true;
  const plugin = {
    createChannel: vi.fn(async () => {}),
    getPending: vi.fn(async () => ({ notifications: pending })),
    cancel: vi.fn(async () => {}),
    schedule: vi.fn(async () => {
      if (failNext) {
        failNext = false;
        pending = [{ id: 21 }];
        throw new Error('schedule lỗi');
      }
      return { notifications: [] };
    }),
    checkExactNotificationSetting: vi.fn(async () => ({ exact_alarm: 'denied' })),
  };
  vi.doMock('@capacitor/local-notifications', () => ({ LocalNotifications: plugin }));
  const { createCapacitorNotifier } = await import('../../../src/core/notify/capacitor');
  const n = createCapacitorNotifier();
  await expect(n.replaceAll([item(21, new Date()), item(22, new Date())])).rejects.toThrow(
    'schedule lỗi',
  );
  await n.replaceAll([]);
  expect(plugin.cancel).toHaveBeenCalledWith({ notifications: [{ id: 21 }] });
});

test('FR-NOTI-07 web: hết giờ trả về timeout (không phải từ chối), cấp muộn thì báo qua onLate', async () => {
  vi.useFakeTimers();
  let answer!: (v: string) => void;
  vi.stubGlobal('Notification', {
    permission: 'default',
    requestPermission: vi.fn(() => new Promise<string>((r) => (answer = r))),
  });
  const n = createWebNotifier({ requestTimeoutMs: 500 });
  const late = vi.fn();
  let result: boolean | 'timeout' | undefined;
  void n.request(late).then((v) => (result = v));
  await vi.advanceTimersByTimeAsync(499);
  expect(result).toBeUndefined();
  await vi.advanceTimersByTimeAsync(1);
  expect(result).toBe('timeout');
  expect(late).not.toHaveBeenCalled();
  answer('granted');
  await vi.advanceTimersByTimeAsync(0);
  expect(late).toHaveBeenCalledWith(true);
  expect(vi.getTimerCount()).toBe(0);
});

test('FR-NOTI-07 web: mặc định hết giờ sau 10 giây', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('Notification', {
    permission: 'default',
    requestPermission: vi.fn(() => new Promise<string>(() => {})),
  });
  const n = createWebNotifier();
  let result: boolean | 'timeout' | undefined;
  void n.request().then((v) => (result = v));
  await vi.advanceTimersByTimeAsync(9_999);
  expect(result).toBeUndefined();
  await vi.advanceTimersByTimeAsync(1);
  expect(result).toBe('timeout');
});

test('FR-NOTI-07 web: trả lời kịp giờ thì không còn hẹn giờ treo', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('Notification', {
    permission: 'default',
    requestPermission: vi.fn(async () => 'denied'),
  });
  const n = createWebNotifier({ requestTimeoutMs: 500 });
  expect(await n.request()).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});

test('FR-NOTI-07 Android: hết giờ trả về timeout; cấp muộn báo qua onLate, lỗi muộn không văng', async () => {
  vi.useFakeTimers();
  let answer!: (v: { display: string }) => void;
  let fail!: (e: Error) => void;
  const calls = [
    new Promise<{ display: string }>((r) => (answer = r)),
    new Promise<{ display: string }>((_r, j) => (fail = j)),
  ];
  const requestPermissions = vi.fn(() => calls.shift()!);
  vi.doMock('@capacitor/local-notifications', () => ({
    LocalNotifications: { requestPermissions },
  }));
  const { createCapacitorNotifier } = await import('../../../src/core/notify/capacitor');
  const n = createCapacitorNotifier({ requestTimeoutMs: 500 });
  const late = vi.fn();
  let result: boolean | 'timeout' | undefined;
  void n.request(late).then((v) => (result = v));
  await vi.advanceTimersByTimeAsync(500);
  expect(result).toBe('timeout');
  answer({ display: 'granted' });
  await vi.advanceTimersByTimeAsync(0);
  expect(late).toHaveBeenCalledWith(true);

  const late2 = vi.fn();
  void n.request(late2);
  await vi.advanceTimersByTimeAsync(500);
  fail(new Error('x'));
  await vi.advanceTimersByTimeAsync(0);
  expect(late2).not.toHaveBeenCalled();
});
