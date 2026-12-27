// Hằng số Chi tiêu, giữ đúng app cũ (`ct02/finance/schema.js`). Tiền tính bằng nghìn đồng; chi âm, thu dương.

export const CATS = [
  'Ăn sáng',
  'Ăn trưa',
  'Ăn tối',
  'Nước',
  'Cầu lông',
  'Nhà',
  'TD',
  'GD',
  'Mua sắm',
  'Giải trí',
  'Hiếu hỉ',
  'Linh tinh',
] as const;
export const INCOME = 'Lương';
export const TRANSFER = 'Chuyển khoản';
/** Khoản bù khi đối chiếu số dư: là chi (Lọ 5) nhưng không chọn được trong lưới mục. */
export const ADJUST = 'Chênh lệch';
export const ALL_CATS: readonly string[] = [...CATS, ADJUST, INCOME, TRANSFER];

export const ACCOUNTS = ['VTM', 'VCB'] as const;
export type Acct = (typeof ACCOUNTS)[number];
export const isAcct = (v: unknown): v is Acct => v === 'VTM' || v === 'VCB';
/** Tài khoản mặc định theo mục: TD, GD ở VCB; còn lại và Lương ở VTM. */
export const defAcct = (cat: string): Acct => (cat === 'TD' || cat === 'GD' ? 'VCB' : 'VTM');

export type JarKey = 1 | 2 | 3 | 4 | 5;
export const JAR_KEYS: readonly JarKey[] = [1, 2, 3, 4, 5];
/** Lọ 4 (DH) không có mục chi nào: là phần để dành. */
export const JARS: readonly { k: JarKey; name: string }[] = [
  { k: 1, name: 'Cần thiết' },
  { k: 2, name: 'Tự do' },
  { k: 3, name: 'Giáo dục' },
  { k: 4, name: 'DH' },
  { k: 5, name: 'GT' },
];
export const JARMAP: Readonly<Record<string, JarKey>> = {
  'Ăn sáng': 1,
  'Ăn trưa': 1,
  'Ăn tối': 1,
  Nhà: 1,
  TD: 2,
  GD: 3,
  Nước: 5,
  'Cầu lông': 5,
  'Mua sắm': 5,
  'Giải trí': 5,
  'Hiếu hỉ': 5,
  'Linh tinh': 5,
  [ADJUST]: 5,
};

/** Kho và Sheet nhận tới 200 ký tự; ô nhập trong app cắt ở 80, như app cũ. */
export const NOTE_MAX = 200;
export const INPUT_NOTE_MAX = 80;
export const ID_RE = /^[A-Za-z0-9_#-]{2,80}$/;

export const r3 = (x: number): number => Math.round(x * 1000) / 1000;

/** Ghi chú gợi ý theo mục (chạm để điền), như app cũ. */
export const NOTE_CHIPS: Readonly<Record<string, readonly string[]>> = {
  Nhà: ['Nhà', 'Mạng', 'Quỹ', 'xăng', 'Giặt quần áo', 'Điện quê'],
  TD: ['Bố mẹ', 'Mẹ'],
  'Mua sắm': ['Quần áo', 'Giày', 'Đồ gia dụng', 'Đồ điện tử'],
  'Giải trí': ['Ăn ngoài', 'Cà phê', 'Xem phim', 'Hát'],
  'Hiếu hỉ': ['Cưới', 'Sinh nhật', 'Quà', 'Lì xì'],
  'Linh tinh': ['Điện thoại', 'Đi lại', 'Sức khỏe'],
};
/** Mục cần ghi chú → khóa lời nhắc `finance.entry.noteHint.*`. */
export const NOTE_HINT: Readonly<Record<string, 'home' | 'gift' | 'misc'>> = {
  Nhà: 'home',
  TD: 'gift',
  'Linh tinh': 'misc',
};
