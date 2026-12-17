/** Một lần nhắc cần hẹn. Cùng hình dạng với `Reminder` của plan, nhưng core không import plan. */
export interface NotifyItem {
  id: number;
  at: Date;
  title: string;
  body: string;
  route: string;
}

export interface NotifyStatus {
  permission: 'granted' | 'denied' | 'prompt';
  exact?: 'granted' | 'denied';
}

export interface Notifier {
  support(): 'native' | 'web' | 'none';
  status(): Promise<NotifyStatus>;
  /**
   * Xin quyền. `'timeout'` nghĩa là chưa có trả lời (hộp thoại có thể còn mở), khác với bị từ chối (`false`).
   * Nếu câu trả lời đến sau khi hết giờ thì gọi `onLate(granted)`.
   */
  request(onLate?: (granted: boolean) => void): Promise<boolean | 'timeout'>;
  /** Hủy các lần hẹn trước của Manager rồi hẹn danh sách mới. Lỗi plugin trở thành lời từ chối. */
  replaceAll(list: readonly NotifyItem[]): Promise<void>;
  test(title: string, body: string): Promise<void>;
  /** Đăng ký nghe bấm thông báo; trả hàm hủy đăng ký. */
  onOpen(cb: (route: string) => void): () => void;
  openExactAlarmSettings?(): Promise<void>;
}

export const CHANNEL_ID = 'manager-reminders';
