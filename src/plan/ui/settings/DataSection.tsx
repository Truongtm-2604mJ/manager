import { useState } from 'preact/hooks';
import { exportBackup, backupFileName } from '../../../core/backup/backup';
import { t } from '../../../core/i18n/i18n';
import { PLAN_BACKUP } from '../../store';
import { usePlan } from '../plan-context';
import { NoticeView, useRun } from '../common';

/** Xuất và nhập tệp JSON (FR-DATA-07). */
export function DataSection() {
  const { ctx, runner } = usePlan();
  const [pending, setPending] = useState<{ name: string; text: string } | null>(null);
  const { notice, busy, run, setNotice } = useRun();

  const download = (): void =>
    void run(async () => {
      const text = exportBackup(ctx.store, {
        format: PLAN_BACKUP.format,
        app: PLAN_BACKUP.app,
        now: ctx.now,
      });
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = backupFileName('manager-plan', ctx.now());
      a.click();
      URL.revokeObjectURL(url);
    });

  const pick = (e: Event): void => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    void run(async () => {
      setPending({ name: file.name, text: await file.text() });
    });
  };

  return (
    <section class="card" aria-labelledby="set-data">
      <h2 id="set-data">{t('plan.settings.data.title')}</h2>
      <button type="button" disabled={busy} onClick={download}>
        {t('plan.settings.data.export')}
      </button>
      <label class="file-pick">
        {t('plan.settings.data.file')}
        <input type="file" accept="application/json,.json" onChange={pick} />
      </label>
      {pending ? (
        <div>
          <p>{t('plan.settings.data.importAsk', { name: pending.name })}</p>
          <button
            type="button"
            class="danger"
            onClick={() => {
              const text = pending.text;
              setPending(null);
              void run(async () => {
                await runner.importText(text);
                return t('plan.settings.data.imported');
              });
            }}
          >
            {t('plan.settings.data.import')}
          </button>
          <button
            type="button"
            onClick={() => {
              setPending(null);
              setNotice(null);
            }}
          >
            {t('plan.settings.cancel')}
          </button>
        </div>
      ) : null}
      <NoticeView notice={notice} />
    </section>
  );
}
