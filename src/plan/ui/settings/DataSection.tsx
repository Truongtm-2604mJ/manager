import { useEffect, useState } from 'preact/hooks';
import { exportBackup, backupFileName } from '../../../core/backup/backup';
import { t } from '../../../core/i18n/i18n';
import { PLAN_BACKUP, UPGRADE_COPY_KEY } from '../../store';
import { usePlan } from '../plan-context';
import { NoticeView, useRun } from '../common';

/** Tải một tệp JSON về máy (cũng chạy trong ứng dụng Android, như nút Xuất JSON). */
function saveJson(text: string, fileName: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

/** Xuất và nhập tệp JSON (FR-DATA-07); có bản sao trước nâng cấp thì thêm nút tải nó. */
export function DataSection() {
  const { ctx, runner, kv } = usePlan();
  const [upgradeCopy, setUpgradeCopy] = useState<{ at: string; text: string } | null>(null);
  useEffect(() => {
    let live = true;
    void kv
      .get<{ at: string; text: string }>(UPGRADE_COPY_KEY)
      .then((v) => {
        if (live && v?.text) setUpgradeCopy(v);
      })
      .catch(() => undefined); // Không đọc được thì chỉ ẩn nút.
    return () => {
      live = false;
    };
  }, [kv]);
  const [pending, setPending] = useState<{ name: string; text: string } | null>(null);
  const { notice, busy, run, setNotice } = useRun();

  const download = (): void =>
    void run(async () => {
      const text = exportBackup(ctx.store, {
        format: PLAN_BACKUP.format,
        app: PLAN_BACKUP.app,
        now: ctx.now,
      });
      saveJson(text, backupFileName('manager-plan', ctx.now()));
    });

  const downloadUpgradeCopy = (): void => {
    if (upgradeCopy) {
      saveJson(
        upgradeCopy.text,
        backupFileName('manager-plan-truoc-nang-cap', new Date(upgradeCopy.at)),
      );
    }
  };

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
      {upgradeCopy ? (
        <button type="button" onClick={downloadUpgradeCopy}>
          {t('plan.settings.data.beforeUpgrade')}
        </button>
      ) : null}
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
