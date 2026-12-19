import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { t } from '../../core/i18n/i18n';
import { navigate } from '../../core/ui/router';
import { errorText } from './errors';

export interface Notice {
  text: string;
  code?: string;
  ok?: boolean;
}

/** Chạy một thao tác bất đồng bộ; lỗi nào cũng thành câu dễ hiểu trong vùng cảnh báo. */
export function useRun() {
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<string | void>): Promise<void> => {
    setBusy(true);
    try {
      const ok = await action();
      setNotice(ok ? { text: ok, ok: true } : null);
    } catch (e) {
      const { message, code } = errorText(e);
      setNotice({ text: message, code });
    } finally {
      setBusy(false);
    }
  };
  return { notice, busy, run, setNotice };
}

export function NoticeView({ notice }: { notice: Notice | null }) {
  if (!notice) return null;
  return (
    <p role={notice.ok ? 'status' : 'alert'}>
      {notice.text}
      {notice.code ? <small> ({notice.code})</small> : null}
    </p>
  );
}

export type IconTone = 'plain' | 'danger' | 'add';

/** Nút biểu tượng như v1: chỉ hiện biểu tượng, nhưng tên truy cập và gợi ý là chữ hành động. */
export function IconButton({
  icon,
  label,
  onClick,
  tone = 'plain',
  pressed,
  disabled,
}: {
  icon: string;
  label: string;
  onClick(): void;
  tone?: IconTone;
  pressed?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      class={tone === 'plain' ? 'ib' : `ib ${tone}`}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
    >
      <span aria-hidden="true">{icon}</span>
    </button>
  );
}

/** Nhãn nút thêm: dấu ＋ chỉ để nhìn, tên truy cập vẫn là chữ. */
export function AddText({ children }: { children: string }) {
  return (
    <>
      <span aria-hidden="true">＋ </span>
      {children}
    </>
  );
}

/** Nút hai bước: bấm lần một hiện câu xác nhận, lần hai mới làm (cùng kiểu với xóa việc). */
export function ConfirmButton({
  label,
  confirmLabel,
  onConfirm,
  disabled,
  icon,
}: {
  label: string;
  confirmLabel: string;
  onConfirm(): void;
  disabled?: boolean;
  /** Có thì nút đầu chỉ hiện biểu tượng; hàng xác nhận vẫn là chữ. */
  icon?: string;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking && icon) {
    return (
      <IconButton
        icon={icon}
        label={label}
        tone="danger"
        disabled={disabled}
        onClick={() => setAsking(true)}
      />
    );
  }
  if (!asking) {
    return (
      <button type="button" class="danger" disabled={disabled} onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  }
  return (
    <div class="field-row">
      <button
        type="button"
        class="danger"
        onClick={() => {
          setAsking(false);
          onConfirm();
        }}
      >
        {confirmLabel}
      </button>
      <button type="button" onClick={() => setAsking(false)}>
        {t('plan.settings.cancel')}
      </button>
    </div>
  );
}

/** Liên kết nội bộ: bấm thì đổi đường dẫn băm, không tải lại trang. */
export function Link({ to, children }: { to: string; children: ComponentChildren }) {
  return (
    <a
      href={`#${to}`}
      class="quick-link"
      onClick={(e) => {
        e.preventDefault();
        navigate(to);
      }}
    >
      {children}
    </a>
  );
}

/** Enter trong ô nhập của khối không phải <form> (khối có form lồng) thì gửi; bỏ qua phím từ form lồng, ô nhiều dòng, nút. */
export function enterSubmits(submit: () => void) {
  return (e: KeyboardEvent): void => {
    if (e.key !== 'Enter') return;
    const el = e.target as HTMLElement;
    if (el.tagName !== 'INPUT' && el.tagName !== 'SELECT') return;
    const nested = el.closest('.nested-form');
    if (nested && (e.currentTarget as HTMLElement).contains(nested)) return;
    e.preventDefault();
    submit();
  };
}
