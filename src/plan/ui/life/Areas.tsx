import { useRef, useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import type { Area } from '../../model/types';
import { deleteArea, reorderAreas, saveArea, sortedAreas } from '../../service/life';
import { AddText, ConfirmButton, IconButton, NoticeView, useRun } from '../common';
import { InfoTip } from '../InfoTip';
import { usePlan } from '../plan-context';

function Row({
  area,
  index,
  total,
  ids,
  moving,
  onMove,
}: {
  area: Area;
  index: number;
  total: number;
  ids: string[];
  /** Đang lưu thứ tự: mọi hàng tạm khóa nút ↑ ↓. */
  moving: boolean;
  onMove(ids: string[]): void;
}) {
  const { ctx } = usePlan();
  const { notice, run, busy } = useRun();
  // Chưa gõ thì ô theo kho; chỉ gửi tên khi đã đổi (mong muốn sửa ở thẻ mặt, không đụng tới ở đây).
  const [draft, setDraft] = useState<string | null>(null);
  const move = (by: -1 | 1): void => {
    const next = [...ids];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    onMove(next);
  };
  return (
    <li>
      <div class="field-row">
        <label class="field">
          {t('plan.life.renameArea', { name: area.name })}
          <input
            value={draft ?? area.name}
            onInput={(e) => setDraft((e.target as HTMLInputElement).value)}
          />
        </label>
        <button
          type="button"
          disabled={busy || draft === null || draft === area.name}
          onClick={() =>
            void run(async () => {
              await saveArea(ctx, { id: area.id, name: draft ?? area.name });
              setDraft(null);
              return t('plan.life.saved');
            })
          }
        >
          {t('plan.life.save')}
        </button>
      </div>
      <div class="field-row">
        <IconButton
          icon="↑"
          label={t('plan.life.areaUp', { name: area.name })}
          disabled={busy || moving || index === 0}
          onClick={() => move(-1)}
        />
        <IconButton
          icon="↓"
          label={t('plan.life.areaDown', { name: area.name })}
          disabled={busy || moving || index === total - 1}
          onClick={() => move(1)}
        />
        <ConfirmButton
          icon="🗑"
          label={t('plan.life.deleteArea', { name: area.name })}
          confirmLabel={t('plan.life.confirmDelete')}
          disabled={busy}
          onConfirm={() => void run(() => deleteArea(ctx, area.id))}
        />
      </div>
      <NoticeView notice={notice} />
    </li>
  );
}

function AddArea() {
  const { ctx } = usePlan();
  const { notice, run, busy } = useRun();
  const [name, setName] = useState('');
  return (
    <div>
      <div class="field-row">
        <label class="field">
          {t('plan.life.areaName')}
          <input value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
        </label>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              await saveArea(ctx, { name });
              setName('');
              return t('plan.life.added');
            })
          }
        >
          <AddText>{t('plan.life.addArea')}</AddText>
        </button>
      </div>
      <NoticeView notice={notice} />
    </div>
  );
}

/** Mặt cuộc sống; bật "Sửa" để đổi tên, sắp xếp, xóa, thêm (FR-LIFE-03). Mong muốn viết ngay trên thẻ mặt. */
export function Areas() {
  const { ctx } = usePlan();
  const { notice, run, busy } = useRun();
  const [editing, setEditing] = useState(false);
  const areas = sortedAreas(ctx);
  const ids = areas.map((a) => a.id);
  const moving = useRef(false);
  // Một lượt sắp xếp tại một thời điểm: chạm hàng khác khi còn đang lưu thì bỏ qua.
  const move = (next: string[]): void => {
    if (moving.current) return;
    moving.current = true;
    void run(() => reorderAreas(ctx, next)).finally(() => {
      moving.current = false;
    });
  };
  return (
    <section class="card" aria-labelledby="life-areas">
      <div class="heading-row">
        <h2 id="life-areas">{t('plan.life.areas')}</h2>
        <InfoTip title={t('plan.info.areas.title')} text={t('plan.info.areas.text')} />
      </div>
      {editing ? <p role="note">{t('plan.life.areaNote')}</p> : null}
      {areas.length === 0 ? <p class="task-time">{t('plan.life.noAreas')}</p> : null}
      <ul class="plain">
        {areas.map((a, i) =>
          editing ? (
            <Row
              key={a.id}
              area={a}
              index={i}
              total={areas.length}
              ids={ids}
              moving={busy}
              onMove={move}
            />
          ) : (
            <li key={a.id}>{a.name}</li>
          ),
        )}
      </ul>
      {editing ? <AddArea /> : null}
      <NoticeView notice={notice} />
      <IconButton
        icon={editing ? '✓' : '✏️'}
        label={`${editing ? t('plan.life.done') : t('plan.life.edit')} ${t('plan.life.areas')}`}
        pressed={editing}
        onClick={() => setEditing(!editing)}
      />
    </section>
  );
}
