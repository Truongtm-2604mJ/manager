import { useState } from 'preact/hooks';
import { t } from '../../core/i18n/i18n';
import { useEscape } from '../../core/ui/back';
import { INCOME, type Acct } from '../model/schema';
import { removeEntry, updateEntry, updateTransfer, type RecentRow } from '../service/entries';
import { finErrorText } from './errors';
import {
  AcctSeg,
  AmountField,
  CatGrid,
  DirSeg,
  NoteField,
  dirAccts,
  dirOf,
  type Dir,
} from './fields';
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
  useEscape(onClose);
  const e = row.kind === 'entry' ? row.entry : null;
  const tr = row.kind === 'transfer' ? row : null;
  const [amount, setAmount] = useState(
    String(Math.abs(e ? e.amount : tr!.amount)).replace('.', ','),
  );
  const [cat, setCat] = useState(e?.cat ?? '');
  const [acct, setAcct] = useState<Acct>(e?.acct ?? 'VTM');
  const [dir, setDir] = useState<Dir>(dirOf(tr?.from ?? 'VTM'));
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
      else {
        const [from, to] = dirAccts(dir);
        await updateTransfer(ctx, tr!.id, { amount: n, from, to, date, note });
      }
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
        {e ? (
          <AcctSeg
            label={t(e.amount > 0 ? 'finance.entry.acctIn' : 'finance.entry.acctOut')}
            value={acct}
            onChange={setAcct}
          />
        ) : (
          <DirSeg value={dir} onChange={setDir} />
        )}
        {e && e.cat !== INCOME ? <CatGrid value={cat} onPick={setCat} /> : null}
        <NoteField value={note} onInput={setNote} cat={e && e.cat !== INCOME ? cat : null} />
        <label class="field">
          <span class="field-label">{t('finance.entry.date')}</span>
          <input type="date" value={date} onInput={(x) => setDate(x.currentTarget.value)} />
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
