import { t } from '../../../core/i18n/i18n';
import { clearSampleData, hasSampleData, loadSampleData } from '../../service/sample';
import { usePlan } from '../plan-context';
import { ConfirmButton, NoticeView, useRun } from '../common';

/** Dữ liệu mẫu: nút nạp chỉ hiện khi chưa kết nối Bảng tính (thiết kế 5.6); nút xóa hiện khi còn mẫu, kể cả đã kết nối (mẫu có thể đến qua nhập). */
export function SampleSection() {
  const { ctx, runner } = usePlan();
  const { notice, busy, run } = useRun();
  const has = hasSampleData(ctx);
  if (runner.state.value.connected && !has) return null;
  return (
    <section class="card" aria-labelledby="set-sample">
      <h2 id="set-sample">{t('plan.settings.sample.title')}</h2>
      <p>{t('plan.settings.sample.hint')}</p>
      {has ? (
        <ConfirmButton
          label={t('plan.settings.sample.clear')}
          confirmLabel={t('plan.settings.sample.clearConfirm')}
          disabled={busy}
          onConfirm={() => run(async () => void (await clearSampleData(ctx)))}
        />
      ) : (
        <button
          type="button"
          class="primary"
          disabled={busy}
          onClick={() => run(() => loadSampleData(ctx))}
        >
          {t('plan.settings.sample.load')}
        </button>
      )}
      <NoticeView notice={notice} />
    </section>
  );
}
