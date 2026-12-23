import { useState } from 'preact/hooks';
import { t } from '../../core/i18n/i18n';
import { INCOME, INPUT_NOTE_MAX } from '../model/schema';
import { removeEntry, updateEntry, updateTransfer, type RecentRow } from '../service/entries';
import { finErrorText } from './errors';
import { AcctSelect, AmountField, CatGrid } from './fields';
import { useFin } from './finance-context';
import { parseAmount } from './money';

/** Sửa hoặc xóa một khoản (không đổi loại khoản). */
export function EntryEditor({
  row,
  onClose,
  onDeleted,
}: {
  row: RecentRow;
  onClose: () => void;
  onDeleted: (ids: string[]) => void;
}) {
  const ctx = useFin();
  const e = row.kind === 'entry' ? row.entry : null;
  const tr = row.kind === 'transfer' ? row : null;
  const [amount, setAmount] = useState(
    String(Math.abs(e ? e.amount : tr!.amount)).replace('.', ','),
  );
  const [cat, setCat] = useState(e?.cat ?? '');
  const [acct, setAcct] = useState<string>(e?.acct ?? 'VTM');
  const [from, setFrom] = useState<string>(tr?.from ?? 'VTM');
  const [to, setTo] = useState<string>(tr?.to ?? 'VCB');
  const [date, setDate] = useState(e?.date ?? tr!.date);
  const [note, setNote] = useState(e?.note ?? tr!.note);
  const [amountErr, setAmountErr] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const title = t('finance.entry.edit');

  const save = async (): Promise<void> => {
    const n = parseAmount(amount);
    setAmountErr(n == null ? t('errors.finance.bad_amount') : null);
    if (n == null) return;
    try {
      if (e) await updateEntry(ctx, e.id, { amount: n, cat, acct, date, note });
      else await updateTransfer(ctx, tr!.id, { amount: n, from, to, date, note });
      onClose();
    } catch (x) {
      setErr(finErrorText(x));
    }
  };
  const remove = async (): Promise<void> => {
    try {
      const ids = await removeEntry(ctx, e ? e.id : `${tr!.id}#a`);
      onDeleted(ids);
      onClose();
    } catch (x) {
      setErr(finErrorText(x));
    }
  };

  return (
    <div class="sheet-backdrop">
      <div class="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <header class="sheet-head">
          <h2>{title}</h2>
          <button type="button" onClick={onClose}>
            {t('finance.entry.cancel')}
          </button>
        </header>
        <AmountField value={amount} onInput={setAmount} error={amountErr} />
        {e && e.cat !== INCOME ? <CatGrid value={cat} onPick={setCat} /> : null}
        {e ? (
          <AcctSelect label={t('finance.entry.acct')} value={acct} onChange={setAcct} />
        ) : (
          <div class="field-row">
            <AcctSelect label={t('finance.entry.from')} value={from} onChange={setFrom} />
            <AcctSelect label={t('finance.entry.to')} value={to} onChange={setTo} />
          </div>
        )}
        <label class="field">
          <span class="field-label">{t('finance.entry.date')}</span>
          <input type="date" value={date} onInput={(x) => setDate(x.currentTarget.value)} />
        </label>
        <label class="field">
          <span class="field-label">{t('finance.entry.note')}</span>
          <input
            value={note}
            maxLength={INPUT_NOTE_MAX}
            onInput={(x) => setNote(x.currentTarget.value)}
          />
        </label>
        {err ? <p role="alert">{err}</p> : null}
        <div class="field-row">
          <button type="button" class="danger" onClick={() => void remove()}>
            {t('finance.entry.delete')}
          </button>
          <button type="button" class="primary" onClick={() => void save()}>
            {t('finance.entry.save')}
          </button>
        </div>
      </div>
    </div>
  );
}
