import { createContext } from 'preact';
import type { ReadonlySignal, Signal } from '@preact/signals';
import { useContext } from 'preact/hooks';
import type { Notifier } from '../../core/notify/types';
import type { KeyValue } from '../../core/storage/kv';
import type { SyncRunner } from '../../core/sync/runner';
import type { PlanCtx } from '../service/context';
import type { Wallpaper } from './wallpaper';

export interface ReminderStatus {
  scheduled: number;
  next: Date | null;
  /** Mã lỗi của lần hẹn gần nhất, hoặc null nếu thành công. */
  error: string | null;
}

export interface ReminderHandle {
  /** Bộ gửi thông báo, để khối Kiểm tra trong Cài đặt hỏi quyền và gửi thử. */
  notifier: Notifier;
  status: ReadonlySignal<ReminderStatus>;
  refresh(): Promise<void>;
  stop(): void;
}

export interface PlanServices {
  ctx: PlanCtx;
  runner: SyncRunner;
  reminders: ReminderHandle;
  wallpaper: Wallpaper;
  /** Kho khóa-giá trị của máy (ví dụ bản sao trước nâng cấp). */
  kv: KeyValue;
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
  return {
    ctx: v.ctx,
    runner: v.runner,
    reminders: v.reminders,
    wallpaper: v.wallpaper,
    kv: v.kv,
    stop: v.stop,
    version: v.version.value,
  };
}
