// Các trang sửa được của Sheet Chi tiêu v2: nguồn duy nhất cho app (đồng bộ) và Apps Script (`npm run build:gas`).
// Tên trang và tiêu đề cột giữ đúng như Sheet v1 để người dùng quen tay; thứ tự cha → con (Quỹ trước Giao dịch quỹ).
// Số dư đầu và phân bổ của lọ nằm lồng trong `open`/`alloc` của kỳ: cột dùng trường dạng `open.1`.
import type { ColumnDef, TableDef } from '../../core/sheet/types';
import { monthForStart, monthKey } from '../model/dates';
import { ACCOUNTS, ALL_CATS, defAcct, JAR_KEYS, NOTE_MAX } from '../model/schema';

type Rec = Record<string, unknown>;

const NOTE: ColumnDef = { header: 'Ghi chú', field: 'note', type: 'text', maxLength: NOTE_MAX };
const AT = (header: string): ColumnDef => ({ header, field: 'at', type: 'text', optional: true });
const isMonday = (ymd: string): boolean => new Date(`${ymd}T00:00:00Z`).getUTCDay() === 1;

const PERIODS: TableDef = {
  key: 'periods',
  sheet: 'Chia lọ',
  prefix: 'per',
  cols: [
    { header: 'Bắt đầu', field: 'start', type: 'date', required: true },
    { header: 'Số tuần', field: 'weeks', type: 'int', min: 1, max: 6 },
    ...JAR_KEYS.map((k) => ({
      header: `Sd đầu Lọ ${k}`,
      field: `open.${k}`,
      type: 'number' as const,
    })),
    ...JAR_KEYS.map((k) => ({
      header: `Phân bổ Lọ ${k}`,
      field: `alloc.${k}`,
      type: 'number' as const,
    })),
    NOTE,
  ],
  nameField: 'start',
  idFrom: (r) => {
    const m = monthForStart(String(r.start));
    return monthKey(m.year, m.month);
  },
  sort: (a, b) => String(a.start).localeCompare(String(b.start)),
  validate: (r: Rec) => {
    if (!isMonday(String(r.start))) return 'Bắt đầu phải là Thứ Hai';
    // Dòng đến từ Sheet là kỳ người dùng đặt: không còn là kỳ app tự tạo.
    r.auto = false;
    if (r.note === '(app tự tạo)') r.note = '';
    return null;
  },
};

const ACCOUNTS_T: TableDef = {
  key: 'accounts',
  sheet: 'Tài khoản',
  prefix: 'acct',
  cols: [
    { header: 'Số dư gốc', field: 'base', type: 'number' },
    { header: 'Đặt lúc', field: 'since', type: 'text', optional: true },
  ],
  nameField: 'id',
  validate: (r: Rec) =>
    (ACCOUNTS as readonly string[]).includes(String(r.id))
      ? null
      : `Chỉ có hai tài khoản: ${ACCOUNTS.join(', ')}`,
};

const FUNDS: TableDef = {
  key: 'funds',
  sheet: 'Quỹ',
  prefix: 'fund',
  cols: [{ header: 'Tên quỹ', field: 'name', type: 'text', required: true, maxLength: 40 }, NOTE],
};

const FUND_ROWS: TableDef = {
  key: 'fundRows',
  sheet: 'Giao dịch quỹ',
  prefix: 'frow',
  cols: [
    {
      header: 'Quỹ',
      field: 'fundId',
      type: 'text',
      required: true,
      ref: { table: 'funds', by: 'name' },
    },
    { header: 'Ngày', field: 'date', type: 'date', required: true },
    NOTE,
    { header: 'Số tiền (+ vào, − ra)', field: 'amount', type: 'number', required: true },
    {
      header: 'Tài khoản',
      field: 'acct',
      type: 'enum',
      values: ACCOUNTS.map((a) => ({ value: a, label: a })),
    },
    { header: 'Lọ', field: 'jar', type: 'int', min: 1, max: 5 },
    AT('Ghi lúc'),
  ],
  sort: (a, b) => String(a.date).localeCompare(String(b.date)),
  validate: (r: Rec) => (r.amount === 0 ? 'Số tiền phải khác 0' : null),
};

const ENTRIES: TableDef = {
  key: 'entries',
  sheet: 'Nhật ký',
  prefix: 'e',
  cols: [
    { header: 'Ngày', field: 'date', type: 'date', required: true },
    {
      header: 'Mục',
      field: 'cat',
      type: 'enum',
      required: true,
      values: ALL_CATS.map((c) => ({ value: c, label: c })),
    },
    { header: 'Số tiền (nghìn, âm = chi)', field: 'amount', type: 'number', required: true },
    NOTE,
    {
      header: 'Tài khoản',
      field: 'acct',
      type: 'enum',
      values: ACCOUNTS.map((a) => ({ value: a, label: a })),
    },
    { header: 'Nguồn', field: 'src', type: 'text', readOnly: true },
    AT('Ghi lúc'),
  ],
  nameField: 'date',
  sort: (a, b) =>
    String(a.date).localeCompare(String(b.date)) || String(a.at).localeCompare(String(b.at)),
  validate: (r: Rec) => {
    // Ô Tài khoản trống: theo mục như khi ghi trong app. Nguồn không đọc về: dòng gõ trên Sheet không có nguồn.
    if (!r.acct) r.acct = defAcct(String(r.cat));
    return null;
  },
};

export const FINANCE_TABLES: TableDef[] = [PERIODS, ACCOUNTS_T, FUNDS, FUND_ROWS, ENTRIES];
