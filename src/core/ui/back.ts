// Nút/vuốt Trở về (Android): đóng hộp đang mở → cuộn về đầu trang → trang trước → trang chính của phần
// đang dùng → thu nhỏ app. Trên web không cài gì (trình duyệt tự lo nút Back).
import { useEffect, useRef } from 'preact/hooks';
import { canGoBack, navigate, route } from './router';

export interface BackDeps {
  /** Trang chính của phần chứa `path` (ví dụ `/finance` cho mọi trang Chi tiêu). */
  homeOf: (path: string) => string;
  /** Không còn gì để lùi: thu nhỏ app. */
  leave: () => void;
  doc?: Document;
  back?: () => void;
  canBack?: () => boolean;
}

/** Một bước Trở về; trả về việc đã làm (để test). */
export function handleBack(d: BackDeps): 'dialog' | 'top' | 'history' | 'home' | 'leave' {
  const doc = d.doc ?? document;
  if (doc.querySelector('[role="dialog"]')) {
    doc.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return 'dialog';
  }
  const el = doc.scrollingElement ?? doc.documentElement;
  if (el.scrollTop > 0) {
    el.scrollTo({ top: 0, behavior: 'smooth' });
    return 'top';
  }
  if ((d.canBack ?? canGoBack)()) {
    (d.back ?? (() => history.back()))();
    return 'history';
  }
  const home = d.homeOf(route.value);
  if (route.value !== home) {
    navigate(home, { replace: true });
    return 'home';
  }
  d.leave();
  return 'leave';
}

/** Gắn vào nút Trở về của Android qua `@capacitor/app` (chỉ chạy trên app gốc). */
export async function installBackHandler(homeOf: (path: string) => string): Promise<void> {
  const { Capacitor } = await import('@capacitor/core');
  if (!Capacitor.isNativePlatform()) return;
  const { App } = await import('@capacitor/app');
  await App.addListener('backButton', () => {
    handleBack({ homeOf, leave: () => void App.minimizeApp() });
  });
}

/** Esc (và nút Trở về, vốn gửi Esc khi có hộp mở) gọi `onClose`. */
export function useEscape(onClose: () => void): void {
  const ref = useRef(onClose);
  ref.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      // Hộp chú thích (InfoTip) mở bên trên đã nhận Esc trước thì bỏ qua.
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.stopPropagation();
      ref.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
}
