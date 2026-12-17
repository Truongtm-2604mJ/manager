import { useRef, useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import type { Milestone } from '../../model/types';
import {
  addMilestone,
  deleteMilestone,
  renameMilestone,
  reorderMilestones,
  seedMilestones,
} from '../../service/life';
import { ConfirmButton, NoticeView, useRun } from '../common';
import { usePlan } from '../plan-context';
import { sortedMilestones } from './LongGoalScreen';

const yearsText = (m: Milestone): string =>
  m.years === null ? t('plan.life.lifetime') : t('plan.life.years', { n: m.years });

function Row({
  m,
  index,
  total,
  ids,
  moving,
  onMove,
}: {
  m: Milestone;
  index: number;
  total: number;
  ids: string[];
  /** Cờ bận dùng chung cho mọi hàng khi đang sắp xếp. */
  moving: boolean;
  onMove(ids: string[]): void;
}) {
  const { ctx } = usePlan();
  const { notice, run, busy } = useRun();
  const [name, setName] = useState(m.name);
  const move = (by: -1 | 1): void => {
    const next = [...ids];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    onMove(next);
  };
  return (
    <li>
      <div class="field-row">
        <label class="field">
          {t('plan.life.renameMilestone', { name: m.name })}
          <input value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
        </label>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              await renameMilestone(ctx, m.id, name);
              return t('plan.life.saved');
            })
          }
        >
          {t('plan.life.save')}
        </button>
      </div>
      <div class="field-row">
        <button
          type="button"
          disabled={busy || moving || index === 0}
          aria-label={t('plan.life.up', { name: m.name })}
          onClick={() => move(-1)}
        >
          ↑
        </button>
        <button
          type="button"
          disabled={busy || moving || index === total - 1}
          aria-label={t('plan.life.down', { name: m.name })}
          onClick={() => move(1)}
        >
          ↓
        </button>
        <ConfirmButton
          label={t('plan.life.deleteMilestone', { name: m.name })}
          confirmLabel={t('plan.life.confirmDelete')}
          disabled={busy}
          onConfirm={() => void run(() => deleteMilestone(ctx, m.id))}
        />
      </div>
      <NoticeView notice={notice} />
    </li>
  );
}

function AddMilestone() {
  const { ctx } = usePlan();
  const { notice, run, busy, setNotice } = useRun();
  const [name, setName] = useState('');
  const [years, setYears] = useState('');
  return (
    <div>
      <div class="field-row">
        <label class="field">
          {t('plan.life.milestoneName')}
          <input value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
        </label>
        <label class="field">
          {t('plan.life.milestoneYears')}
          <input
            type="text"
            inputMode="numeric"
            value={years}
            onInput={(e) => setYears((e.target as HTMLInputElement).value)}
          />
        </label>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            const v = years.trim();
            if (v !== '' && !/^[1-9]\d*$/.test(v)) {
              setNotice({ text: t('plan.life.badYears') });
              return;
            }
            void run(async () => {
              await addMilestone(ctx, { name, years: v === '' ? null : Number(v) });
              setName('');
              setYears('');
              return t('plan.life.added');
            });
          }}
        >
          {t('plan.life.addMilestone')}
        </button>
      </div>
      <NoticeView notice={notice} />
    </div>
  );
}

/** Mốc thời gian: xem, gợi ý khi chưa có; bật "Sửa" để đổi tên, sắp xếp, xóa, thêm (FR-LIFE-02). */
export function Milestones() {
  const { ctx } = usePlan();
  const { notice, run, busy } = useRun();
  const [editing, setEditing] = useState(false);
  const list = sortedMilestones(ctx.store.all<Milestone>('milestones'));
  const ids = list.map((m) => m.id);
  const moving = useRef(false);
  // Một lượt sắp xếp tại một thời điểm: chạm hàng khác khi còn đang lưu thì bỏ qua.
  const move = (next: string[]): void => {
    if (moving.current) return;
    moving.current = true;
    void run(() => reorderMilestones(ctx, next)).finally(() => {
      moving.current = false;
    });
  };
  return (
    <section aria-labelledby="life-milestones">
      <h2 id="life-milestones">{t('plan.life.milestones')}</h2>
      {list.length === 0 ? (
        <div>
          <p class="task-time">{t('plan.life.noMilestones')}</p>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await seedMilestones(ctx);
                return t('plan.life.seeded');
              })
            }
          >
            {t('plan.life.seed')}
          </button>
        </div>
      ) : editing ? (
        <ul class="plain">
          {list.map((m, i) => (
            <Row
              key={m.id}
              m={m}
              index={i}
              total={list.length}
              ids={ids}
              moving={busy}
              onMove={move}
            />
          ))}
        </ul>
      ) : (
        <ul class="plain">
          {list.map((m) => (
            <li key={m.id}>
              {m.name} <small class="task-time">· {yearsText(m)}</small>
            </li>
          ))}
        </ul>
      )}
      {editing ? <AddMilestone /> : null}
      <NoticeView notice={notice} />
      <button
        type="button"
        aria-pressed={editing}
        aria-label={`${editing ? t('plan.life.done') : t('plan.life.edit')} ${t('plan.life.milestones')}`}
        onClick={() => setEditing(!editing)}
      >
        {editing ? t('plan.life.done') : t('plan.life.edit')}
      </button>
    </section>
  );
}
