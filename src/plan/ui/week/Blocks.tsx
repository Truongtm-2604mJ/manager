import { useRef, useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import type { Block, BlockColor, Weekday } from '../../model/types';
import {
  BLOCK_PRESETS,
  copyBlocksFromPreviousWeek,
  deleteBlock,
  saveBlock,
} from '../../service/block';
import { AddText, ConfirmButton, IconButton, NoticeView, useRun } from '../common';
import { usePlan } from '../plan-context';
import { DAY_KEYS, WEEKDAYS } from './WeekTaskItem';

export const BLOCK_COLORS: BlockColor[] = [
  'green',
  'blue',
  'orange',
  'purple',
  'pink',
  'teal',
  'gray',
  'red',
];

/** Khối của (chu kỳ, tuần), theo giờ bắt đầu. */
export function blocksOf(all: Block[], cycleId: string, week: number): Block[] {
  return all
    .filter((b) => b.cycleId === cycleId && b.week === week)
    .sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name));
}

const dayNames = (days: Weekday[]): string =>
  [...days]
    .sort()
    .map((d) => t(`plan.settings.days.${DAY_KEYS[d - 1]}`))
    .join(', ');

function BlockForm({
  cycleId,
  week,
  block,
  onDone,
}: {
  cycleId: string;
  week: number;
  block?: Block;
  onDone(): void;
}) {
  const { ctx } = usePlan();
  const { notice, busy, run } = useRun();
  const [name, setName] = useState(block?.name ?? '');
  const [color, setColor] = useState<BlockColor>(block?.color ?? 'blue');
  const [days, setDays] = useState<Weekday[]>(block?.days ?? [1, 2, 3, 4, 5]);
  const [start, setStart] = useState(block?.start ?? '09:00');
  const [end, setEnd] = useState(block?.end ?? '10:00');
  const [note, setNote] = useState(block?.note ?? '');
  const guard = useRef(false);
  const submit = (e: Event): void => {
    e.preventDefault();
    if (guard.current) return;
    guard.current = true;
    void run(async () => {
      await saveBlock(ctx, { id: block?.id, cycleId, week, name, color, days, start, end, note });
      onDone();
    }).finally(() => {
      guard.current = false;
    });
  };
  return (
    <form class="block-form" onSubmit={submit}>
      <div class="field-row">
        {BLOCK_PRESETS.map((p) => (
          <button
            key={p.name}
            type="button"
            onClick={() => {
              setName(p.name);
              setColor(p.color);
            }}
          >
            {p.name}
          </button>
        ))}
      </div>
      <label class="field">
        {t('plan.block.name')}
        <input value={name} onInput={(e) => setName(e.currentTarget.value)} />
      </label>
      <label class="field">
        {t('plan.block.color')}
        <select value={color} onChange={(e) => setColor(e.currentTarget.value as BlockColor)}>
          {BLOCK_COLORS.map((c) => (
            <option key={c} value={c}>
              {t(`plan.block.colors.${c}`)}
            </option>
          ))}
        </select>
      </label>
      <fieldset>
        <legend>{t('plan.week.days')}</legend>
        {WEEKDAYS.map((d) => (
          <label key={d} class="check-row">
            <input
              type="checkbox"
              checked={days.includes(d)}
              onChange={(e) =>
                setDays(e.currentTarget.checked ? [...days, d].sort() : days.filter((x) => x !== d))
              }
            />
            {t(`plan.settings.days.${DAY_KEYS[d - 1]}`)}
          </label>
        ))}
      </fieldset>
      <div class="field-row">
        <label class="field">
          {t('plan.week.start')}
          <input type="time" value={start} onInput={(e) => setStart(e.currentTarget.value)} />
        </label>
        <label class="field">
          {t('plan.week.end')}
          <input type="time" value={end} onInput={(e) => setEnd(e.currentTarget.value)} />
        </label>
      </div>
      <label class="field">
        {t('plan.block.note')}
        <input value={note} onInput={(e) => setNote(e.currentTarget.value)} />
      </label>
      <NoticeView notice={notice} />
      <div class="field-row">
        <button type="submit" class="big" disabled={busy}>
          {t('plan.week.save')}
        </button>
        <button type="button" onClick={onDone}>
          {t('plan.settings.cancel')}
        </button>
      </div>
    </form>
  );
}

/** Khối giờ của tuần đang chọn: danh sách, thêm / sửa / xóa, chép từ tuần trước (FR-WEEK-04). */
export function BlocksSection({ cycleId, week }: { cycleId: string; week: number }) {
  const { ctx } = usePlan();
  const { notice, busy, run } = useRun();
  const [form, setForm] = useState<'new' | string | null>(null);
  const guard = useRef(false);
  const blocks = blocksOf(ctx.store.all<Block>('blocks'), cycleId, week);
  const act = (action: () => Promise<string | void>): void => {
    if (guard.current) return;
    guard.current = true;
    void run(action).finally(() => {
      guard.current = false;
    });
  };
  return (
    <section class="card blocks" aria-labelledby="blocks-title">
      <h2 id="blocks-title">{t('plan.block.title')}</h2>
      {blocks.length === 0 ? <p>{t('plan.block.none')}</p> : null}
      <ul class="plain">
        {blocks.map((b) => (
          <li key={b.id} class="block-item" data-testid={`block-${b.id}`}>
            {form === b.id ? (
              <BlockForm cycleId={cycleId} week={week} block={b} onDone={() => setForm(null)} />
            ) : (
              <>
                <span class={`block-swatch block-${b.color}`} aria-hidden="true" />
                <span class="block-text">
                  <strong>{b.name}</strong> ·{' '}
                  <span class="time-range">
                    {b.start}–{b.end}
                  </span>
                  <br />
                  <span class="task-time">
                    {dayNames(b.days)}
                    {b.note ? ` · ${b.note}` : ''}
                  </span>
                </span>
                <IconButton icon="✏️" label={t('plan.week.edit')} onClick={() => setForm(b.id)} />
                <ConfirmButton
                  icon="🗑"
                  label={t('plan.week.delete')}
                  confirmLabel={t('plan.block.deleteConfirm', { name: b.name })}
                  disabled={busy}
                  onConfirm={() => act(async () => deleteBlock(ctx, b.id))}
                />
              </>
            )}
          </li>
        ))}
      </ul>
      <NoticeView notice={notice} />
      {form === 'new' ? (
        <BlockForm cycleId={cycleId} week={week} onDone={() => setForm(null)} />
      ) : (
        <div class="field-row">
          <button type="button" onClick={() => setForm('new')}>
            <AddText>{t('plan.block.add')}</AddText>
          </button>
          <button
            type="button"
            disabled={busy || week < 2}
            onClick={() =>
              act(async () => {
                const n = await copyBlocksFromPreviousWeek(ctx, cycleId, week);
                return t('plan.block.copied', { count: n });
              })
            }
          >
            {t('plan.block.copy')}
          </button>
        </div>
      )}
    </section>
  );
}
