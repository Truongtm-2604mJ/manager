import { useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import type { Area, Group } from '../../model/types';
import { settings } from '../../service/context';
import { addArea, deleteArea, renameArea } from '../../service/life';
import { GROUPS } from '../../service/score';
import { AddText, ConfirmButton, IconButton, NoticeView, useRun } from '../common';
import { InfoTip } from '../InfoTip';
import { usePlan } from '../plan-context';

function Row({ area }: { area: Area }) {
  const { ctx } = usePlan();
  const { notice, run, busy } = useRun();
  const [name, setName] = useState(area.name);
  return (
    <li>
      <div class="field-row">
        <label class="field">
          {t('plan.life.renameArea', { name: area.name })}
          <input value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
        </label>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              await renameArea(ctx, area.id, name);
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

function AddArea({ group }: { group: Group }) {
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
              await addArea(ctx, { group, name });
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

/** Lĩnh vực theo nhóm; bật "Sửa" để đổi tên, xóa, thêm (FR-LIFE-03). */
export function Areas() {
  const { ctx } = usePlan();
  const [editing, setEditing] = useState(false);
  const names = settings(ctx).groupNames;
  const areas = ctx.store.all<Area>('areas');
  return (
    <section class="card" aria-labelledby="life-areas">
      <div class="heading-row">
        <h2 id="life-areas">{t('plan.life.areas')}</h2>
        <InfoTip title={t('plan.info.areas.title')} text={t('plan.info.areas.text')} />
      </div>
      {editing ? <p role="note">{t('plan.life.areaNote')}</p> : null}
      {GROUPS.map((g) => {
        const list = areas.filter((a) => a.group === g);
        return (
          <section key={g} aria-label={`${t('plan.life.areas')}: ${names[g]}`}>
            <h3>{names[g]}</h3>
            {list.length === 0 ? <p class="task-time">{t('plan.life.noAreas')}</p> : null}
            <ul class="plain">
              {list.map((a) =>
                editing ? <Row key={a.id} area={a} /> : <li key={a.id}>{a.name}</li>,
              )}
            </ul>
            {editing ? <AddArea group={g} /> : null}
          </section>
        );
      })}
      <IconButton
        icon={editing ? '✓' : '✏️'}
        label={`${editing ? t('plan.life.done') : t('plan.life.edit')} ${t('plan.life.areas')}`}
        pressed={editing}
        onClick={() => setEditing(!editing)}
      />
    </section>
  );
}
