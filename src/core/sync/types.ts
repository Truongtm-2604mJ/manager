import type { Cell } from '../sheet/types';

/** Mốc lần đồng bộ trước: vector so sánh của từng dòng đã gửi lên Sheet. */
export type Base = {
  at: string;
  rows: Record<string /* table key */, Record<string /* id */, string[] /* rowVector */>>;
};

export type PulledTables = Record<string /* sheet */, { headers: Cell[]; rows: Cell[][] }>;

export type MergeReport = {
  fromSheet: number;
  created: number;
  deleted: number;
  toSheet: number;
  overwrittenPhone: number;
  overwrittenSheet: number;
  rejected: { sheet: string; line: number; error: string }[];
  ignoredSheets: string[];
};

export type MergeOp = { store: string; put?: Record<string, unknown>; trash?: string };
