/** Hạn chờ mặc định khi xin quyền thông báo: hộp thoại bị bỏ qua hoặc trình duyệt không trả lời. */
export const REQUEST_TIMEOUT_MS = 10_000;

export interface NotifierOptions {
  /** Thời gian tối đa chờ `request()`; hết giờ coi như không được cấp. Cho phép test thu ngắn. */
  requestTimeoutMs?: number;
}

/** Chờ `p` tối đa `ms`; hết giờ thì trả `fallback`, không bao giờ treo. */
export function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}
