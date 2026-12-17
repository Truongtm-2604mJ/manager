import { createMemoryNotifier } from '../../src/core/notify';
import type { Notifier } from '../../src/core/notify/types';
import { memoryKv } from '../../src/core/storage/kv';
import { memoryAdapter } from '../../src/core/storage/memory';
import { bootPlan } from '../../src/app/boot';
import { PLAN_DB_STORES } from '../../src/plan/store';

/** Dịch vụ Kế hoạch trên bộ nhớ, không mạng; `now` mặc định là giờ hệ thống hiện tại. */
export function memoryServices(
  now: () => Date = () => new Date(),
  notifier: Notifier = createMemoryNotifier(),
) {
  return bootPlan({
    adapter: memoryAdapter(PLAN_DB_STORES),
    kv: memoryKv(),
    fetch: async () => {
      throw new Error('không được gọi mạng');
    },
    now,
    notifier,
  });
}
