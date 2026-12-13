import type { RecordStore } from '../../core/storage/record-store';
import { todayYmd, type Ymd } from '../../core/util/date';
import type { Settings } from '../model/settings';
import { getSettings } from '../store';

export interface PlanCtx {
  store: RecordStore;
  now: () => Date;
}

export const today = (ctx: PlanCtx): Ymd => todayYmd(ctx.now());
export const settings = (ctx: PlanCtx): Settings => getSettings(ctx.store);
