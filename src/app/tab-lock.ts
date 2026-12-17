// Khóa một tab: dữ liệu và đồng bộ chỉ an toàn khi một tab mở app.
export interface TabLockManager {
  request<T>(
    name: string,
    options: { ifAvailable?: boolean },
    cb: (lock: object | null) => Promise<unknown>,
  ): Promise<T>;
}

/**
 * Xong khi tab này giữ khóa; giữ đến khi tab đóng (hàm gọi lại không bao giờ kết thúc).
 * Tab khác đang giữ thì gọi `onWaiting` rồi xếp hàng chờ.
 */
export function holdTabLock(
  name: string,
  onWaiting: () => void,
  locks?: TabLockManager | null,
): Promise<void> {
  const lm =
    locks === undefined
      ? ((globalThis as { navigator?: { locks?: TabLockManager } }).navigator?.locks ?? null)
      : locks;
  if (!lm) return Promise.resolve();
  const forever = (): Promise<never> => new Promise<never>(() => undefined);
  return new Promise<void>((resolve, reject) => {
    lm.request(name, { ifAvailable: true }, (lock) => {
      if (lock) {
        resolve();
        return forever();
      }
      onWaiting();
      lm.request(name, {}, () => {
        resolve();
        return forever();
      }).catch(reject);
      return Promise.resolve();
    }).catch(reject);
  });
}
