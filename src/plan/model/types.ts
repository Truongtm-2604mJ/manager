// Kiểu bản ghi Kế hoạch v2 (thiết kế mục 5.4). Chỉ kiểu dữ liệu, chưa có nghiệp vụ.
// Ô trống đọc từ Sheet: chữ, ngày, giờ, mã cha → `''`; số → `null`.
import type { BaseRecord } from '../../core/storage/types';
import type { Ymd } from '../../core/util/date';
import type { Hm } from '../../core/util/time';

/** Khóa nhóm cố định; tên hiển thị lấy từ Cài đặt (FR-SET-02). */
export type Group = 'work' | 'self';
export type Priority = 'high' | 'medium' | 'low';
export type TacticKind = 'habit' | 'weekly';
export type LongGoalStatus = 'active' | 'achieved' | 'dropped';
/** Nhắc việc ghi đè cấp trên (FR-NOTI-06); `''` hoặc không có = theo cấp trên. */
export type Notify = 'on' | 'off' | '';
export type BlockColor = 'green' | 'blue' | 'orange' | 'purple' | 'pink' | 'teal' | 'gray' | 'red';
/** Thứ trong tuần: 1 = Thứ Hai … 7 = Chủ nhật. */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;
/** Mức đánh giá việc ngày (FR-REV-01). */
export type Percent = 0 | 25 | 50 | 75 | 100;

/** FR-LIFE-02. */
export interface Milestone extends BaseRecord {
  name: string;
  /** Số năm; `null` = cả đời. */
  years: number | null;
  order: number | null;
}

/** Mặt cuộc sống (FR-LIFE-03): tên, mong muốn (chữ tự do) và thứ tự. */
export interface Area extends BaseRecord {
  name: string;
  /** Mong muốn của mặt này; trống = chưa viết. */
  vision: string;
  order: number | null;
}

/** Kế hoạch dài hạn (FR-LIFE-04): thuộc đúng một mặt, không còn nhóm. */
export interface LongGoal extends BaseRecord {
  milestoneId: string;
  areaId: string;
  /** Kế hoạch cha (ở mốc dài hơn); được khác mặt. */
  parentId?: string;
  name: string;
  why: string;
  due?: Ymd;
  status: LongGoalStatus;
  /** Ngày bắt đầu, để tính phần thời gian đã qua; trống thì theo ngày tạo. */
  startOn?: Ymd;
  /** Tiêu chí hoàn thành. */
  criteria?: string;
  /** Chỉ số: ban đầu → đích, đang ở `metricNow`. */
  metricFrom?: number | null;
  metricNow?: number | null;
  metricTo?: number | null;
  unit?: string;
  tradeoff?: string;
  obstacle?: string;
  solution?: string;
}

/**
 * Chu kỳ 12 tuần. `status` không lưu: tính từ `start` + `closedAt`.
 * Ngưỡng đạt tuần theo nhóm (thiết kế ghi `thresholds {work, self}`) lưu phẳng thành hai trường
 * để mỗi ngưỡng là một cột trên Sheet; phần trăm 0–100, `null` = theo Cài đặt.
 */
export interface Cycle extends BaseRecord {
  name: string;
  start: Ymd;
  vision: string;
  thresholdWork: number | null;
  thresholdSelf: number | null;
  /** Thời điểm đóng chu kỳ (ISO); trống = chưa đóng. */
  closedAt?: string;
}

/** Mục tiêu 12 tuần (FR-GOAL-01/06). */
export interface Goal extends BaseRecord {
  cycleId: string;
  group: Group;
  longGoalId?: string;
  /** Chỉ lưu khi chưa gắn kế hoạch dài hạn; đã gắn thì mặt lấy theo kế hoạch. */
  areaId?: string;
  name: string;
  why: string;
  /** Tên chỉ số kết quả. */
  metric: string;
  start: number | null;
  current: number | null;
  target: number | null;
  unit: string;
  achieved: boolean;
  tradeoff?: string;
  obstacle?: string;
  solution?: string;
}

/** Nhiệm vụ 12 tuần (FR-TACT, FR-NOTI-06). */
export interface Tactic extends BaseRecord {
  goalId: string;
  kind: TacticKind;
  name: string;
  desc: string;
  priority: Priority;
  fromWeek: number;
  toWeek: number;
  days: Weekday[];
  sessions: number | null;
  start?: Hm;
  end?: Hm;
  active: boolean;
  notify?: Notify;
}

/** Bước của nhiệm vụ 12 tuần; việc tuần/ngày tham chiếu bước theo tên. */
export interface Step extends BaseRecord {
  tacticId: string;
  name: string;
  order: number | null;
  done: boolean;
  doneOn?: Ymd;
}

/** Nhiệm vụ tuần (FR-WEEK). */
export interface WeekTask extends BaseRecord {
  tacticId: string;
  week: number;
  name: string;
  desc: string;
  priority: Priority;
  /** Tên các bước được xếp vào việc tuần (trạng thái xong nằm ở bảng Bước). */
  steps: string[];
  days: Weekday[];
  start?: Hm;
  end?: Hm;
}

/** Việc ngày (FR-DAY, FR-REV-01). */
export interface DayTask extends BaseRecord {
  weekTaskId: string;
  date: Ymd;
  start: Hm;
  end: Hm;
  /** Trống = dùng tên nhiệm vụ tuần. */
  name: string;
  desc: string;
  priority: Priority;
  /** `null` = chưa đánh giá. */
  percent?: Percent | null;
  feedback: string;
  notify?: Notify;
  /** Tên các bước xếp cho ngày này. */
  steps?: string[];
  /** `percent` = 100 do tích đủ bước (không lên Sheet). */
  autoPercent?: boolean;
}

/** Khối thời gian theo tuần (FR-WEEK-04). */
export interface Block extends BaseRecord {
  cycleId: string;
  week: number;
  name: string;
  color: BlockColor;
  days: Weekday[];
  start: Hm;
  end: Hm;
  note: string;
}

/** Tổng kết ngày (FR-REV-02); `id` = ngày. */
export interface DayReview extends BaseRecord {
  date: Ymd;
  gratitude: string;
  oneSentence: string;
  notes: string;
  freeFrom: Hm;
  /** Thời điểm hoàn tất (ISO). */
  doneAt?: string;
}

/** Tổng kết tuần (FR-REV-03); `id` = `<cycleId>:<week>`. */
export interface WeekReview extends BaseRecord {
  cycleId: string;
  week: number;
  good: string;
  obstacles: string;
  adjust: string;
  commit: string;
  doneAt?: string;
}

/** Tổng kết chu kỳ (FR-REV-04); `id` = `cycleId`. */
export interface CycleReview extends BaseRecord {
  cycleId: string;
  lessons: string;
  carryOver: string;
  doneAt?: string;
}

/** Nhật ký (FR-DIARY); `id` = ngày. */
export interface DiaryEntry extends BaseRecord {
  date: Ymd;
  title: string;
  body: string;
}
