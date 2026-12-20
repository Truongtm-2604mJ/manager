// Dữ liệu mẫu (thiết kế 4a). Mọi id bắt đầu `demo-`; đồng bộ và kết nối bị từ chối khi còn mẫu.
import { AppError } from '../../core/errors';
import type { BaseRecord } from '../../core/storage/types';
import { addDays, diffDays, startOfWeek } from '../../core/util/date';
import { PLAN_STORES } from '../sheet/tables';
import type {
  Area,
  Block,
  Cycle,
  DayTask,
  DiaryEntry,
  Goal,
  LongGoal,
  Milestone,
  Step,
  Tactic,
  Weekday,
  WeekReview,
  WeekTask,
} from '../model/types';
import { CHILDREN, collect } from './cascade';
import type { PlanCtx } from './context';
import { settings, today } from './context';

export const SAMPLE_PREFIX = 'demo-';

// Bản ghi khóa theo ngày hoặc `<chu kỳ>:<tuần>` không mang được tiền tố id nên đánh dấu `demo: true`.
const isDemo = (rec: BaseRecord): boolean =>
  rec.id.startsWith(SAMPLE_PREFIX) || (rec as BaseRecord & { demo?: boolean }).demo === true;

export function hasSampleData(ctx: PlanCtx): boolean {
  return PLAN_STORES.some((t) => ctx.store.all(t, { includeTrashed: true }).some(isDemo));
}

const ALL_DAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 7];
const WORK_DAYS: Weekday[] = [1, 2, 3, 4, 5];

interface TacticSpec {
  key: string;
  group: 'work' | 'self';
  goal: number;
  name: string;
  kind: 'habit' | 'weekly';
  days: Weekday[];
}

const GOALS: { group: 'work' | 'self'; name: string; why: string; metric: string }[] = [
  { group: 'work', name: 'Mẫu: Hoàn thành dự án A', why: 'Giao đúng hạn', metric: 'Hạng mục xong' },
  { group: 'work', name: 'Mẫu: Học kỹ năng mới', why: 'Mở rộng cơ hội', metric: 'Bài đã học' },
  { group: 'self', name: 'Mẫu: Khỏe hơn', why: 'Đủ năng lượng', metric: 'Buổi tập' },
  { group: 'self', name: 'Mẫu: Đọc nhiều hơn', why: 'Mở mang', metric: 'Cuốn sách' },
];

const TACTICS: TacticSpec[] = [
  { key: 'w1', group: 'work', goal: 0, name: 'Mẫu: Làm việc sâu', kind: 'habit', days: WORK_DAYS },
  { key: 'w2', group: 'work', goal: 1, name: 'Mẫu: Học một bài', kind: 'weekly', days: [2, 4] },
  { key: 's1', group: 'self', goal: 2, name: 'Mẫu: Tập thể dục', kind: 'habit', days: ALL_DAYS },
  { key: 's2', group: 'self', goal: 3, name: 'Mẫu: Đọc sách', kind: 'weekly', days: ALL_DAYS },
];

/** Kế hoạch dài hạn mẫu và mặt, mốc có sẵn mà nó muốn gắn vào (không có thì lấy cái đầu tiên còn sống). */
const DEMO_PLANS = [
  {
    id: 'demo-lg-work',
    areaId: 'ar-su-nghiep',
    milestoneId: 'ms-3-nam',
    name: 'Mẫu: Trở thành trưởng nhóm',
    why: 'Dẫn dắt dự án lớn hơn',
  },
  {
    id: 'demo-lg-self',
    areaId: 'ar-the-chat',
    milestoneId: 'ms-1-nam',
    name: 'Mẫu: Duy trì thể lực tốt',
    why: 'Đủ sức cho mọi việc khác',
  },
];

const DEMO_STEPS = [
  { name: 'Chọn việc quan trọng nhất', done: true },
  { name: 'Làm không gián đoạn', done: false },
  { name: 'Ghi lại kết quả', done: false },
];

