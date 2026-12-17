import type { Block } from '../../../src/plan/model/types';
import {
  BLOCK_PRESETS,
  copyBlocksFromPreviousWeek,
  saveBlock,
} from '../../../src/plan/service/block';
import { code, setup } from './helpers5';

describe('block', () => {
  it('FR-WEEK-04 chép khối tuần trước', async () => {
    const { ctx, store } = await setup();
    expect(BLOCK_PRESETS.map((p) => p.name)).toEqual(['Strategic', 'Buffer', 'Breakout']);
    const b = await saveBlock(ctx, {
      cycleId: 'c1',
      week: 1,
      name: 'Strategic',
      start: '08:00',
      end: '09:00',
      days: [1, 3],
    });
    await saveBlock(ctx, { cycleId: 'c1', week: 1, name: 'Buffer', start: '16:00', end: '17:00' });
    await saveBlock(ctx, { cycleId: 'c1', week: 3, name: 'Khác', start: '10:00', end: '11:00' });
    expect(await copyBlocksFromPreviousWeek(ctx, 'c1', 2)).toBe(2);
    const w2 = store.all<Block>('blocks').filter((x) => x.week === 2);
    expect(w2.map((x) => x.name).sort()).toEqual(['Buffer', 'Strategic']);
    expect(w2.find((x) => x.name === 'Strategic')).toMatchObject({ days: [1, 3], color: b.color });
    expect(w2.every((x) => x.id !== b.id)).toBe(true);
    // chạy lại không nhân đôi
    expect(await copyBlocksFromPreviousWeek(ctx, 'c1', 2)).toBe(0);
    expect(store.all('blocks')).toHaveLength(5);
    expect((await code(copyBlocksFromPreviousWeek(ctx, 'c1', 1))).code).toBe('plan.block.week');
    expect(
      (
        await code(
          saveBlock(ctx, { cycleId: 'c1', week: 1, name: 'x', start: '10:00', end: '09:00' }),
        )
      ).code,
    ).toBe('plan.block.end_before_start');
  });

  it('FR-WEEK-04 chép khối tuần 12 sang tuần 13', async () => {
    const { ctx, store } = await setup();
    await saveBlock(ctx, { cycleId: 'c1', week: 12, name: 'Buffer', start: '16:00', end: '17:00' });
    expect(await copyBlocksFromPreviousWeek(ctx, 'c1', 13)).toBe(1);
    expect(store.all<Block>('blocks').filter((b) => b.week === 13)).toHaveLength(1);
    await saveBlock(ctx, { cycleId: 'c1', week: 13, name: 'X', start: '10:00', end: '11:00' });
    expect((await code(copyBlocksFromPreviousWeek(ctx, 'c1', 14))).code).toBe('plan.block.week');
    const bad = saveBlock(ctx, {
      cycleId: 'c1',
      week: 14,
      name: 'x',
      start: '10:00',
      end: '11:00',
    });
    expect((await code(bad)).code).toBe('plan.block.week');
  });
});
