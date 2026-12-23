import { useId } from 'preact/hooks';
import { t } from '../../core/i18n/i18n';
import { ACCOUNTS, CATS } from '../model/schema';
import { fmtVnd, parseAmount } from './money';

/** Ô số tiền (nghìn đồng) kèm dòng quy ra đồng và lỗi ngay dưới ô. */
export function AmountField({
  value,
  onInput,
  error,
  autoFocus,
}: {
  value: string;
  onInput: (v: string) => void;
  error?: string | null;
  autoFocus?: boolean;
}) {
  const n = parseAmount(value);
  const id = useId();
  return (
    <div class="field amount-field">
      <label class="field-label" for={id}>
        {t('finance.entry.amount')}
      </label>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        value={value}
        autoFocus={autoFocus}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-hint`}
        onInput={(e) => onInput(e.currentTarget.value)}
      />
      <span id={`${id}-hint`}>
        {n != null ? <span class="amount-vnd">= {fmtVnd(n)}</span> : null}
        {error ? (
          <span class="field-error" role="alert">
            {error}
          </span>
        ) : null}
      </span>
    </div>
  );
}

/** Lưới 9 mục chi: chạm một mục để chọn. */
export function CatGrid({ value, onPick }: { value: string | null; onPick: (c: string) => void }) {
  return (
    <div class="field">
      <span class="field-label">{t('finance.entry.cats')}</span>
      <div class="cat-grid" role="group" aria-label={t('finance.entry.cats')}>
        {CATS.map((c) => (
          <button key={c} type="button" aria-pressed={c === value} onClick={() => onPick(c)}>
            {c}
          </button>
        ))}
      </div>
    </div>
  );
}

export function AcctSelect({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label class="field">
      <span class="field-label">{label}</span>
      <select value={value} onChange={(e) => onChange(e.currentTarget.value)}>
        {ACCOUNTS.map((a) => (
          <option key={a} value={a}>
            {a}
          </option>
        ))}
      </select>
    </label>
  );
}
