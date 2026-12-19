import { describe, expect, it } from 'vitest';
import { formatProgress, progressIndex } from '../../../src/plan/service/progress';
import { setup } from './helpers5';

type Ctx = Awaited<ReturnType<typeof setup>>['ctx'];

const put = (ctx: Ctx, table: string, rec: Record<string, unknown>) =>
  ctx.store.put(table as never, rec as never);

async function goal(ctx: Ctx, id: string, over: Record<string, unknown> = {}) {
  await put(ctx, 'goals', {
    id,
    cycleId: 'c1',
    group: 'work',
    name: id,
    why: '',
    metric: '',
    start: null,
    current: null,
    target: null,
    unit: '',
    achieved: false,
    ...over,
  });
}
async function tactic(ctx: Ctx, id: string, goalId: string) {
  await put(ctx, 'tactics', {
    id,
    goalId,
    kind: 'once',
    name: id,
    desc: '',
    priority: 'normal',
    fromWeek: 1,
    toWeek: 12,
    days: [],
    sessions: null,
    active: true,
  });
}
async function week(ctx: Ctx, id: string, tacticId: string, steps: string[] = []) {
  await put(ctx, 'weekTasks', {
    id,
    tacticId,
    week: 1,
    name: id,
    desc: '',
    priority: 'normal',
    steps,
    days: [],
  });
}
async function step(ctx: Ctx, tacticId: string, name: string, done: boolean, order: number | null) {
  await put(ctx, 'steps', { id: `s-${tacticId}-${name}`, tacticId, name, order, done });
}
async function day(
  ctx: Ctx,
  id: string,
  weekTaskId: string,
  percent: number | null,
  steps?: string[],
) {
  await put(ctx, 'dayTasks', {
    id,
    weekTaskId,
    date: '2026-01-05',
    start: '08:00',
    end: '09:00',
    name: '',
    desc: '',
    priority: 'normal',
    percent,
    feedback: '',
    ...(steps ? { steps } : {}),
  });
}
async function long(ctx: Ctx, id: string, over: Record<string, unknown> = {}) {
  await put(ctx, 'longGoals', {
    id,
    group: 'work',
    milestoneId: 'm',
    name: id,
    why: '',
    status: 'active',
    ...over,
  });
}

