// Khối thời gian theo tuần (FR-WEEK-04).
import { AppError } from '../../core/errors';
import { newId } from '../../core/util/id';
import type { Hm } from '../../core/util/time';
import { isHm, toMinutes } from '../../core/util/time';
import type { Block, BlockColor, Cycle, Weekday } from '../model/types';
import type { PlanCtx } from './context';
import { existing } from './context';
import { REVIEW_WEEK } from './cycle';

export const BLOCK_PRESETS: { name: string; color: BlockColor }[] = [
  { name: 'Strategic', color: 'purple' },
  { name: 'Buffer', color: 'gray' },
  { name: 'Breakout', color: 'orange' },
];

export interface BlockInput {
  id?: string;
  cycleId: string;
  week: number;
  name: string;
  start: Hm;
  end: Hm;
  color?: BlockColor;
  days?: Weekday[];
  note?: string;
}

export async function saveBlock(ctx: PlanCtx, input: BlockInput): Promise<Block> {
  const { store } = ctx;
  const cur = existing<Block>(ctx, 'blocks', input.id);
  if (!input.cycleId || !store.get<Cycle>('cycles', input.cycleId)) {
    throw new AppError('plan.block.cycle_required', input.cycleId);
  }
  if (!Number.isInteger(input.week) || input.week < 1 || input.week > REVIEW_WEEK) {
    throw new AppError('plan.block.week', String(input.week));
  }
  const name = input.name.trim();
  if (!name) throw new AppError('plan.block.name_required');
  for (const h of [input.start, input.end]) if (!isHm(h)) throw new AppError('plan.block.time', h);
  if (toMinutes(input.end) <= toMinutes(input.start)) {
    throw new AppError('plan.block.end_before_start');
  }
  return store.put<Block>('blocks', {
    id: cur?.id ?? input.id ?? newId('bl'),
    cycleId: input.cycleId,
    week: input.week,
    name,
    color: input.color ?? cur?.color ?? 'gray',
    days: input.days ?? cur?.days ?? [],
    start: input.start,
    end: input.end,
    note: input.note ?? cur?.note ?? '',
  });
}

const sig = (b: Block): string => `${b.name}|${b.start}|${b.end}|${[...b.days].sort().join(',')}`;

/** Chép khối của tuần trước sang `week`; bỏ qua khối đã có y hệt. Trả số khối mới. */
export async function copyBlocksFromPreviousWeek(
  ctx: PlanCtx,
  cycleId: string,
  week: number,
): Promise<number> {
  if (!Number.isInteger(week) || week < 2 || week > REVIEW_WEEK) {
    throw new AppError('plan.block.week', String(week));
  }
  const all = ctx.store.all<Block>('blocks').filter((b) => b.cycleId === cycleId);
  const have = new Set(all.filter((b) => b.week === week).map(sig));
  const fresh = all.filter((b) => b.week === week - 1 && !have.has(sig(b)));
  await ctx.store.batch((tx) => {
    for (const b of fresh) {
      tx.put<Block>('blocks', {
        id: newId('bl'),
        cycleId,
        week,
        name: b.name,
        color: b.color,
        days: [...b.days],
        start: b.start,
        end: b.end,
        note: b.note,
      });
    }
  });
  return fresh.length;
}

/** Đưa khối vào thùng rác (FR-WEEK-04). */
export async function deleteBlock(ctx: PlanCtx, id: string): Promise<void> {
  existing<Block>(ctx, 'blocks', id);
  await ctx.store.trash('blocks', id);
}
