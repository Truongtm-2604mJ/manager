/** Khung nhìn thấp hơn mức này so với lúc không gõ thì coi là bàn phím đang mở. */
const KEYBOARD_MIN = 120;

const typing = (): boolean => {
  const el = document.activeElement;
  return el instanceof HTMLElement && el.matches('input, textarea, select, [contenteditable]');
};

/**
 * Trên Android, bàn phím mở làm khung nhìn thấp đi. Giữ chiều cao lúc không gõ trong `--wall-h` để ảnh nền không
 * tính lại cỡ, và gắn `data-keyboard` lên <html> để ẩn thanh dưới. Trả về hàm gỡ.
 */
export function watchViewport(win: Window = window): () => void {
  const root = win.document.documentElement;
  let width = win.innerWidth;
  let full = win.innerHeight;
  const apply = (): void => {
    const h = win.innerHeight;
    // Xoay máy, hoặc khung đổi khi không gõ (chia đôi màn hình): lấy chiều cao mới.
    if (win.innerWidth !== width || h > full || !typing()) {
      width = win.innerWidth;
      full = h;
    }
    root.style.setProperty('--wall-h', `${full}px`);
    root.toggleAttribute('data-keyboard', full - h > KEYBOARD_MIN);
  };
  apply();
  win.addEventListener('resize', apply);
  return () => win.removeEventListener('resize', apply);
}
