import type { ComponentChildren } from 'preact';
import { navigate } from '../../core/ui/router';
export {
  ConfirmButton,
  IconButton,
  NoticeView,
  useRun,
  type IconTone,
  type Notice,
} from '../../core/ui/run';

/** Nhãn nút thêm: dấu ＋ chỉ để nhìn, tên truy cập vẫn là chữ. */
export function AddText({ children }: { children: string }) {
  return (
    <>
      <span aria-hidden="true">＋ </span>
      {children}
    </>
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
