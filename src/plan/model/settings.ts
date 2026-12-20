// Cài đặt Kế hoạch (FR-SET). Giá trị mặc định là câu trả lời tạm cho Q-D2/Q-04.
import type { FirstDay } from '../../core/util/date';
import type { Hm } from '../../core/util/time';
import type { Group } from './types';

export type ReminderAt = { on: boolean; at: Hm };

/** Chủ đề màu (FR-SET-05); bảng màu nằm trong `styles.css`. */
export const COLORS = ['green', 'blue', 'purple', 'pink', 'orange', 'gray'] as const;
export type Color = (typeof COLORS)[number];

export interface Settings {
  firstDay: FirstDay;
  workDays: number[];
  workHours: { start: Hm; end: Hm }[];
  freeFrom: Hm;
  slotMinutes: 15 | 30 | 60;
  groupNames: Record<Group, string>;
  thresholds: Record<Group, number>;
  lang: 'vi' | 'en';
  theme: 'system' | 'light' | 'dark';
  color: Color;
  fontScale: number;
  reminders: {
    leadMinutes: number;
    planTomorrow: ReminderAt;
    dayReview: ReminderAt;
    weekReview: ReminderAt & { day: number };
    cycleReview: ReminderAt;
    groups: Record<Group, boolean>;
    /** Sáng màn hình khi nhắc (FR-NOTI-03): chỉ là lựa chọn, kèm hướng dẫn bật trong cài đặt điện thoại. */
    wake: boolean;
  };
}

/** Nhãn nhóm: tên mặc định trong app và nhãn ghi lên Sheet (nhãn cũ vẫn đọc được qua `aka` của cột). */
export const GROUP_LABELS = { work: 'Work', self: 'Personal' } as const;

export const DEFAULT_SETTINGS: Settings = {
  firstDay: 1,
  workDays: [1, 2, 3, 4, 5],
  workHours: [
    { start: '08:00', end: '12:00' },
    { start: '13:30', end: '17:30' },
  ],
  freeFrom: '19:00',
  slotMinutes: 30,
  groupNames: { work: GROUP_LABELS.work, self: GROUP_LABELS.self },
  thresholds: { work: 85, self: 85 },
  lang: 'vi',
  theme: 'system',
  color: 'green',
  fontScale: 1,
  reminders: {
    leadMinutes: 10,
    planTomorrow: { on: true, at: '21:00' },
    dayReview: { on: true, at: '21:30' },
    weekReview: { on: true, day: 7, at: '20:00' },
    cycleReview: { on: true, at: '20:00' },
    groups: { work: true, self: true },
    wake: false,
  },
};
