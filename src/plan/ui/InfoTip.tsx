import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { t } from '../../core/i18n/i18n';

/** Các hộp ⓘ đang mở, hộp cuối là hộp trên cùng. */
const openStack: symbol[] = [];

/** Nút ⓘ mở hộp giải thích nhỏ (như `tip` của v1). Esc chỉ đóng hộp trên cùng. */
export function InfoTip({ title, text }: { title: string; text: string }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const ok = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const close = (): void => {
    setOpen(false);
    trigger.current?.focus();
  };
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!open) return;
    const me = Symbol('info-tip');
    openStack.push(me);
    ok.current?.focus();
    // Bắt ở document: Esc đóng đúng hộp trên cùng dù focus ở đâu, Tab ở lại trong hộp.
    const onKey = (e: KeyboardEvent): void => {
      if (openStack[openStack.length - 1] !== me) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeRef.current();
      } else if (e.key === 'Tab') {
        e.preventDefault();
        ok.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      const i = openStack.indexOf(me);
      if (i >= 0) openStack.splice(i, 1);
    };
  }, [open]);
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
        <div class="sheet-backdrop" onClick={(e) => e.stopPropagation()}>
          <div class="sheet info-sheet" role="dialog" aria-modal="true" aria-labelledby={titleId}>
            <h2 id={titleId}>{title}</h2>
            {text.split('\n\n').map((p, i) => (
              <p key={i}>{p}</p>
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
