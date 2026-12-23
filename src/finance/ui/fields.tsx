import { useId } from 'preact/hooks';
import { t } from '../../core/i18n/i18n';
import { Seg } from '../../core/ui/Seg';
import { ACCOUNTS, CATS, INPUT_NOTE_MAX, NOTE_CHIPS, NOTE_HINT, type Acct } from '../model/schema';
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

/** Hai nút VTM / VCB. */
export function AcctSeg({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Acct;
  onChange: (v: Acct) => void;
}) {
  return (
    <Seg<Acct>
      label={label}
      value={value}
      options={ACCOUNTS.map((a) => ({ value: a, label: a }))}
      onChange={onChange}
    />
  );
}

export type Dir = 'VTM>VCB' | 'VCB>VTM';
export const dirOf = (from: Acct): Dir => (from === 'VTM' ? 'VTM>VCB' : 'VCB>VTM');
export const dirAccts = (d: Dir): [Acct, Acct] =>
  d === 'VTM>VCB' ? ['VTM', 'VCB'] : ['VCB', 'VTM'];

/** Chiều chuyển khoản: hai nút, kèm câu giải thích. */
export function DirSeg({ value, onChange }: { value: Dir; onChange: (d: Dir) => void }) {
  return (
    <Seg<Dir>
      label={t('finance.entry.transferDir')}
      value={value}
      options={(['VTM>VCB', 'VCB>VTM'] as const).map((d) => ({
        value: d,
        label: d.replace('>', ' → '),
      }))}
      onChange={onChange}
      hint={t('finance.entry.transferHint')}
    />
  );
}

/** Ô ghi chú; với mục cần ghi chú thì có lời nhắc và các ghi chú gợi ý chạm để điền. */
export function NoteField({
  value,
  onInput,
  cat,
}: {
  value: string;
  onInput: (v: string) => void;
  cat?: string | null;
}) {
  const id = useId();
  const hint = cat ? NOTE_HINT[cat] : undefined;
  const chips = (cat && NOTE_CHIPS[cat]) || [];
  return (
    <div class="field">
      <label class="field-label" for={id}>
        {t('finance.entry.note')}
        {hint ? <span class="muted"> {t(`finance.entry.noteHint.${hint}`)}</span> : null}
      </label>
      <input
        id={id}
        value={value}
        maxLength={INPUT_NOTE_MAX}
        autoComplete="off"
        onInput={(e) => onInput(e.currentTarget.value)}
      />
      {chips.length ? (
        <div class="note-chips" role="group" aria-label={t('finance.entry.chips')}>
          {chips.map((c) => (
            <button key={c} type="button" aria-pressed={c === value} onClick={() => onInput(c)}>
              {c}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
