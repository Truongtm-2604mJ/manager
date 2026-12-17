import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { bootPlan } from '../../src/app/boot';
import { holdTabLock, type TabLockManager } from '../../src/app/tab-lock';
import { memoryKv } from '../../src/core/storage/kv';
import { indexedDbAdapter } from '../../src/core/storage/indexeddb';
import {
  PLAN_DB_STORES,
  PLAN_SCHEMA_VERSION,
  getSettings,
  saveSettings,
} from '../../src/plan/store';

/** Khóa giả: một người giữ, ai xin sau xếp hàng; `release()` nhả người đang giữ. */
function fakeLocks() {
  let held = false;
  const queue: (() => void)[] = [];
  let free: () => void = () => undefined;
  const grant = (cb: (l: object | null) => Promise<unknown>) => {
    held = true;
    void cb({}).finally(() => undefined);
    free = () => {
      held = false;
      queue.shift()?.();
    };
  };
  const mgr: TabLockManager = {
    request(_name, options, cb) {
      if (options.ifAvailable && held) return Promise.resolve(cb(null)) as Promise<never>;
      if (!held) {
        grant(cb);
      } else queue.push(() => grant(cb));
      return new Promise<never>(() => undefined);
    },
  };
  return { mgr, release: () => free() };
}

const booted: { stop(): void }[] = [];
afterEach(() => {
  for (const b of booted.splice(0)) b.stop();
});

test('4a-khóa tab: tab thứ hai chờ, tab đầu đóng thì tab hai mở với dữ liệu mới', async () => {
  const factory = new IDBFactory();
  const open = () => indexedDbAdapter('manager-plan', PLAN_DB_STORES, PLAN_SCHEMA_VERSION, factory);
  const { mgr, release } = fakeLocks();

  await holdTabLock('manager.app', () => fail('tab đầu không được chờ'), mgr);
  const a = await bootPlan({
    adapter: await open(),
    kv: memoryKv(),
    fetch: async () => fail('net'),
  });

  booted.push(a);
  let waiting = false;
  let second = false;
  const p2 = holdTabLock('manager.app', () => (waiting = true), mgr).then(() => (second = true));
  await new Promise((r) => setTimeout(r, 10));
  expect(waiting).toBe(true);
  expect(second).toBe(false);

  await saveSettings(a.ctx.store, { theme: 'dark' });
  release();
  await p2;
  expect(second).toBe(true);

  const b = await bootPlan({
    adapter: await open(),
    kv: memoryKv(),
    fetch: async () => fail('net'),
  });
  booted.push(b);
  expect(getSettings(b.ctx.store).theme).toBe('dark');
});

test('4a-khóa tab: không có navigator.locks thì mở ngay', async () => {
  let waiting = false;
  await holdTabLock('manager.app', () => (waiting = true), null);
  expect(waiting).toBe(false);
});

function fail(m: string): never {
  throw new Error(m);
}
