import type { BaseRecord } from '../../../src/core/storage/types';
import { addDays, diffDays, startOfWeek } from '../../../src/core/util/date';
import type {
  Block,
  Cycle,
  DayTask,
  DiaryEntry,
  Goal,
  LongGoal,
  Milestone,
  Step,
  Area,
  WeekReview,
  WeekTask,
} from '../../../src/plan/model/types';
import { normalizeSteps } from '../../../src/plan/service/step-normalize';
import { saveDayTask, suggestDay } from '../../../src/plan/service/day';
import { clearSampleData, hasSampleData, loadSampleData } from '../../../src/plan/service/sample';
import { PLAN_STORES } from '../../../src/plan/sheet/tables';
import { deleteDiary, saveDiary } from '../../../src/plan/service/diary';
import { saveWeekReview } from '../../../src/plan/service/review';
import { addTactic, addWeekTask, code, setup } from './helpers5';

// 2026-01-07 là Thứ Tư; tuần chứa nó bắt đầu 2026-01-05.
const NOW = () => new Date(2026, 0, 7, 10, 0);

describe('sample', () => {
  it('4a-mẫu loadSampleData tạo một chu kỳ chứa hôm nay, 2 mục tiêu mỗi nhóm, việc tuần của tuần này, việc ngày hôm nay và hôm qua (hôm qua có đánh giá); mọi id bắt đầu demo-', async () => {
    const { ctx, store } = await setup(NOW);
    await store.remove('cycles', 'c1');
    const had = new Set(
      PLAN_STORES.flatMap((t) =>
        store.all(t, { includeTrashed: true }).map((r) => `${t}/${(r as BaseRecord).id}`),
      ),
    );
    await loadSampleData(ctx);
    const cycles = store.all<Cycle>('cycles');
    expect(cycles).toHaveLength(1);
    expect(cycles[0].start).toBe(addDays(startOfWeek('2026-01-07', 1), -14));
    const goals = store.all<Goal>('goals');
    expect(goals.filter((g) => g.group === 'work')).toHaveLength(2);
    expect(goals.filter((g) => g.group === 'self')).toHaveLength(2);
    expect(store.all<WeekTask>('weekTasks').some((w) => w.week === 3)).toBe(true);
    expect(store.all('weekTasks').length).toBeGreaterThan(0);
    const days = store.all<DayTask>('dayTasks');
    expect(days.filter((d) => d.date === '2026-01-07').length).toBeGreaterThan(0);
    const yest = days.filter((d) => d.date === '2026-01-06');
    expect(yest.length).toBeGreaterThan(0);
    expect(yest.every((d) => d.percent !== null && d.percent !== undefined)).toBe(true);
    for (const t of PLAN_STORES) {
      for (const r of store.all<BaseRecord & { demo?: boolean }>(t, { includeTrashed: true })) {
        // Lĩnh vực và mốc có sẵn của bản cài mới có từ trước, không phải dữ liệu mẫu.
        if (r.demo !== true && !had.has(`${t}/${r.id}`)) expect(r.id).toMatch(/^demo-/);
      }
    }
  });

  it('4a-mẫu suggestDay(hôm nay) có ít nhất một đề xuất sau khi nạp mẫu', async () => {
    for (const d of [5, 7, 10, 11]) {
      const { ctx, store } = await setup(() => new Date(2026, 0, d, 10, 0));
      await store.remove('cycles', 'c1');
      await loadSampleData(ctx);
      expect(suggestDay(ctx, `2026-01-${String(d).padStart(2, '0')}`).length).toBeGreaterThan(0);
    }
  });

  it('4a-mẫu loadSampleData khi đã có mẫu thì báo plan.sample.present', async () => {
    const { ctx } = await setup(NOW);
    expect(hasSampleData(ctx)).toBe(false);
    await loadSampleData(ctx);
    expect(hasSampleData(ctx)).toBe(true);
    expect((await code(loadSampleData(ctx))).code).toBe('plan.sample.present');
  });

  it('4a-mẫu clearSampleData xóa hẳn bản ghi demo- và bản ghi người dùng tạo dưới cha demo-, giữ bản ghi khác', async () => {
    const { ctx, store } = await setup(NOW);
    const own = await addWeekTask(ctx, (await addTactic(ctx, 'work')).id);
    await loadSampleData(ctx);
    const mine = await saveDayTask(ctx, {
      weekTaskId: 'demo-wt-w1',
      date: '2026-01-07',
      start: '14:00',
      end: '15:00',
    });
    await store.trash('dayTasks', mine.task.id);
    const kept = await saveDayTask(ctx, {
      weekTaskId: own.id,
      date: '2026-01-07',
      start: '16:00',
      end: '17:00',
    });
    const n = await clearSampleData(ctx);
    expect(n).toBeGreaterThan(0);
    expect(hasSampleData(ctx)).toBe(false);
    expect(store.get('dayTasks', mine.task.id, { includeTrashed: true })).toBeUndefined();
    for (const t of PLAN_STORES) {
      for (const r of store.all<BaseRecord & { weekTaskId?: string }>(t, {
        includeTrashed: true,
      })) {
        expect(r.id.startsWith('demo-')).toBe(false);
        expect(r.weekTaskId?.startsWith('demo-') ?? false).toBe(false);
      }
    }
    expect(store.get('dayTasks', kept.task.id)).toBeDefined();
    expect(store.get('cycles', 'c1')).toBeDefined();
    expect(await clearSampleData(ctx)).toBe(0);
  });

  it('4a-mẫu nạp mẫu có mục tiêu trung hạn gắn vào lĩnh vực và mốc có sẵn, khối, tổng kết tuần, nhật ký', async () => {
    const { ctx, store } = await setup(NOW);
    const before = [store.all<Area>('areas'), store.all<Milestone>('milestones')];
    await loadSampleData(ctx);
    // Không tạo, đổi hay xóa lĩnh vực và mốc nào; không còn tầm nhìn.
    expect([store.all<Area>('areas'), store.all<Milestone>('milestones')]).toEqual(before);
    expect(store.all('areas')).toHaveLength(7);
    expect(store.all('milestones')).toHaveLength(3);
    expect(store.all('visions', { includeTrashed: true })).toHaveLength(0);
    const lgs = store.all<LongGoal>('longGoals');
    expect(lgs.map((l) => [l.id, l.areaId, l.milestoneId]).sort()).toEqual([
      ['demo-lg-self', 'ar-the-chat', 'ms-1-nam'],
      ['demo-lg-work', 'ar-su-nghiep', 'ms-3-nam'],
    ]);
    const goals = store.all<Goal>('goals');
    for (const lg of lgs) expect(goals.some((g) => g.longGoalId === lg.id)).toBe(true);
    expect(goals.filter((g) => !g.longGoalId)).toHaveLength(1);
    expect(goals.some((g) => g.areaId)).toBe(false);
    expect(store.all<WeekTask>('weekTasks').some((w) => w.steps.length > 0)).toBe(true);
    expect(store.all<Block>('blocks').filter((b) => b.week === 3)).toHaveLength(2);
    const wr = store.all<WeekReview>('weekReviews');
    expect(wr).toHaveLength(1);
    expect(wr[0]).toMatchObject({ id: 'demo-cycle:2', week: 2, demo: true });
    const diary = store.all<DiaryEntry>('diary');
    expect(diary).toHaveLength(2);
    expect(diary.every((d) => (d as unknown as { demo?: boolean }).demo === true)).toBe(true);
  });

  it('4a-mẫu lĩnh vực mặc định đã bị xóa thì kế hoạch mẫu gắn lĩnh vực khác còn sống; hết lĩnh vực thì bỏ kế hoạch mẫu', async () => {
    const { ctx, store } = await setup(NOW);
    await store.trash('areas', 'ar-su-nghiep');
    await loadSampleData(ctx);
    const work = store.get<LongGoal>('longGoals', 'demo-lg-work');
    expect(work?.areaId).toBeDefined();
    expect(work?.areaId).not.toBe('ar-su-nghiep');
    expect(store.get('areas', work!.areaId)).toBeDefined();
    await clearSampleData(ctx);
    for (const a of store.all<Area>('areas')) await store.trash('areas', a.id);
    await loadSampleData(ctx);
    expect(store.all('longGoals')).toHaveLength(0);
    expect(store.all<Goal>('goals').every((g) => !g.longGoalId)).toBe(true);
    // lĩnh vực đã xóa vẫn nằm trong thùng rác, không bị thêm hay xóa hẳn
    expect(store.all('areas', { includeTrashed: true })).toHaveLength(7);
  });

  it('4a-mẫu việc ngày hôm qua luôn thuộc việc tuần của tuần chứa hôm qua', async () => {
    for (const d of [5, 6, 7, 11]) {
      const { ctx, store } = await setup(() => new Date(2026, 0, d, 10, 0));
      await loadSampleData(ctx);
      const start = store.get<Cycle>('cycles', 'demo-cycle')?.start as string;
      const y = `2026-01-${String(d - 1).padStart(2, '0')}`;
      const week = Math.floor(diffDays(start, y) / 7) + 1;
      for (const t of store.all<DayTask>('dayTasks').filter((x) => x.date === y)) {
        expect(store.get<WeekTask>('weekTasks', t.weekTaskId)?.week).toBe(week);
      }
    }
  });

  it('4a-mẫu clearSampleData xóa cả bản ghi theo ngày có demo, giữ bản ghi của người dùng', async () => {
    const { ctx, store } = await setup(NOW);
    await loadSampleData(ctx);
    await saveDiary(ctx, '2026-01-03', { title: 'Của tôi', body: 'giữ' });
    await saveWeekReview(ctx, 'c1', 1, { good: 'tốt' });
    expect(hasSampleData(ctx)).toBe(true);
    await clearSampleData(ctx);
    expect(hasSampleData(ctx)).toBe(false);
    expect(store.all<DiaryEntry>('diary').map((d) => d.id)).toEqual(['2026-01-03']);
    expect(store.all<WeekReview>('weekReviews').map((r) => r.id)).toEqual(['c1:1']);
    expect(store.all('visions', { includeTrashed: true })).toHaveLength(0);
    expect(store.get('cycles', 'c1')).toBeDefined();
    // Lĩnh vực và mốc có sẵn không bị xóa theo mẫu.
    expect(store.all('areas')).toHaveLength(7);
    expect(store.all('milestones')).toHaveLength(3);
  });

  it('4a-mẫu nạp mẫu không ghi đè nhật ký của người dùng cùng ngày, kể cả mục đã xóa', async () => {
    const { ctx, store } = await setup(NOW);
    await saveDiary(ctx, '2026-01-06', { title: 'Của tôi', body: 'giữ 1' });
    await saveDiary(ctx, '2026-01-04', { title: 'Đã xóa', body: 'giữ 2' });
    await deleteDiary(ctx, '2026-01-04');
    await loadSampleData(ctx);
    await clearSampleData(ctx);
    expect(store.get<DiaryEntry>('diary', '2026-01-06')?.body).toBe('giữ 1');
    expect(store.get<DiaryEntry>('diary', '2026-01-04', { includeTrashed: true })?.body).toBe(
      'giữ 2',
    );
  });

  it('4a-mẫu mục nhật ký mẫu đã được người dùng sửa thì clearSampleData giữ lại', async () => {
    const { ctx, store } = await setup(NOW);
    await loadSampleData(ctx);
    await saveDiary(ctx, '2026-01-06', { body: 'tôi đã viết lại' });
    await clearSampleData(ctx);
    expect(store.get<DiaryEntry>('diary', '2026-01-06')?.body).toBe('tôi đã viết lại');
    expect(store.get('diary', '2026-01-04')).toBeUndefined();
  });
});

describe('sample steps', () => {
  it('FR-STEP-18 dữ liệu mẫu có 3 bước demo và đã chuẩn', async () => {
    const { ctx, store } = await setup();
    await loadSampleData(ctx);
    expect(
      store
        .all<Step>('steps')
        .map((s) => [s.id, s.done])
        .sort(),
    ).toEqual([
      ['demo-st-1', true],
      ['demo-st-2', false],
      ['demo-st-3', false],
    ]);
    expect(await normalizeSteps(ctx)).toBe(0);
  });
});
