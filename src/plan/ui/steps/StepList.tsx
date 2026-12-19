import { useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import type { Step } from '../../model/types';
import {
  deleteStep,
  moveStep,
  saveStep,
  setStepDone,
  stepWeeks,
  stepsOf,
} from '../../service/step';
import { ConfirmButton, IconButton, NoticeView, enterSubmits, useRun } from '../common';
import { usePlan } from '../plan-context';

/** Thẻ "Các bước" của nhiệm vụ 12 tuần: thêm, đổi tên, xếp thứ tự, xóa, tích xong (FR-STEP-22..25). */
export function StepList({ tacticId, readOnly }: { tacticId: string; readOnly?: boolean }) {
  const { ctx } = usePlan();
  const { notice, busy, run } = useRun();
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [onlyOpen, setOnlyOpen] = useState(false);

  const all = stepsOf(ctx, tacticId);
  const shown = onlyOpen ? all.filter((s) => !s.done) : all;

  const add = () =>
    run(async () => {
      await saveStep(ctx, { tacticId, name: draft });
      setDraft('');
    });
  const rename = (step: Step) =>
    run(async () => {
      await saveStep(ctx, { id: step.id, tacticId, name: editName });
      setEditId(null);
    });

  return (
    <section class="card step-card">
      <div class="heading-row">
        <h2>{t('plan.step.title')}</h2>
        {readOnly || adding ? null : (
          <IconButton
            icon="＋"
            tone="add"
            label={t('plan.step.add')}
            onClick={() => setAdding(true)}
          />
        )}
      </div>
      {adding && !readOnly ? (
        <div
          class="field-row step-add"
          onKeyDown={enterSubmits(() => void add())}
          onKeyUp={(e) => {
            if (e.key === 'Escape') setAdding(false);
          }}
        >
          <input
            type="text"
            aria-label={t('plan.step.name')}
            value={draft}
            autoFocus
            onInput={(e) => setDraft((e.target as HTMLInputElement).value)}
          />
          <button type="button" disabled={busy} onClick={() => void add()}>
            {t('plan.step.save')}
          </button>
          <button type="button" onClick={() => setAdding(false)}>
            {t('plan.settings.cancel')}
          </button>
        </div>
      ) : null}
      <NoticeView notice={notice} />
      {all.length > 0 ? (
        <button
          type="button"
          class={onlyOpen ? 'step-filter on' : 'step-filter'}
          aria-pressed={onlyOpen}
          title={t('plan.step.filterOpen')}
          onClick={() => setOnlyOpen(!onlyOpen)}
        >
          {t('plan.step.filterOpen')}
        </button>
      ) : null}
      {all.length === 0 ? (
        <p>{t('plan.step.empty')}</p>
      ) : (
        <ul class="plain step-list">
          {shown.map((s) => {
            const i = all.indexOf(s);
            const weeks = stepWeeks(ctx, s);
            return (
              <li key={s.id} class="step-row">
                <label class="step-check">
                  <input
                    type="checkbox"
                    checked={!!s.done}
                    disabled={busy || readOnly}
                    aria-label={t('plan.step.toggle', { name: s.name })}
                    onChange={() =>
                      void run(async () => void (await setStepDone(ctx, s.id, !s.done)))
                    }
                  />
                </label>
                {editId === s.id ? (
                  <div
                    class="field-row step-edit"
                    onKeyDown={enterSubmits(() => void rename(s))}
                    onKeyUp={(e) => {
                      if (e.key === 'Escape') setEditId(null);
                    }}
                  >
                    <input
                      type="text"
                      aria-label={t('plan.step.name')}
                      value={editName}
                      autoFocus
                      onInput={(e) => setEditName((e.target as HTMLInputElement).value)}
                    />
                    <button type="button" disabled={busy} onClick={() => void rename(s)}>
                      {t('plan.step.save')}
                    </button>
                    <button type="button" onClick={() => setEditId(null)}>
                      {t('plan.settings.cancel')}
                    </button>
                  </div>
                ) : (
                  <>
                    <span class="step-main">
                      {s.done ? (
                        <>
                          <s>{s.name}</s> ✓
                        </>
                      ) : (
                        s.name
                      )}
                      <small class="step-weeks">
                        {weeks.length > 0
                          ? t('plan.step.weeks', { weeks: weeks.join(', ') })
                          : t('plan.step.unscheduled')}
                      </small>
                    </span>
                    {readOnly ? null : (
                      <span class="step-actions">
                        <IconButton
                          icon="↑"
                          label={t('plan.step.up', { name: s.name })}
                          disabled={busy || i === 0}
                          onClick={() => void run(() => moveStep(ctx, s.id, -1))}
                        />
                        <IconButton
                          icon="↓"
                          label={t('plan.step.down', { name: s.name })}
                          disabled={busy || i === all.length - 1}
                          onClick={() => void run(() => moveStep(ctx, s.id, 1))}
                        />
                        <IconButton
                          icon="✏️"
                          label={t('plan.step.rename', { name: s.name })}
                          onClick={() => {
                            setEditId(s.id);
                            setEditName(s.name);
                          }}
                        />
                        <ConfirmButton
                          icon="🗑"
                          label={t('plan.step.delete', { name: s.name })}
                          confirmLabel={t('plan.step.confirmDelete', { name: s.name })}
                          disabled={busy}
                          onConfirm={() => void run(() => deleteStep(ctx, s.id))}
                        />
                      </span>
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
