import { useState } from 'preact/hooks';
import { lang, t, tryT } from '../i18n/i18n';
import type { SyncRunner } from '../sync/runner';
import { versionLabel } from '../version';
import { ConfirmButton, NoticeView, useRun } from './run';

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

function StatusView({ runner, file }: { runner: SyncRunner; file: string }) {
  const status = runner.state.value.status;
  const rows = status?.lastReport?.rejectedRows ?? [];
  const missing = status?.lastReport?.missingSheets ?? [];
  return (
    <section class="settings-status" role="region" aria-label={t('sync.status.title')}>
      <h3>{t('sync.status.title')}</h3>
      {status?.lastOk ? (
        <p>{t('sync.status.lastOk', { at: fmt(status.lastOk) })}</p>
      ) : (
        <p>{t('sync.status.never')}</p>
      )}
      <p>{t('sync.status.appVersion', { v: versionLabel() })}</p>
      <p>
        {status?.lastReport?.scriptVersion
          ? t('sync.status.scriptVersion', { v: status.lastReport.scriptVersion })
          : t('sync.status.scriptUnknown')}
      </p>
      {status?.lastError ? (
        <p>
          {t('sync.status.lastError', {
            at: fmt(status.lastError.at),
            message: errorMessage(status.lastError),
          })}
          {errorSmall(status.lastError) ? <small> ({errorSmall(status.lastError)})</small> : null}
        </p>
      ) : null}
      {missing.length > 0 ? (
        <p>{t('sync.status.oldScript', { sheets: missing.join(', '), file })}</p>
      ) : null}
      {rows.length > 0 ? (
        <>
          <p>{t('sync.status.rejected', { count: rows.length })}</p>
          <ul>
            {rows.map((r, i) => (
              <li key={i}>
                {t('sync.status.rejectedRow', {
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

/**
 * Kết nối Bảng tính, đồng bộ, hoàn tác và khôi phục (FR-SET-06, FR-DATA-04/05/06/08). Dùng chung cho mỗi
 * module có Sheet riêng: `title` là tiêu đề thẻ, `file` là tên script cần dán (ví dụ `dist-gas/Plan.gs`).
 */
export function SheetSection({
  runner,
  title,
  file,
  id = 'set-sheet',
}: {
  runner: SyncRunner;
  title: string;
  file: string;
  id?: string;
}) {
  const st = runner.state.value;
  const [code, setCode] = useState('');
  const { notice, busy, run } = useRun();

  return (
    <section class="card" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {st.connected ? (
        <>
          <p>{t('sync.sheet.connected')}</p>
          <div class="field-row">
            <button
              type="button"
              class="primary"
              disabled={busy || st.running}
              onClick={() => run(async () => void (await runner.syncNow()))}
            >
              {t('sync.sheet.syncNow')}
            </button>
          </div>
          <label class="check-row">
            <input
              type="checkbox"
              checked={st.auto}
              onChange={(e) => run(() => runner.setAuto((e.target as HTMLInputElement).checked))}
            />
            {t('sync.sheet.auto')}
          </label>
          <ConfirmButton
            label={t('sync.sheet.undo')}
            confirmLabel={t('sync.sheet.undoConfirm')}
            onConfirm={() => run(async () => void (await runner.undoLastSync()))}
          />
          <ConfirmButton
            label={t('sync.sheet.restore')}
            confirmLabel={t('sync.sheet.restoreConfirm')}
            onConfirm={() => run(() => runner.restoreFromSheet())}
          />
          <ConfirmButton
            label={t('sync.sheet.disconnect')}
            confirmLabel={t('sync.sheet.disconnectConfirm')}
            onConfirm={() => run(() => runner.disconnect())}
          />
        </>
      ) : (
        <>
          <p>{t('sync.sheet.notConnected')}</p>
          <label class="field">
            {t('sync.sheet.code')}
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
                return t('sync.sheet.connectedOk', { version });
              })
            }
          >
            {t('sync.sheet.connect')}
          </button>
        </>
      )}
      <NoticeView notice={notice} />
      <StatusView runner={runner} file={file} />
    </section>
  );
}

/** Chỉ báo đồng bộ: chữ, không chỉ màu. */
export function SyncIndicator({ runner }: { runner: SyncRunner }) {
  const st = runner.state.value;
  const kind = !st.connected
    ? 'local'
    : st.running
      ? 'running'
      : st.status?.lastError
        ? 'error'
        : 'idle';
  const tone = kind === 'error' ? 'off' : kind === 'local' ? '' : 'on';
  return (
    <span
      class={`pill sync-indicator sync-${kind} ${tone}`}
      data-testid="sync-indicator"
      aria-live="polite"
    >
      {t(`sync.status.indicator.${kind}`)}
    </span>
  );
}
