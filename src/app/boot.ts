import { createNotifier, type Notifier } from '../core/notify';
import { createSync } from '../core/sync/engine';
import { guardSync } from '../core/sync/guard';
import { createSyncRunner } from '../core/sync/runner';
import type { FetchFn } from '../core/sync/transport';
import { indexedDbKv, type KeyValue } from '../core/storage/kv';
import { indexedDbAdapter } from '../core/storage/indexeddb';
import type { StorageAdapter } from '../core/storage/types';
import { afterSync } from '../plan/service/cascade';
import type { PlanCtx } from '../plan/service/context';
import { hasSampleData } from '../plan/service/sample';
import { normalizeSteps } from '../plan/service/step-normalize';
import { PLAN_TABLES } from '../plan/sheet/tables';
import { planGuideRows } from '../plan/sheet/guide';
import { PLAN_BACKUP, PLAN_DB_STORES, PLAN_SCHEMA_VERSION, openPlanStore } from '../plan/store';
import { startReminders } from './reminders';
import { openWallpaper } from '../plan/ui/wallpaper';
import type { PlanServices } from '../plan/ui/plan-context';

export type { PlanServices };

const realFetch: FetchFn = (url, init) => globalThis.fetch(url, init);

/** Mở dữ liệu Kế hoạch, dựng đồng bộ và bộ chạy; gọi sau khi giữ khóa tab. */
export async function bootPlan(
  opts: {
    adapter?: StorageAdapter;
    kv?: KeyValue;
    fetch?: FetchFn;
    now?: () => Date;
    notifier?: Notifier;
  } = {},
): Promise<PlanServices> {
  const now = opts.now ?? (() => new Date());
  const adapter =
    opts.adapter ?? (await indexedDbAdapter('manager-plan', PLAN_DB_STORES, PLAN_SCHEMA_VERSION));
  const kv = opts.kv ?? (await indexedDbKv('manager-plan-kv'));
  const fetch = opts.fetch ?? realFetch;
  const store = await openPlanStore(adapter, { now });
  const ctx: PlanCtx = { store, now };
  await normalizeSteps(ctx);
  const sync = guardSync(
    createSync({
      store,
      kv,
      tables: PLAN_TABLES,
      backup: PLAN_BACKUP,
      guide: planGuideRows,
      fetch,
      now,
      layout: 'plan-4a',
    }),
    { lockName: 'manager.sync' },
  );
  const runner = createSyncRunner({
    sync,
    kv,
    store,
    fetch,
    service: 'manager-plan',
    backup: PLAN_BACKUP,
    canSync: () => (hasSampleData(ctx) ? 'plan.sample.present' : null),
    afterSync: async () => {
      await afterSync(ctx);
      await normalizeSteps(ctx);
    },
  });
  await runner.init();
  const wallpaper = await openWallpaper(kv);
  const stopRunner = runner.start();
  const reminders = startReminders({ ctx, notifier: opts.notifier ?? createNotifier(), now });
  const stop = (): void => {
    stopRunner();
    reminders.stop();
  };
  return { ctx, runner, reminders, wallpaper, stop };
}
