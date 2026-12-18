import { useLayoutEffect, useState } from 'preact/hooks';
import type { PlanCtx } from '../../service/context';

/**
 * Vẽ lại sau mỗi lần ghi vào kho. Cần vì @preact/signals bỏ qua lần vẽ lại của thành phần có
 * props y hệt, nên sơ đồ chỉ nhận `date` / `cycleId` sẽ không thấy việc vừa đổi. Đăng ký ngay lúc
 * gắn (layout effect) để không lỡ lần ghi đến sát sau khi vẽ.
 */
export function useStoreRev(ctx: PlanCtx): number {
  const [rev, setRev] = useState(0);
  useLayoutEffect(() => ctx.store.subscribe(() => setRev((n) => n + 1)), [ctx]);
  return rev;
}
