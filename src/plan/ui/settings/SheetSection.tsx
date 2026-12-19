import { useState } from 'preact/hooks';
import { lang, t, tryT } from '../../../core/i18n/i18n';
import { versionLabel } from '../../../core/version';
import { usePlan } from '../plan-context';
import { ConfirmButton, NoticeView, useRun } from '../common';

const fmt = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(lang.value);
};

/** Câu dễ hiểu cho lỗi đã lưu: mã quen thì câu trong `errors.*`, không thì câu chung. */
const errorMessage = (e: { code?: string }): string =>
  (e.code ? tryT(`errors.${e.code}`) : undefined) ?? t('common.error.unknown');
/** Chữ nhỏ kèm theo khi không có câu riêng: lỗi thô hoặc mã. */
const errorSmall = (e: { message: string; code?: string }): string | undefined =>
  e.code && tryT(`errors.${e.code}`) ? undefined : e.code || e.message;

function StatusView() {
  const { runner } = usePlan();
  const status = runner.state.value.status;
  const rows = status?.lastReport?.rejectedRows ?? [];
  const missing = status?.lastReport?.missingSheets ?? [];
  return (
    <section class="settings-status" role="region" aria-label={t('plan.settings.status.title')}>
      <h3>{t('plan.settings.status.title')}</h3>
      {status?.lastOk ? (
        <p>{t('plan.settings.status.lastOk', { at: fmt(status.lastOk) })}</p>
      ) : (
        <p>{t('plan.settings.status.never')}</p>
      )}
      <p>{t('plan.settings.status.appVersion', { v: versionLabel() })}</p>
      <p>
        {status?.lastReport?.scriptVersion
          ? t('plan.settings.status.scriptVersion', { v: status.lastReport.scriptVersion })
          : t('plan.settings.status.scriptUnknown')}
      </p>
      {status?.lastError ? (
        <p>
          {t('plan.settings.status.lastError', {
            at: fmt(status.lastError.at),
            message: errorMessage(status.lastError),
          })}
          {errorSmall(status.lastError) ? <small> ({errorSmall(status.lastError)})</small> : null}
        </p>
      ) : null}
      {missing.length > 0 ? (
        <p>{t('plan.settings.status.oldScript', { sheets: missing.join(', ') })}</p>
      ) : null}
      {rows.length > 0 ? (
        <>
          <p>{t('plan.settings.status.rejected', { count: rows.length })}</p>
          <ul>
            {rows.map((r, i) => (
              <li key={i}>
                {t('plan.settings.status.rejectedRow', {
                  sheet: r.sheet,
                  line: r.line,
                  error: r.error,
                })}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}

/** Kết nối Bảng tính, đồng bộ, hoàn tác và khôi phục (FR-SET-06, FR-DATA-04/05/06/08). */
export function SheetSection() {
  const { runner } = usePlan();
  const st = runner.state.value;
  const [code, setCode] = useState('');
  const { notice, busy, run } = useRun();

  return (
    <section class="card" aria-labelledby="set-sheet">
      <h2 id="set-sheet">{t('plan.settings.sheet.title')}</h2>
      {st.connected ? (
        <>
          <p>{t('plan.settings.sheet.connected')}</p>
          <div class="field-row">
            <button
              type="button"
              class="primary"
              disabled={busy || st.running}
              onClick={() => run(async () => void (await runner.syncNow()))}
            >
              {t('plan.settings.sheet.syncNow')}
            </button>
          </div>
          <label class="check-row">
            <input
              type="checkbox"
              checked={st.auto}
              onChange={(e) => run(() => runner.setAuto((e.target as HTMLInputElement).checked))}
            />
            {t('plan.settings.sheet.auto')}
          </label>
          <ConfirmButton
            label={t('plan.settings.sheet.undo')}
            confirmLabel={t('plan.settings.sheet.undoConfirm')}
            onConfirm={() => run(async () => void (await runner.undoLastSync()))}
          />
          <ConfirmButton
            label={t('plan.settings.sheet.restore')}
            confirmLabel={t('plan.settings.sheet.restoreConfirm')}
            onConfirm={() => run(() => runner.restoreFromSheet())}
          />
          <ConfirmButton
            label={t('plan.settings.sheet.disconnect')}
            confirmLabel={t('plan.settings.sheet.disconnectConfirm')}
            onConfirm={() => run(() => runner.disconnect())}
          />
        </>
      ) : (
        <>
          <p>{t('plan.settings.sheet.notConnected')}</p>
          <label class="field">
            {t('plan.settings.sheet.code')}
            <input
              type="text"
              autocomplete="off"
              autocapitalize="off"
              spellcheck={false}
              value={code}
              onInput={(e) => setCode((e.target as HTMLInputElement).value)}
            />
          </label>
          <button
            type="button"
            class="primary"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const { version } = await runner.connect(code);
                setCode('');
                return t('plan.settings.sheet.connectedOk', { version });
              })
            }
          >
            {t('plan.settings.sheet.connect')}
          </button>
        </>
      )}
      <NoticeView notice={notice} />
      <StatusView />
    </section>
  );
}
