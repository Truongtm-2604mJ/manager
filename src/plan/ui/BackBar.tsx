import { t } from '../../core/i18n/i18n';
import { canGoBack, navigate } from '../../core/ui/router';

/**
 * Thanh "← Quay lại" cố định đầu màn chi tiết (như v1). Đã điều hướng trong ứng dụng thì quay lại
 * mục lịch sử trước (`history.back`), nếu không (mở thẳng bằng liên kết) thì đi tới mục cha.
 */
export function BackBar({ title, parent }: { title: string; parent: string }) {
  return (
    <div class="backbar">
      <button
        type="button"
        class="backbar-btn"
        onClick={() => {
          if (canGoBack()) history.back();
          else navigate(parent);
        }}
      >
        {t('plan.back')}
      </button>
      <h1>{title}</h1>
    </div>
  );
}
