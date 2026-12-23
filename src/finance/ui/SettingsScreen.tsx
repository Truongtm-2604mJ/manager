import { t } from '../../core/i18n/i18n';
import { SheetSection } from '../../core/ui/SheetSection';
import type { SyncRunner } from '../../core/sync/runner';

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
    </>
  );
}
