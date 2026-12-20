import type { ComponentChildren } from 'preact';

/** Hàng tóm tắt bấm để mở / đóng chi tiết: tên, thông tin ngắn nằm dưới tên, mũi tên ở phải. */
export function ExpandRow({
  name,
  open,
  onToggle,
  children,
}: {
  name: string;
  open: boolean;
  onToggle(): void;
  /** Thông tin ngắn (tiến độ, chỉ số). */
  children?: ComponentChildren;
}) {
  return (
    <button type="button" class="expand-row" aria-expanded={open} onClick={onToggle}>
      <span class="expand-name">{name}</span> <span class="expand-info">{children}</span>
      <span class="expand-arrow" aria-hidden="true">
        {open ? '▾' : '▸'}
      </span>
    </button>
  );
}
