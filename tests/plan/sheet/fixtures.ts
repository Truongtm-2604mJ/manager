// Dữ liệu mẫu Kế hoạch: một bản ghi (hoặc vài) cho mỗi loại, đủ mọi trường, không phải dữ liệu thật.
import type { Rec } from '../../helpers/gas-world';

export const T0 = '2026-12-01T00:00:00.000Z';

const rec = (id: string, fields: Record<string, unknown>): Rec => ({
  id,
  createdAt: T0,
  updatedAt: T0,
  ...fields,
});

export function planSeed(): Record<string, Rec[]> {
  return {
    milestones: [
      rec('ms1', { name: '1 năm', years: 1, order: 1 }),
      rec('ms2', { name: 'Cả đời', years: null, order: 2 }),
    ],
    areas: [
      rec('ar1', { name: 'Thể chất', vision: 'Khỏe và bình an', order: 1 }),
      rec('ar2', { name: 'Sự nghiệp', vision: '', order: 2 }),
    ],
    longGoals: [
      rec('lg1', {
        areaId: 'ar2',
        milestoneId: 'ms2',
        parentId: '',
        name: 'Làm việc có trọng tâm',
        why: 'Để làm được lâu dài',
        due: '',
        status: 'active',
        startOn: '2026-12-01',
        criteria: '',
        metricFrom: null,
        metricNow: null,
        metricTo: null,
        unit: '',
        tradeoff: '',
        obstacle: '',
        solution: '',
      }),
      // Cha ở lĩnh vực khác: liên kết không bị gỡ khi chuyển.
      rec('lg2', {
        areaId: 'ar1',
        milestoneId: 'ms1',
        parentId: 'lg1',
        name: 'Chạy 10 km',
        why: '',
        due: '2027-06-30',
        status: 'active',
        startOn: '2026-12-07',
        criteria: 'Xong một giải 10 km',
        metricFrom: 2,
        metricNow: 4.5,
        metricTo: 10,
        unit: 'km',
        tradeoff: 'Bớt xem phim',
        obstacle: 'Hay tăng ca',
        solution: 'Chạy buổi sáng',
      }),
    ],
    cycles: [
      rec('cy1', {
        name: 'Chu kỳ 1',
        start: '2026-12-07',
        vision: 'Mười hai tuần tập trung',
        thresholdWork: 80,
        thresholdSelf: null,
        closedAt: '',
      }),
    ],
    goals: [
      rec('gl1', {
        cycleId: 'cy1',
        group: 'self',
        longGoalId: 'lg2',
        areaId: '',
        name: 'Chạy đều',
        why: 'Lấy lại sức bền',
        metric: 'Số km mỗi tuần',
        start: 0,
        current: 5,
        target: 20.5,
        unit: 'km',
        achieved: false,
        tradeoff: 'Dậy sớm',
        obstacle: 'Trời mưa',
        solution: 'Chạy trong nhà',
      }),
    ],
    tactics: [
      rec('tc1', {
        goalId: 'gl1',
        kind: 'habit',
        name: 'Chạy buổi sáng',
        desc: 'Chạy chậm\nGiãn cơ',
        priority: 'high',
        fromWeek: 1,
        toWeek: 12,
        days: [1, 3, 5],
        sessions: 3,
        start: '06:00',
        end: '06:45',
        active: true,
        notify: 'on',
      }),
    ],
    steps: [
      rec('st1', {
        tacticId: 'tc1',
        name: 'Mua giày',
        order: 1,
        done: true,
        doneOn: '2026-12-10',
      }),
      rec('st2', { tacticId: 'tc1', name: 'Chạy 3 km', order: 2, done: false, doneOn: '' }),
    ],
    weekTasks: [
      rec('wt1', {
        tacticId: 'tc1',
        week: 2,
        name: 'Chạy buổi sáng',
        desc: '',
        priority: 'medium',
        steps: ['Mua giày', 'Chạy 3 km'],
        days: [1, 3],
        start: '06:00',
        end: '06:45',
      }),
    ],
    dayTasks: [
      rec('dt1', {
        weekTaskId: 'wt1',
        date: '2026-12-14',
        start: '06:00',
        end: '06:45',
        name: '',
        desc: 'Công viên',
        priority: 'low',
        percent: null,
        feedback: '',
        notify: '',
        steps: ['Chạy 3 km'],
      }),
    ],
    blocks: [
      rec('bl1', {
        cycleId: 'cy1',
        week: 2,
        name: 'Strategic',
        color: 'blue',
        days: [2, 4],
        start: '08:00',
        end: '10:00',
        note: 'Không họp',
      }),
    ],
    dayReviews: [
      rec('2026-12-13', {
        date: '2026-12-13',
        gratitude: 'Trời đẹp',
        oneSentence: 'Một ngày yên',
        notes: '',
        freeFrom: '20:30',
        doneAt: '2026-12-13T14:00:00.000Z',
      }),
    ],
    weekReviews: [
      rec('cy1:1', {
        cycleId: 'cy1',
        week: 1,
        good: 'Đủ buổi chạy',
        obstacles: 'Ngủ muộn',
        adjust: 'Ngủ trước 23:00',
        commit: 'Chạy 3 buổi',
        doneAt: '',
      }),
    ],
    cycleReviews: [
      rec('cy1', { cycleId: 'cy1', lessons: 'Giữ nhịp', carryOver: 'Chạy đều', doneAt: '' }),
    ],
    diary: [
      rec('2026-12-12', { date: '2026-12-12', title: 'Bắt đầu', body: '=Không phải công thức' }),
    ],
  };
}
