import type { BaseRecord } from '../../core/storage/types';
import type { Acct } from './schema';

export type JarId = '1' | '2' | '3' | '4' | '5';
export type Jars = Record<JarId, number | null>;

export interface Entry extends BaseRecord {
  date: string;
  cat: string;
  /** Nghìn đồng, âm = chi. */
  amount: number;
  note: string;
  acct: Acct;
  src: string;
  /** Lúc ghi (ISO). Là dữ liệu: số dư tài khoản tính theo mốc này, sửa khoản không đổi nó. */
  at: string;
}

export interface Period extends BaseRecord {
  /** `YYYY-MM` */
  start: string;
  weeks: number | null;
  open: Jars;
  alloc: Jars;
  note: string;
  auto: boolean;
}

export interface Account extends BaseRecord {
  base: number | null;
  since: string | null;
}

export interface Fund extends BaseRecord {
  name: string;
  note: string;
}

export interface FundRow extends BaseRecord {
  fundId: string;
  date: string;
  note: string;
  /** + vào quỹ, − rút ra. */
  amount: number;
  at: string;
  /** Tài khoản trả hoặc nhận tiền: vào quỹ thì trừ, rút ra thì cộng (theo lúc ghi). */
  acct?: Acct | null;
  /** Lọ lấy hoặc nhận tiền: vào quỹ thì trừ, rút ra thì cộng (theo ngày, vào kỳ chứa ngày). */
  jar?: number | null;
}

export const emptyJars = (): Jars => ({ '1': null, '2': null, '3': null, '4': null, '5': null });
