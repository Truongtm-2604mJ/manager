import { saveDayTask } from '../../../src/plan/service/day';
import {
  completeCycleReview,
  completeDayReview,
  completeWeekReview,
  cycleReviewAvailable,
  cycleReviewView,
  dayReviewView,
  saveDayReview,
  saveWeekReview,
} from '../../../src/plan/service/review';
import { saveGoal } from '../../../src/plan/service/goal';
import type { Cycle, CycleReview, WeekReview } from '../../../src/plan/model/types';
import { addTactic, addWeekTask, setup } from './helpers5';

describe('review', () => {
  it('FR-REV-02 tổng kết ngày liệt kê việc chưa đánh giá', async () => {
    const { ctx } = await setup();
    const t = await addTactic(ctx, 'work');
    const w = await addWeekTask(ctx, t.id);
    await saveDayTask(ctx, { weekTaskId: w.id, date: '2026-01-05', start: '08:00', end: '09:00' });
    await saveDayTask(ctx, {
      weekTaskId: w.id,
      date: '2026-01-05',
      start: '10:00',
      end: '11:00',
      percent: 100,
    });
    const v = dayReviewView(ctx, '2026-01-05');
    expect(v.unrated).toHaveLength(1);
    expect(v.score.work).toMatchObject({ planned: 2, done: 1 });
    expect(v.review).toBeNull();
    await saveDayReview(ctx, '2026-01-05', { gratitude: 'a' });
    await saveDayReview(ctx, '2026-01-05', { oneSentence: 'b' });
    const r = await completeDayReview(ctx, '2026-01-05');
    expect(r).toMatchObject({
      id: '2026-01-05',
      gratitude: 'a',
      oneSentence: 'b',
      freeFrom: '19:00',
    });
    expect(r.doneAt).toBeTruthy();
    expect(dayReviewView(ctx, '2026-01-05').review?.doneAt).toBe(r.doneAt);
  });

  it('FR-REV-03 xong tuần dẫn sang tuần sau', async () => {
    const { ctx, store } = await setup();
    await saveWeekReview(ctx, 'c1', 1, { good: 'g' });
    expect(await completeWeekReview(ctx, 'c1', 1)).toEqual({ next: { cycleId: 'c1', week: 2 } });
    const rec = store.get<WeekReview>('weekReviews', 'c1:1');
    expect(rec?.good).toBe('g');
    expect(rec?.doneAt).toBeTruthy();
    expect(await completeWeekReview(ctx, 'c1', 12)).toEqual({ next: null });
  });

  it('FR-REV-03 hoàn tất lần hai giữ nguyên doneAt', async () => {
    let tick = 0;
    const { ctx, store } = await setup(() => new Date(2026, 0, 5, 10, 0, 0, tick++));
    await completeWeekReview(ctx, 'c1', 1);
    const first = store.get<WeekReview>('weekReviews', 'c1:1')?.doneAt;
    await completeWeekReview(ctx, 'c1', 1);
    expect(store.get<WeekReview>('weekReviews', 'c1:1')?.doneAt).toBe(first);
  });

  it('FR-REV-04 mời từ ngày cuối tuần 12; xong thì đóng chu kỳ và gợi ý ngày mới', async () => {
    const { ctx, store } = await setup();
    await saveGoal(ctx, {
      cycleId: 'c1',
      group: 'work',
      name: 'G',
      start: 0,
      current: 5,
      target: 10,
    });
    expect(cycleReviewAvailable(ctx, 'c1', '2026-03-28')).toBe(false);
    expect(cycleReviewAvailable(ctx, 'c1', '2026-03-29')).toBe(true);
    const view = cycleReviewView(ctx, 'c1');
    expect(view.goals[0].progress).toBe(0.5);
    expect(view.score.work).toEqual({ average: null, weeksPassed: 0 });
    const out = await completeCycleReview(ctx, 'c1');
    expect(out.suggestStart).toBe('2026-03-30');
    expect(store.get<Cycle>('cycles', 'c1')?.closedAt).toBeTruthy();
    expect(cycleReviewAvailable(ctx, 'c1', '2026-03-29')).toBe(false);
    expect(store.get<CycleReview>('cycleReviews', 'c1')?.doneAt).toBeTruthy();
  });
});
