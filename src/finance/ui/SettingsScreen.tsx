import { t } from '../../core/i18n/i18n';
import { SheetSection } from '../../core/ui/SheetSection';
import type { SyncRunner } from '../../core/sync/runner';
import { ConfirmButton, NoticeView, useRun } from '../../core/ui/run';
import { clearFinanceSample, hasFinanceSample, loadFinanceSample } from '../service/sample';
import { useFin } from './finance-context';

/** Dữ liệu mẫu: nút nạp ẩn khi đã kết nối Sheet; nút xóa hiện khi còn mẫu. */
function SampleSection({ runner }: { runner?: SyncRunner }) {
  const ctx = useFin();
  const { notice, busy, run } = useRun();
  const has = hasFinanceSample(ctx);
  if (runner?.state.value.connected && !has) return null;
  return (
    <section class="card" aria-labelledby="fin-sample">
      <h2 id="fin-sample">{t('finance.settings.sample.title')}</h2>
      <p class="muted small">{t('finance.settings.sample.hint')}</p>
      {has ? (
        <ConfirmButton
          label={t('finance.settings.sample.clear')}
          confirmLabel={t('finance.settings.sample.clearConfirm')}
          disabled={busy}
          onConfirm={() =>
            run(async () => {
              await clearFinanceSample(ctx);
              return t('finance.settings.sample.cleared');
            })
          }
        />
      ) : (
        <button
          type="button"
          class="primary"
          disabled={busy}
          onClick={() =>
            run(async () =>
              t('finance.settings.sample.loaded', { n: await loadFinanceSample(ctx) }),
            )
          }
        >
          {t('finance.settings.sample.load')}
        </button>
      )}
      <NoticeView notice={notice} />
    </section>
  );
}

/** Cài đặt Chi tiêu: kết nối Sheet Chi tiêu riêng và trạng thái đồng bộ. */
export function SettingsScreen({ runner }: { runner?: SyncRunner }) {
  return (
    <>
      <h1>{t('finance.settings.title')}</h1>
      <section class="card">
        <p class="muted small">{t('finance.settings.help')}</p>
        <p class="muted small">{t('finance.settings.oldSheet')}</p>
      </section>
      {runner ? (
        <SheetSection
          runner={runner}
          title={t('finance.settings.sheet')}
          file="dist-gas/Finance.gs"
          id="fin-sheet"
        />
      ) : null}
      <SampleSection runner={runner} />
    </>
  );
}