describe('tiến độ cộng dồn', () => {
  it('FR-PROG-01 việc ngày chưa đánh giá là 0, có percent thì lấy percent', async () => {
    const { ctx } = await setup();
    await goal(ctx, 'g');
    await tactic(ctx, 't', 'g');
    await week(ctx, 'w', 't');
    await day(ctx, 'd1', 'w', null);
    await day(ctx, 'd2', 'w', 60);
    const p = progressIndex(ctx);
    expect(p.of('dayTasks', 'd1').value).toBe(0);
    expect(p.of('dayTasks', 'd2').value).toBe(60);
  });

  it('FR-PROG-02 việc tuần 5 việc ngày [100,100,null,null,null] là 40', async () => {
    const { ctx } = await setup();
    await goal(ctx, 'g');
    await tactic(ctx, 't', 'g');
    await week(ctx, 'w', 't');
    for (const [i, v] of [100, 100, null, null, null].entries()) await day(ctx, `d${i}`, 'w', v);
    expect(progressIndex(ctx).of('weekTasks', 'w').value).toBe(40);
  });

  it('FR-PROG-03a việc tuần xếp 5 bước, xong 3 là 60', async () => {
    const { ctx } = await setup();
    await goal(ctx, 'g');
    await tactic(ctx, 't', 'g');
    for (const [i, n] of ['a', 'b', 'c', 'd', 'e'].entries()) await step(ctx, 't', n, i < 3, i + 1);
    await week(ctx, 'w', 't', ['a', 'b', 'c', 'd', 'e']);
    expect(progressIndex(ctx).of('weekTasks', 'w').value).toBe(60);
  });

  it('FR-PROG-03b việc tuần có bước thì bỏ qua việc ngày (60, không phải 80)', async () => {
    const { ctx } = await setup();
    await goal(ctx, 'g');
    await tactic(ctx, 't', 'g');
    for (const [i, n] of ['a', 'b', 'c', 'd', 'e'].entries()) await step(ctx, 't', n, i < 3, i + 1);
    await week(ctx, 'w', 't', ['a', 'b', 'c', 'd', 'e']);
    await day(ctx, 'd', 'w', 100);
    expect(progressIndex(ctx).of('weekTasks', 'w').value).toBe(60);
  });

  it('FR-PROG-03c việc tuần không bước không việc ngày là 0', async () => {
    const { ctx } = await setup();
    await goal(ctx, 'g');
    await tactic(ctx, 't', 'g');
    await week(ctx, 'w', 't');
    expect(progressIndex(ctx).of('weekTasks', 'w')).toEqual({ value: 0, done: false });
  });

  it('FR-PROG-04 nhiệm vụ là trung bình việc tuần (40, 80 → 60)', async () => {
    const { ctx } = await setup();
    await goal(ctx, 'g');
    await tactic(ctx, 't', 'g');
    await week(ctx, 'w1', 't');
    await week(ctx, 'w2', 't');
    await day(ctx, 'd1', 'w1', 40);
    await day(ctx, 'd2', 'w2', 80);
    expect(progressIndex(ctx).of('weekTasks', 'w1').value).toBe(40);
    expect(progressIndex(ctx).of('weekTasks', 'w2').value).toBe(80);
    expect(progressIndex(ctx).of('tactics', 't').value).toBe(60);
  });

  it('FR-PROG-05a mục tiêu là trung bình nhiệm vụ', async () => {
    const { ctx } = await setup();
    await goal(ctx, 'g');
    await tactic(ctx, 't1', 'g');
    await tactic(ctx, 't2', 'g');
    await week(ctx, 'w1', 't1');
    await week(ctx, 'w2', 't2');
    await day(ctx, 'd', 'w2', 100);
    expect(progressIndex(ctx).of('goals', 'g')).toEqual({ value: 50, done: false });
  });

  it('FR-PROG-05b chỉ số đạt thì xong 100', async () => {
    const { ctx } = await setup();
    await goal(ctx, 'g', { current: 2, target: 2 });
    expect(progressIndex(ctx).of('goals', 'g')).toEqual({ value: 100, done: true });
  });

  it('FR-PROG-05c cờ achieved thì xong 100', async () => {
    const { ctx } = await setup();
    await goal(ctx, 'g', { achieved: true });
    expect(progressIndex(ctx).of('goals', 'g')).toEqual({ value: 100, done: true });
  });

  it('FR-PROG-06a dài hạn bỏ con dropped khỏi trung bình', async () => {
    const { ctx } = await setup();
    await long(ctx, 'L');
    await goal(ctx, 'g', { longGoalId: 'L', achieved: false });
    await tactic(ctx, 't', 'g');
    await week(ctx, 'w', 't');
    await day(ctx, 'd', 'w', 70);
    await long(ctx, 'L2', { parentId: 'L', status: 'dropped' });
    expect(progressIndex(ctx).of('longGoals', 'L').value).toBe(70);
  });

  it('FR-PROG-06b dài hạn achieved là 100', async () => {
    const { ctx } = await setup();
    await long(ctx, 'L', { status: 'achieved' });
    expect(progressIndex(ctx).of('longGoals', 'L')).toEqual({ value: 100, done: true });
  });

  it('FR-PROG-06c dài hạn không con là 0, id lạ là 0', async () => {
    const { ctx } = await setup();
    await long(ctx, 'L');
    const p = progressIndex(ctx);
    expect(p.of('longGoals', 'L')).toEqual({ value: 0, done: false });
    expect(p.of('goals', 'nope')).toEqual({ value: 0, done: false });
  });

  it('FR-PROG-07 vòng parentId A↔B không treo', async () => {
    const { ctx } = await setup();
    await long(ctx, 'A', { parentId: 'B' });
    await long(ctx, 'B', { parentId: 'A' });
    const p = progressIndex(ctx);
    for (const id of ['A', 'B']) {
      const r = p.of('longGoals', id);
      expect(r.value).toBeGreaterThanOrEqual(0);
      expect(r.value).toBeLessThanOrEqual(100);
      expect(typeof r.done).toBe('boolean');
    }
  });

  it('FR-PROG-07b cha mất tích không lỗi', async () => {
    const { ctx } = await setup();
    await long(ctx, 'L', { parentId: 'missing-parent' });
    await goal(ctx, 'g', { longGoalId: 'missing-long', current: 3, target: 2 });
    const p = progressIndex(ctx);
    expect(p.of('longGoals', 'L')).toEqual({ value: 0, done: false });
    expect(p.of('goals', 'g')).toEqual({ value: 100, done: true });
    expect(p.of('longGoals', 'missing-id')).toEqual({ value: 0, done: false });
  });

  it('FR-PROG-08 formatProgress làm tròn và dấu xong', () => {
    expect(formatProgress({ value: 44.6, done: false })).toBe('45%');
    expect(formatProgress({ value: 100, done: true })).toBe('✓ 100%');
  });

  it('FR-STEP-10 nhiệm vụ 10 bước, xong 4, chỉ 4 bước được xếp → 40', async () => {
    const { ctx } = await setup();
    await goal(ctx, 'g');
    await tactic(ctx, 't', 'g');
    for (let i = 0; i < 10; i++) await step(ctx, 't', `s${i}`, i < 4, i + 1);
    await week(ctx, 'w', 't', ['s0', 's1', 's2', 's3']);
    expect(progressIndex(ctx).of('tactics', 't').value).toBe(40);
  });

  it('FR-STEP-11 việc tuần xếp [A,B,C], xong A → 33.3, bỏ qua việc ngày', async () => {
    const { ctx } = await setup();
    await goal(ctx, 'g');
    await tactic(ctx, 't', 'g');
    await step(ctx, 't', 'A', true, 1);
    await step(ctx, 't', 'B', false, 2);
    await step(ctx, 't', 'C', false, 3);
    await week(ctx, 'w', 't', ['A', 'B', 'C', 'Ma']);
    await day(ctx, 'd', 'w', 100);
    expect(progressIndex(ctx).of('weekTasks', 'w').value).toBeCloseTo(33.3, 1);
  });

  it('FR-STEP-12 việc ngày steps [A] với A xong, percent null → 100; không steps = percent', async () => {
    const { ctx } = await setup();
    await goal(ctx, 'g');
    await tactic(ctx, 't', 'g');
    await step(ctx, 't', 'A', true, 1);
    await week(ctx, 'w', 't');
    await day(ctx, 'd1', 'w', null, ['A']);
    await day(ctx, 'd2', 'w', 30);
    const p = progressIndex(ctx);
    expect(p.of('dayTasks', 'd1')).toEqual({ value: 100, done: true });
    expect(p.of('dayTasks', 'd2').value).toBe(30);
  });

  it('FR-STEP-13 nhiệm vụ không bước → trung bình việc tuần như cũ', async () => {
    const { ctx } = await setup();
    await goal(ctx, 'g');
    await tactic(ctx, 't', 'g');
    await week(ctx, 'w1', 't');
    await week(ctx, 'w2', 't');
    await day(ctx, 'd1', 'w1', 100);
    expect(progressIndex(ctx).of('tactics', 't').value).toBe(50);
  });

  it('FR-STEP-13b tên không trỏ tới bước sống bị bỏ qua: việc ngày dùng percent, việc tuần dùng TB việc ngày', async () => {
    const { ctx } = await setup();
    await goal(ctx, 'g');
    await tactic(ctx, 't', 'g');
    await step(ctx, 't', 'A', true, 1);
    await week(ctx, 'w', 't', ['Không có']);
    await day(ctx, 'd1', 'w', 50, ['Không có']);
    await day(ctx, 'd2', 'w', 100);
    const p = progressIndex(ctx);
    expect(p.of('dayTasks', 'd1').value).toBe(50);
    expect(p.of('weekTasks', 'w').value).toBe(75);
  });
});
