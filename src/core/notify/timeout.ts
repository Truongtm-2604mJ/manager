/** Hạn chờ mặc định khi xin quyền thông báo. Hết hạn không có nghĩa là bị từ chối: hộp thoại có thể còn mở. */
export const REQUEST_TIMEOUT_MS = 10_000;

export interface NotifierOptions {
  /** Thời gian tối đa chờ `request()`; hết giờ trả `'timeout'`. Cho phép test thu ngắn. */
  requestTimeoutMs?: number;
}

/**
 * Chờ câu trả lời xin quyền tối đa `ms`. Hết giờ thì trả `'timeout'`; câu trả lời đến muộn (nếu có)
 * được báo qua `onLate`. Lỗi đến muộn bị bỏ qua, không để lọt thành lỗi chưa bắt.
 */
export function requestWithTimeout(
  p: Promise<boolean>,
  ms: number,
  onLate?: (granted: boolean) => void,
): Promise<boolean | 'timeout'> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;
  const timeout = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => {
      timedOut = true;
      resolve('timeout');
    }, ms);
  });
  p.then(
    (granted) => {
      if (timedOut) onLate?.(granted);
    },
    () => {},
  );
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}
