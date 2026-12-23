import type { JSX } from 'preact';

export interface SegOption<T extends string> {
  value: T;
  label: string;
}

/** Công tắc chọn một trong vài lựa chọn (v1 seg2): radiogroup, tabindex lăn, mũi tên đổi lựa chọn. */
export function Seg<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
  hint,
}: {
  label: string;
  value: T;
  options: SegOption<T>[];
  onChange: (v: T) => void;
  disabled?: boolean;
  hint?: string;
}): JSX.Element {
  const onKey = (e: KeyboardEvent, i: number): void => {
    const step =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? -1
          : 0;
    if (!step) return;
    e.preventDefault();
    const next = (i + step + options.length) % options.length;
    onChange(options[next].value);
    const btns = (e.currentTarget as HTMLElement).parentElement?.querySelectorAll('button');
    (btns?.[next] as HTMLElement | undefined)?.focus();
  };
  return (
    <div class="field">
      <span class="field-label">{label}</span>
      <div class="seg" role="radiogroup" aria-label={label}>
        {options.map((o, i) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            tabIndex={o.value === value ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => onKey(e, i)}
          >
            {o.label}
          </button>
        ))}
      </div>
      {hint ? <p class="muted">{hint}</p> : null}
    </div>
  );
}