/** Nạp một chu kỳ mẫu chứa hôm nay (tuần 3), việc tuần và việc ngày hôm nay, hôm qua. */
export async function loadSampleData(ctx: PlanCtx): Promise<void> {
  if (hasSampleData(ctx)) throw new AppError('plan.sample.present');
  const todayY = today(ctx);
  const yesterday = addDays(todayY, -1);
  const start = addDays(startOfWeek(todayY, settings(ctx).firstDay), -14);
  const yWeek = Math.floor(diffDays(start, yesterday) / 7) + 1;

  const areas = ctx.store.all<Area>('areas');
  const milestones = ctx.store.all<Milestone>('milestones');
  const first = <T extends { id: string }>(list: T[], id: string): string | undefined =>
    (list.find((x) => x.id === id) ?? list[0])?.id;
  const plans = DEMO_PLANS.flatMap((p) => {
    const areaId = first(areas, p.areaId);
    const milestoneId = first(milestones, p.milestoneId);
    return areaId && milestoneId ? [{ ...p, areaId, milestoneId }] : [];
  });
  // Mục tiêu 1, 2 gắn kế hoạch việc; mục tiêu 3 gắn kế hoạch sức khỏe; mục tiêu 4 để chưa gắn.
  const planOf = (goal: number): string | undefined => {
    const id = goal < 2 ? 'demo-lg-work' : goal === 2 ? 'demo-lg-self' : undefined;
    return plans.some((p) => p.id === id) ? id : undefined;
  };

  await ctx.store.batch((tx) => {
    tx.put<Cycle>('cycles', {
      id: 'demo-cycle',
      name: 'Mẫu: Chu kỳ 12 tuần',
      start,
      vision: 'Dữ liệu mẫu để làm quen với ứng dụng',
      thresholdWork: null,
      thresholdSelf: null,
    });
    GOALS.forEach((g, i) =>
      tx.put<Goal>('goals', {
        id: `demo-goal-${i + 1}`,
        cycleId: 'demo-cycle',
        group: g.group,
        name: g.name,
        why: g.why,
        metric: g.metric,
        start: 0,
        current: 0,
        target: 12,
        unit: '',
        achieved: false,
        ...(planOf(i) ? { longGoalId: planOf(i) } : {}),
      }),
    );
    // Kế hoạch mẫu gắn vào mặt và mốc có sẵn; không tạo hay xóa mặt, mốc nào.
    for (const p of plans) {
      tx.put<LongGoal>('longGoals', {
        id: p.id,
        areaId: p.areaId,
        milestoneId: p.milestoneId,
        name: p.name,
        why: p.why,
        status: 'active',
      });
    }
    DEMO_STEPS.forEach((s, i) =>
      tx.put<Step>('steps', {
        id: `demo-st-${i + 1}`,
        tacticId: 'demo-tactic-w1',
        name: s.name,
        order: i + 1,
        done: s.done,
        ...(s.done ? { doneOn: addDays(todayY, -1) } : {}),
      }),
    );
    for (const t of TACTICS) {
      tx.put<Tactic>('tactics', {
        id: `demo-tactic-${t.key}`,
        goalId: `demo-goal-${t.goal + 1}`,
        kind: t.kind,
        name: t.name,
        desc: '',
        priority: t.group === 'work' ? 'high' : 'medium',
        fromWeek: 1,
        toWeek: 12,
        days: t.days,
        sessions: null,
        active: true,
      });
      tx.put<WeekTask>('weekTasks', {
        id: `demo-wt-${t.key}`,
        tacticId: `demo-tactic-${t.key}`,
        week: 3,
        name: t.name,
        desc: '',
        priority: t.group === 'work' ? 'high' : 'medium',
        steps: t.key === 'w1' ? DEMO_STEPS.map((s) => s.name) : [],
        days: t.days,
      });
      if (yWeek !== 3 && t.key.endsWith('1')) {
        tx.put<WeekTask>('weekTasks', {
          id: `demo-wt-${t.key}-y`,
          tacticId: `demo-tactic-${t.key}`,
          week: yWeek,
          name: t.name,
          desc: '',
          priority: t.group === 'work' ? 'high' : 'medium',
          steps: [],
          days: t.days,
        });
      }
    }
    const yId = (k: string): string => (yWeek === 3 ? k : `${k}-y`);
    const day = (
      id: string,
      wt: string,
      date: string,
      s: string,
      e: string,
      percent: DayTask['percent'],
      feedback: string,
    ): void => {
      tx.put<DayTask>('dayTasks', {
        id,
        weekTaskId: `demo-wt-${wt}`,
        date,
        start: s,
        end: e,
        name: '',
        desc: '',
        priority: wt.startsWith('w') ? 'high' : 'medium',
        percent,
        feedback,
        ...(id === 'demo-dt-1' ? { steps: [DEMO_STEPS[1].name] } : {}),
      });
    };
    day('demo-dt-1', 'w1', todayY, '09:00', '10:30', null, '');
    day('demo-dt-2', 's1', todayY, '19:00', '19:30', null, '');
    day('demo-dt-3', yId('w1'), yesterday, '09:00', '10:30', 100, 'Xong sớm');
    day('demo-dt-4', yId('s1'), yesterday, '19:00', '19:30', 50, 'Mới được một nửa');
    tx.put<Block>('blocks', {
      id: 'demo-block-1',
      cycleId: 'demo-cycle',
      week: 3,
      name: 'Strategic',
      color: 'purple',
      days: [1, 3],
      start: '14:00',
      end: '16:00',
      note: '',
    });
    tx.put<Block>('blocks', {
      id: 'demo-block-2',
      cycleId: 'demo-cycle',
      week: 3,
      name: 'Buffer',
      color: 'gray',
      days: [5],
      start: '16:00',
      end: '17:00',
      note: '',
    });
    tx.put<WeekReview & { demo: boolean }>('weekReviews', {
      id: 'demo-cycle:2',
      cycleId: 'demo-cycle',
      week: 2,
      good: 'Giữ được nhịp làm việc sâu',
      obstacles: 'Họp nhiều giữa tuần',
      adjust: 'Chặn giờ làm việc sâu trong lịch',
      commit: 'Tập thể dục ít nhất 4 buổi',
      demo: true,
    });
    const earlier = addDays(todayY, -3);
    const entries: [string, string, string][] = [
      [yesterday, 'Mẫu: Một ngày tốt', 'Làm xong phần việc chính sớm hơn dự kiến.'],
      [earlier, 'Mẫu: Ghi chú ngắn', 'Nhớ nghỉ ngơi đủ giấc.'],
    ];
    for (const [date, title, body] of entries) {
      // Khóa theo ngày: không ghi đè mục của người dùng (kể cả mục trong thùng rác).
      if (ctx.store.get('diary', date, { includeTrashed: true })) continue;
      tx.put<DiaryEntry & { demo: boolean }>('diary', { id: date, date, title, body, demo: true });
    }
  });
}

/** Xóa hẳn bản ghi `demo-` và mọi con cháu của chúng (kể cả bản ghi người dùng tạo dưới cha mẫu). */
export async function clearSampleData(ctx: PlanCtx): Promise<number> {
  const victims = new Map<string, { table: string; id: string }>();
  const add = (table: string, id: string): void => {
    victims.set(`${table}/${id}`, { table, id });
  };
  for (const table of PLAN_STORES) {
    for (const rec of ctx.store.all<BaseRecord>(table, { includeTrashed: true })) {
      if (!isDemo(rec)) continue;
      add(table, rec.id);
      if (CHILDREN[table]) {
        for (const n of collect(ctx.store, table, rec.id, () => true)) add(n.table, n.rec.id);
      }
    }
  }
  if (victims.size === 0) return 0;
  await ctx.store.batch((tx) => {
    for (const v of victims.values()) tx.remove(v.table, v.id);
  });
  return victims.size;
}
