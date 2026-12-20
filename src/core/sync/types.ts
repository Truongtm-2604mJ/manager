import type { Cell } from '../sheet/types';

/** Mốc lần đồng bộ trước: vector so sánh của từng dòng đã gửi lên Sheet. */
export type Base = {
  at: string;
  rows: Record<string /* table key */, Record<string /* id */, string[] /* rowVector */>>;
};

/**
 * Bảng đọc từ Sheet / gửi lên Sheet. Chỉ có ở bảng gửi lên, và chỉ cho dòng Sheet chưa có Mã:
 * - `lines[i]`: số dòng trên Sheet (lúc pull) mà `rows[i]` lấy từ đó; 0 = không có.
 *   Script ghi Mã và ô đã chuẩn hóa vào đúng dòng ấy (digest bảo đảm Sheet chưa đổi kể từ lúc pull).
 * - `drop`: dòng chưa có Mã mà app quyết định bỏ khỏi Sheet (vd. dòng gõ tay có dấu Xóa).
 *   Script không bao giờ xóa dòng chưa có Mã nếu app không nêu tên nó ở đây.
 */
export type PulledTables = Record<
  string /* sheet */,
  { headers: Cell[]; rows: Cell[][]; lines?: number[]; drop?: number[] }
>;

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

/** `remove`: bỏ hẳn khỏi máy (bản ghi mẫu chưa đụng), không thành dấu xóa và không ghi gì lên Sheet. */
export type MergeOp = {
  store: string;
  put?: Record<string, unknown>;
  trash?: string;
  remove?: string;
};
