import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../../core/i18n/i18n';
import { Seg } from '../../core/ui/Seg';
import { todayYmd } from '../../core/util/date';
import { INPUT_NOTE_MAX, defAcct } from '../model/schema';
import {
  addEntry,
  addTransfer,
  recentEntries,
  restoreEntries,
  type RecentRow,
} from '../service/entries';
import { EntryEditor } from './EntryEditor';
import { finErrorText } from './errors';
import { AcctSelect, AmountField, CatGrid } from './fields';
import { useFin } from './finance-context';
import { parseAmount } from './money';
import { RecentList } from './RecentList';

type Kind = 'spend' | 'income' | 'transfer';
const UNDO_MS = 6000;

export function EntryScreen() {
  const ctx = useFin();
  const [kind, setKind] = useState<Kind>('spend');
  const [amount, setAmount] = useState('');
  const [cat, setCat] = useState<string | null>(null);
  const [acct, setAcct] = useState<string>('VTM');
  const [from, setFrom] = useState<string>('VTM');
  const [to, setTo] = useState<string>('VCB');
  const [date, setDate] = useState(() => todayYmd(ctx.now()));
  const [note, setNote] = useState('');
  const [amountErr, setAmountErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [open, setOpen] = useState<RecentRow | null>(null);
  const [undo, setUndo] = useState<string[] | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const pickCat = (c: string): void => {
    setCat(c);
    setAcct(defAcct(c));
  };
  const save = async (): Promise<void> => {
    setMsg(null);
    const n = parseAmount(amount);
    setAmountErr(n == null ? t('errors.finance.bad_amount') : null);
    if (n == null) return;
    try {
      if (kind === 'transfer') {
        await addTransfer(ctx, { from, to, amount: n, date, note });
      } else {
        await addEntry(ctx, {
          kind,
          cat: kind === 'spend' ? (cat ?? '') : undefined,
          amount: n,
          date,
          note,
          acct,
        });
      }
      setAmount('');
      setNote('');
      setMsg({ text: t('finance.entry.saved'), ok: true });
    } catch (e) {
      setMsg({ text: finErrorText(e), ok: false });
    }
  };
  const deleted = (ids: string[]): void => {
    if (timer.current) clearTimeout(timer.current);
    setUndo(ids);
    timer.current = setTimeout(() => setUndo(null), UNDO_MS);
  };
  const doUndo = async (): Promise<void> => {
    const ids = undo;
    setUndo(null);
    if (ids) await restoreEntries(ctx, ids);
  };

  return (
    <>
      <h1>{t('finance.entry.title')}</h1>
      <section class="card entry-form">
        <Seg<Kind>
          label={t('finance.entry.kindNav')}
          value={kind}
          options={(['spend', 'income', 'transfer'] as const).map((k) => ({
            value: k,
            label: t(`finance.entry.kind.${k}`),
          }))}
          onChange={(k) => {
            setKind(k);
            setMsg(null);
            if (k === 'income') setAcct('VTM');
            else if (cat) setAcct(defAcct(cat));
          }}
        />
        <AmountField value={amount} onInput={setAmount} error={amountErr} />
        {kind === 'spend' ? <CatGrid value={cat} onPick={pickCat} /> : null}
        {kind === 'transfer' ? (
          <div class="field-row">
            <AcctSelect label={t('finance.entry.from')} value={from} onChange={setFrom} />
            <AcctSelect label={t('finance.entry.to')} value={to} onChange={setTo} />
          </div>
        ) : null}
        <div class="field-row">
          <label class="field">
            <span class="field-label">{t('finance.entry.date')}</span>
            <input type="date" value={date} onInput={(e) => setDate(e.currentTarget.value)} />
          </label>
          {kind !== 'transfer' ? (
            <AcctSelect label={t('finance.entry.acct')} value={acct} onChange={setAcct} />
          ) : null}
        </div>
        <label class="field">
          <span class="field-label">{t('finance.entry.note')}</span>
          <input
            value={note}
            maxLength={INPUT_NOTE_MAX}
            onInput={(e) => setNote(e.currentTarget.value)}
          />
        </label>
        <button type="button" class="big" onClick={() => void save()}>
          {t('finance.entry.save')}
        </button>
        {msg ? (
          <p role={msg.ok ? 'status' : 'alert'} class={msg.ok ? 'muted' : 'field-error'}>
            {msg.text}
          </p>
        ) : null}
      </section>
      {undo ? (
        <p class="undo-bar" role="status">
          {t('finance.entry.deleted')}{' '}
          <button type="button" onClick={() => void doUndo()}>
            {t('finance.entry.undo')}
          </button>
        </p>
      ) : null}
      <RecentList rows={recentEntries(ctx)} onOpen={setOpen} />
      {open ? <EntryEditor row={open} onClose={() => setOpen(null)} onDeleted={deleted} /> : null}
    </>
  );
}
