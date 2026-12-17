import { Capacitor } from '@capacitor/core';
import { createCapacitorNotifier } from './capacitor';
import { createWebNotifier } from './web';
import type { Notifier } from './types';

export type { Notifier, NotifyItem, NotifyStatus } from './types';
export { createMemoryNotifier, type MemoryNotifier } from './memory';

/** Chọn bản gửi thông báo theo nơi chạy: Android (Capacitor) hoặc trình duyệt. */
export function createNotifier(): Notifier {
  return Capacitor.isNativePlatform() ? createCapacitorNotifier() : createWebNotifier();
}
