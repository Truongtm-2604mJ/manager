import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { t } from '../../core/i18n/i18n';

/** Nút ⓘ mở hộp giải thích nhỏ (như `tip` của v1). Esc chỉ đóng hộp trên cùng. */
export function InfoTip({ title, text }: { title: string; text: string }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const ok = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (open) ok.current?.focus();
  }, [open]);
  const close = (): void => {
    setOpen(false);
    trigger.current?.focus();
  };
  return (
    <>
      <button
        type="button"
        ref={trigger}
        class="tipi"
        aria-label={t('plan.info.open', { title })}
        onClick={() => setOpen(true)}
      >
        <span aria-hidden="true">ⓘ</span>
      </button>
      {open ? (
        <div class="sheet-backdrop">
          <div
            class="sheet info-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                close();
              }
            }}
          >
            <h2 id={titleId}>{title}</h2>
            {text.split('\n\n').map((p) => (
              <p key={p}>{p}</p>
            ))}
            <button type="button" ref={ok} class="primary" onClick={close}>
              {t('plan.info.ok')}
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
