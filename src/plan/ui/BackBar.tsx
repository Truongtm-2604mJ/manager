import type { ComponentChildren } from 'preact';
import { t } from '../../core/i18n/i18n';
import { canGoBack, navigate } from '../../core/ui/router';

/**
 * Thanh "‹" (tên truy cập "Quay lại") cố định đầu màn chi tiết (như v1). Đã điều hướng trong ứng dụng thì quay lại
 * mục lịch sử trước (`history.back`), nếu không (mở thẳng bằng liên kết) thì đi tới mục cha.
 */
export function BackBar({
  title,
  parent,
  children,
}: {
  title: string;
  parent: string;
  children?: ComponentChildren;
}) {
  return (
    <div class="backbar">
      <button
        type="button"
        class="backbar-btn"
        aria-label={t('plan.back')}
        title={t('plan.back')}
        onClick={() => {
          if (canGoBack()) history.back();
          else navigate(parent);
        }}
      >
        <span aria-hidden="true">‹</span>
      </button>
      <h1>{title}</h1>
      {children}
    </div>
  );
}
