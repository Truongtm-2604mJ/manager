import { useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import type { Area } from '../../model/types';
import { deleteArea, saveArea, sortedAreas } from '../../service/life';
import { AddText, ConfirmButton, IconButton, NoticeView, useRun } from '../common';
import { InfoTip } from '../InfoTip';
import { usePlan } from '../plan-context';

function Row({ area }: { area: Area }) {
  const { ctx } = usePlan();
  const { notice, run, busy } = useRun();
  const [name, setName] = useState(area.name);
  const [vision, setVision] = useState(area.vision);
  return (
    <li>
      <div class="field-row">
        <label class="field">
          {t('plan.life.renameArea', { name: area.name })}
          <input value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
        </label>
        <label class="field">
          {t('plan.life.visionOf', { name: area.name })}
          <textarea
            value={vision}
            onInput={(e) => setVision((e.target as HTMLTextAreaElement).value)}
          />
        </label>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              await saveArea(ctx, { id: area.id, name, vision });
              return t('plan.life.saved');
            })
          }
        >
          {t('plan.life.save')}
        </button>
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

/** Mặt cuộc sống; bật "Sửa" để đổi tên, viết mong muốn, xóa, thêm (FR-LIFE-03). */
export function Areas() {
  const { ctx } = usePlan();
  const [editing, setEditing] = useState(false);
  const areas = sortedAreas(ctx);
  return (
    <section class="card" aria-labelledby="life-areas">
      <div class="heading-row">
        <h2 id="life-areas">{t('plan.life.areas')}</h2>
        <InfoTip title={t('plan.info.areas.title')} text={t('plan.info.areas.text')} />
      </div>
      {editing ? <p role="note">{t('plan.life.areaNote')}</p> : null}
      {areas.length === 0 ? <p class="task-time">{t('plan.life.noAreas')}</p> : null}
      <ul class="plain">
        {areas.map((a) =>
          editing ? (
            <Row key={a.id} area={a} />
          ) : (
            <li key={a.id}>
              {a.name}
              {a.vision ? <small class="task-time"> · {a.vision}</small> : null}
            </li>
          ),
        )}
      </ul>
      {editing ? <AddArea /> : null}
      <IconButton
        icon={editing ? '✓' : '✏️'}
        label={`${editing ? t('plan.life.done') : t('plan.life.edit')} ${t('plan.life.areas')}`}
        pressed={editing}
        onClick={() => setEditing(!editing)}
      />
    </section>
  );
}
