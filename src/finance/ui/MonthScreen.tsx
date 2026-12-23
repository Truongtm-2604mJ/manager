import { useState } from 'preact/hooks';
import { t } from '../../core/i18n/i18n';
import { Seg } from '../../core/ui/Seg';
import { addDays, todayYmd } from '../../core/util/date';
import { fmtDM, monthKey } from '../model/dates';
import { INCOME, JARS, r3 } from '../model/schema';
import type { Entry, JarId, Period } from '../model/types';
import { SALARY_LABELS, addSalary } from '../service/entries';
import { allocate, createPeriod, periods, suggestPeriod } from '../service/periods';
import { finErrorText } from './errors';
import { AmountField } from './fields';
import { useFin } from './finance-context';
import { fmtK, parseAmount, parseSigned } from './money';

type Msg = { text: string; ok: boolean } | null;
function MsgView({ msg }: { msg: Msg }) {
  if (!msg) return null;
  return (
    <p role={msg.ok ? 'status' : 'alert'} class={msg.ok ? 'muted' : 'field-error'}>
      {msg.text}
    </p>
  );
}

function NewPeriod() {
  const ctx = useFin();
  const today = todayYmd(ctx.now());
  const [sug] = useState(() => suggestPeriod(ctx, today));
  const [start, setStart] = useState(sug.start);
  const [weeks, setWeeks] = useState<'4' | '5'>(sug.weeks === 5 ? '5' : '4');
  const [month, setMonth] = useState(String(sug.month));
  const [year, setYear] = useState(String(sug.year));
  const [carry, setCarry] = useState<Record<'1' | '2' | '3' | '5', boolean>>({
    '1': true,
    '2': true,
    '3': true,
    '5': true,
  });
  const [msg, setMsg] = useState<Msg>(null);
  const y = Number(year);
  const m = Number(month);
  const id = Number.isInteger(y) && Number.isInteger(m) && m >= 1 && m <= 12 ? monthKey(y, m) : '';
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(start);
  const create = async (): Promise<void> => {
    try {
      const p = await createPeriod(ctx, { start, weeks: Number(weeks), year: y, month: m, carry });
      setMsg({ text: t('finance.month.created', { id: p.id }), ok: true });
    } catch (e) {
      setMsg({ text: finErrorText(e), ok: false });
    }
  };
  return (
    <section class="card">
      <h2>{t('finance.month.step1')}</h2>
      <p class="muted small">{t('finance.month.step1Hint')}</p>
      <label class="field">
        <span class="field-label">{t('finance.month.start')}</span>
        <input type="date" value={start} onInput={(e) => setStart(e.currentTarget.value)} />
      </label>
      <div class="field-row">
        <Seg<'4' | '5'>
          label={t('finance.month.weeks')}
          value={weeks}
          options={[
            { value: '4', label: '4' },
            { value: '5', label: '5' },
          ]}
          onChange={setWeeks}
        />
        <label class="field">
          <span class="field-label">{t('finance.month.month')}</span>
          <input
            inputMode="numeric"
            value={month}
            onInput={(e) => setMonth(e.currentTarget.value)}
          />
        </label>
        <label class="field">
          <span class="field-label">{t('finance.month.year')}</span>
          <input inputMode="numeric" value={year} onInput={(e) => setYear(e.currentTarget.value)} />
        </label>
      </div>
      {valid && id ? (
        <p class="muted">
          {t('finance.month.preview', {
            id,
            start: fmtDM(start),
            end: fmtDM(addDays(start, 7 * Number(weeks) - 1)),
            weeks,
          })}
        </p>
      ) : null}
      <fieldset class="carry">
        <legend>{t('finance.month.carry')}</legend>
        <p class="muted small">{t('finance.month.carryHint')}</p>
        {(['1', '2', '3', '5'] as const).map((k) => (
          <label key={k} class="check-row">
            <input
              type="checkbox"
              checked={carry[k]}
              onChange={(e) => setCarry({ ...carry, [k]: e.currentTarget.checked })}
            />{' '}
            {t('finance.balance.jar', { k, name: JARS[Number(k) - 1].name })}
          </label>
        ))}
      </fieldset>
      <button type="button" class="big" onClick={() => void create()}>
        {t('finance.month.create')}
      </button>
      <MsgView msg={msg} />
    </section>
  );
}

const ALLOC_KEYS = ['1', '2', '3', '4'] as const;

function incomeOf(entries: Entry[], month: string): number {
  return r3(
    entries
      .filter((e) => e.cat === INCOME && e.date.slice(0, 7) === month)
      .reduce((s, e) => s + e.amount, 0),
  );
}

