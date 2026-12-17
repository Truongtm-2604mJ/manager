import { createContext } from 'preact';
import type { Signal } from '@preact/signals';
import { useContext } from 'preact/hooks';
import type { SyncRunner } from '../../core/sync/runner';
import type { PlanCtx } from '../service/context';

export interface PlanServices {
  ctx: PlanCtx;
  runner: SyncRunner;
  /** Dừng bộ đồng bộ nền do `bootPlan` khởi động. */
  stop(): void;
}

export interface PlanContextValue extends PlanServices {
  version: Signal<number>;
}

export const PlanServicesContext = createContext<PlanContextValue | null>(null);

/** Dịch vụ Kế hoạch; `version` đổi sau mỗi lần ghi nên thành phần đọc lại dữ liệu. */
export function usePlan(): PlanServices & { version: number } {
  const v = useContext(PlanServicesContext);
  if (!v) throw new Error('usePlan ngoài PlanApp');
  return { ctx: v.ctx, runner: v.runner, stop: v.stop, version: v.version.value };
}
