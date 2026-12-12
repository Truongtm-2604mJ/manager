export interface BaseRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export type WriteOp = { store: string; put: BaseRecord } | { store: string; delete: string };

export type Snapshot = { schemaVersion: number; stores: Record<string, BaseRecord[]> };

export interface StorageAdapter {
  load(): Promise<Snapshot>;
  /** Atomic: either every op is applied or none. */
  write(ops: WriteOp[]): Promise<void>;
  /** Atomic: replaces all data and schemaVersion in one transaction. */
  replace(snapshot: Snapshot): Promise<void>;
  close(): void;
}
