import { t } from '../../core/i18n/i18n';
import { formatProgress, type Progress } from '../service/progress';

/** Nhãn tiến độ gọn: chữ («45%» hoặc «✓ 100%») kèm thanh mảnh; xong không chỉ bằng màu. */
export function ProgressTag({ progress }: { progress: Progress }) {
  const percent = progress.done ? 100 : Math.round(progress.value);
  return (
    <span
      class={`progress-tag${progress.done ? ' done' : ''}`}
      aria-label={t('plan.progress.tag', { percent })}
    >
      <span class="progress-text">{formatProgress(progress)}</span>
      <span class="progress-bar" style={{ '--p': `${percent}%` }} aria-hidden="true" />
    </span>
  );
}
