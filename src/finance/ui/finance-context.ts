import { createContext } from 'preact';
import type { Signal } from '@preact/signals';
import { useContext } from 'preact/hooks';
import type { SyncRunner } from '../../core/sync/runner';
import type { FinCtx } from '../service/context';

export interface FinanceServices {
  ctx: FinCtx;
  /** Đồng bộ với Sheet Chi tiêu; test giao diện có thể bỏ trống. */
  runner?: SyncRunner;
  stop?: () => void;
}

export const FinanceContext = createContext<(FinanceServices & { version: Signal<number> }) | null>(
  null,
);

/** Dịch vụ Chi tiêu; đọc `version` để vẽ lại khi kho đổi. */
export function useFin(): FinCtx {
  const v = useContext(FinanceContext);
  if (!v) throw new Error('FinanceContext missing');
  void v.version.value;
  return v.ctx;
}