/** Số chia lọ hiện có của tháng; chưa có thì lấy của kỳ trước gần nhất (điền sẵn). */
function prefill(list: Period[], month: string): Record<(typeof ALLOC_KEYS)[number], string> {
  const own = list.find((p) => p.id === month);
  const before = list.filter((p) => p.id < month).pop();
  const out = { '1': '', '2': '', '3': '', '4': '' };
  for (const k of ALLOC_KEYS) {
    const v = own?.alloc[k] ?? before?.alloc[k] ?? null;
    out[k] = v == null ? '' : String(v).replace('.', ',');
  }
  return out;
}

function Allocation({ month }: { month: string }) {
  const ctx = useFin();
  const list = periods(ctx);
  const [vals, setVals] = useState(() => prefill(list, month));
  const [msg, setMsg] = useState<Msg>(null);
  const thu = incomeOf(ctx.store.all<Entry>('entries'), month);
  const own = list.find((p) => p.id === month);
  const num = (k: (typeof ALLOC_KEYS)[number]): number =>
    vals[k].trim() === '' ? (own?.alloc[k as JarId] ?? 0) : (parseSigned(vals[k]) ?? 0);
  const rest = r3(thu - ALLOC_KEYS.reduce((s, k) => s + num(k), 0));
  const save = async (): Promise<void> => {
    const alloc: Partial<Record<(typeof ALLOC_KEYS)[number], number>> = {};
    for (const k of ALLOC_KEYS) {
      if (vals[k].trim() === '') continue;
      const v = parseSigned(vals[k]);
      if (v == null || v < 0) {
        setMsg({ text: t('errors.finance.bad_amount'), ok: false });
        return;
      }
      alloc[k] = v;
    }
    try {
      await allocate(ctx, month, alloc);
      setMsg({ text: t('finance.month.allocSaved', { m: month }), ok: true });
    } catch (e) {
      setMsg({ text: finErrorText(e), ok: false });
    }
  };
  return (
    <div class="alloc">
      <h3>{t('finance.month.alloc')}</h3>
      <p class="muted small">{t('finance.month.allocHint')}</p>
      <div class="alloc-grid">
        {ALLOC_KEYS.map((k) => (
          <label key={k} class="field">
            <span class="field-label">
              {t('finance.balance.jar', { k, name: JARS[Number(k) - 1].name })}
            </span>
            <input
              inputMode="decimal"
              value={vals[k]}
              onInput={(e) => setVals({ ...vals, [k]: e.currentTarget.value })}
            />
          </label>
        ))}
      </div>
      <p class={rest < 0 ? 'field-error' : 'muted'}>{t('finance.month.rest', { v: fmtK(rest) })}</p>
      <button type="button" class="big" onClick={() => void save()}>
        {t('finance.month.saveAlloc')}
      </button>
      <MsgView msg={msg} />
    </div>
  );
}

function Salary() {
  const ctx = useFin();
  const [month, setMonth] = useState(() => todayYmd(ctx.now()).slice(0, 7));
  const [amount, setAmount] = useState('');
  const [label, setLabel] = useState<string>(SALARY_LABELS[0]);
  const [amountErr, setAmountErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const okMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
  const save = async (): Promise<void> => {
    setMsg(null);
    const n = parseAmount(amount);
    setAmountErr(n == null ? t('errors.finance.bad_amount') : null);
    if (n == null) return;
    try {
      await addSalary(ctx, month, n, label);
      setAmount((cur) => (cur === amount ? '' : cur));
      setMsg({ text: t('finance.month.salSaved'), ok: true });
    } catch (e) {
      setMsg({ text: finErrorText(e), ok: false });
    }
  };
  return (
    <section class="card">
      <h2>{t('finance.month.step2')}</h2>
      <p class="muted small">{t('finance.month.step2Hint')}</p>
      <label class="field">
        <span class="field-label">{t('finance.month.salMonth')}</span>
        <input type="month" value={month} onInput={(e) => setMonth(e.currentTarget.value)} />
      </label>
      <AmountField value={amount} onInput={setAmount} error={amountErr} />
      <label class="field">
        <span class="field-label">{t('finance.month.salLabel')}</span>
        <input value={label} maxLength={40} onInput={(e) => setLabel(e.currentTarget.value)} />
      </label>
      <div class="note-chips" role="group" aria-label={t('finance.month.salChips')}>
        {SALARY_LABELS.map((l) => (
          <button key={l} type="button" aria-pressed={l === label} onClick={() => setLabel(l)}>
            {l}
          </button>
        ))}
      </div>
      <button type="button" class="big" onClick={() => void save()}>
        {t('finance.month.saveSalary')}
      </button>
      <MsgView msg={msg} />
      {okMonth ? (
        <>
          <p class="muted">
            {t('finance.month.income', {
              m: month,
              v: fmtK(incomeOf(ctx.store.all<Entry>('entries'), month)),
            })}
          </p>
          <Allocation key={month} month={month} />
        </>
      ) : null}
    </section>
  );
}

export function MonthScreen() {
  return (
    <>
      <h1 class="sr-only">{t('finance.month.title')}</h1>
      <NewPeriod />
      <Salary />
    </>
  );
}
