// Dữ liệu mẫu KIỂU CŨ (trước Cuộc sống 7 mặt, kho phiên bản 1): lĩnh vực theo nhóm, tầm nhìn theo nhóm, mục tiêu dài
// hạn theo nhóm. Toàn dữ liệu bịa. Dùng cho test nâng cấp và đồng bộ lệch phiên bản.
import type { Rec } from '../../helpers/gas-world';
import { planSeed, T0 } from './fixtures';

const rec = (id: string, fields: Record<string, unknown>): Rec => ({
  id,
  createdAt: T0,
  updatedAt: T0,
  ...fields,
});

/** Mọi bảng kiểu cũ (cả `visions`), kèm một cặp mục tiêu dài hạn trùng tên giữa hai nhóm. */
export function legacySeed(): Record<string, Rec[]> {
  const base = planSeed();
  return {
    ...base,
    visions: [
      rec('vs1', { group: 'work', text: 'Làm việc có trọng tâm' }),
      rec('vs2', { group: 'self', text: 'Khỏe và bình an' }),
    ],
    milestones: [
      rec('ms1', { name: '1 năm', years: 1, order: 1 }),
      rec('ms2', { name: 'Cả đời', years: null, order: 2 }),
    ],
    areas: [
      rec('ar1', { group: 'self', name: 'Sức khỏe' }),
      rec('ar2', { group: 'work', name: 'Sức khỏe' }),
      rec('ar3', { group: 'work', name: 'Kỹ năng' }),
    ],
    longGoals: [
      rec('lg1', {
        group: 'self',
        milestoneId: 'ms2',
        areaId: 'ar1',
        parentId: '',
        name: 'Sống khỏe',
        why: 'Để làm được lâu dài',
        due: '',
        status: 'active',
      }),
      rec('lg2', {
        group: 'self',
        milestoneId: 'ms1',
        areaId: '',
        parentId: 'lg1',
        name: 'Chạy 10 km',
        why: '',
        due: '2027-06-30',
        status: 'active',
      }),
      rec('lg3', {
        group: 'work',
        milestoneId: 'ms1',
        areaId: 'ar3',
        parentId: '',
        name: 'Chạy 10 km', // trùng tên với lg2 ở nhóm khác
        why: '',
        due: '',
        status: 'active',
      }),
    ],
    goals: base.goals.map((g) => ({ ...g, areaId: 'ar1' })),
  };
}
