import { backupText } from '../core/backup/backup';
import { createNotifier, type Notifier } from '../core/notify';
import { createSync, forgetBaseTables } from '../core/sync/engine';
import { guardSync } from '../core/sync/guard';
import { createSyncRunner } from '../core/sync/runner';
import type { FetchFn } from '../core/sync/transport';
import { indexedDbKv, type KeyValue } from '../core/storage/kv';
import { indexedDbAdapter } from '../core/storage/indexeddb';
import type { Snapshot, StorageAdapter } from '../core/storage/types';
import { nowIso } from '../core/util/date';
import { afterSync } from '../plan/service/cascade';
import type { PlanCtx } from '../plan/service/context';
import { fillStartDates, seedLife } from '../plan/service/life';
import { hasSampleData } from '../plan/service/sample';
import { normalizeSteps } from '../plan/service/step-normalize';
import { PLAN_TABLES } from '../plan/sheet/tables';
import { planGuideRows } from '../plan/sheet/guide';
import {
  PLAN_BACKUP,
  PLAN_DB_STORES,
  PLAN_SCHEMA_VERSION,
  UPGRADE_COPY_KEY,
  openPlanStore,
} from '../plan/store';
import { startReminders } from './reminders';
import { openWallpaper } from '../plan/ui/wallpaper';
import type { PlanServices } from '../plan/ui/plan-context';

export type { PlanServices };

const realFetch: FetchFn = (url, init) => globalThis.fetch(url, init);

/**
 * Khóa trong kv: đã bỏ mốc đồng bộ của các bảng đổi cấu trúc ở kiểu dữ liệu 2. Ghi sau khi bỏ xong, nên tắt app
 * giữa chừng thì lần mở sau bỏ lại (bỏ nhiều lần không hại). Tách khỏi phiên bản kho vì kho chuyển trước.
 */
const BASE_SCHEMA_KEY = 'plan.baseSchema';
const BASE_SCHEMA = 2;
/** Các bảng cấu trúc đổi hoặc bỏ ở kiểu 2: mốc cũ của chúng không còn đúng. */
const RESHAPED_TABLES = ['areas', 'longGoals', 'visions'];

/**
 * Lưu nguyên dữ liệu kiểu cũ vào kv trước khi kho được thay (ném lỗi thì kho không bị thay). Cài mới, chưa có
 * bản ghi nào, không có gì để giữ nên không ghi. Chỉ được gọi khi kho cần nâng cấp; nâng cấp xong thì
 * không bao giờ gọi lại, nên bản sao không bị ghi đè bằng dữ liệu đã chuyển. Nâng cấp dở (tắt app sau
 * khi ghi bản sao, trước khi thay kho) thì lần sau ghi lại từ chính dữ liệu cũ đó.
 */
async function saveUpgradeCopy(kv: KeyValue, old: Snapshot, now: () => Date): Promise<void> {
  if (Object.values(old.stores).every((list) => list.length === 0)) return;
  await kv.set(UPGRADE_COPY_KEY, {
    at: nowIso(now()),
    text: backupText(old, { format: PLAN_BACKUP.format, app: PLAN_BACKUP.app, now }),
  });
}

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
  const store = await openPlanStore(adapter, {
    now,
    beforeUpgrade: (old) => saveUpgradeCopy(kv, old, now),
  });
  const ctx: PlanCtx = { store, now };
  await normalizeSteps(ctx);
  // Cài mới có sẵn 7 mặt và 3 mốc. Trước khi dựng bộ chạy đồng bộ nên không đánh dấu "chưa đồng bộ".
  await seedLife(ctx);
  await fillStartDates(ctx);
  // Mốc của các bảng đã đổi cấu trúc bỏ trước lượt đồng bộ đầu: những bảng đó đồng bộ lại như lần đầu.
  if ((await kv.get<number>(BASE_SCHEMA_KEY)) !== BASE_SCHEMA) {
    await forgetBaseTables(kv, RESHAPED_TABLES);
    await kv.set(BASE_SCHEMA_KEY, BASE_SCHEMA);
  }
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
  return { ctx, runner, reminders, wallpaper, kv, stop };
}
