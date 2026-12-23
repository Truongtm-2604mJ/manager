import type { RecordStore } from '../../core/storage/record-store';

export interface FinCtx {
  store: RecordStore;
  now: () => Date;
}
