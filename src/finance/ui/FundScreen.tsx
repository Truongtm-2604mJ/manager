import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../../core/i18n/i18n';
import { Seg } from '../../core/ui/Seg';
import { todayYmd } from '../../core/util/date';
import { fmtDM } from '../model/dates';
import { ACCOUNTS, INPUT_NOTE_MAX, JARS, type Acct, type JarKey } from '../model/schema';
import {
  FUND_NAME_MAX,
  addFundRow,
  createFund,
  fundLinks,
  fundRows,
  funds,
  removeFundRow,
  restoreFundRow,
} from '../service/funds';
import { finErrorText } from './errors';
import { AmountField } from './fields';
import { useFin } from './finance-context';
import { fmtK, parseAmount, parseSigned } from './money';

const UNDO_MS = 6000;

function NewFund({ onDone }: { onDone: (id: string | null) => void }) {
  const ctx = useFin();
  const [name, setName] = useState('');
  const [initial, setInitial] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const create = async (): Promise<void> => {
    const v = initial.trim() === '' ? undefined : parseSigned(initial);
    if (v === null || (v !== undefined && v < 0)) {
      setErr(t('errors.finance.bad_amount'));
      return;
    }
    try {
      const f = await createFund(ctx, name, v);
      onDone(f.id);
    } catch (e) {
      setErr(finErrorText(e));
    }
  };
  return (
    <div class="nested-form">
      <label class="field">
        <span class="field-label">{t('finance.funds.name')}</span>
        <input
          value={name}
          maxLength={FUND_NAME_MAX}
          onInput={(e) => setName(e.currentTarget.value)}
        />
      </label>
      <label class="field">
        <span class="field-label">{t('finance.funds.initial')}</span>
        <input
          inputMode="decimal"
          value={initial}
          onInput={(e) => setInitial(e.currentTarget.value)}
        />
      </label>
      {err ? (
        <p class="field-error" role="alert">
          {err}
        </p>
      ) : null}
      <div class="field-row">
        <button type="button" onClick={() => onDone(null)}>
          {t('finance.funds.cancel')}
        </button>
        <button type="button" class="primary" onClick={() => void create()}>
          {t('finance.funds.create')}
        </button>
      </div>
    </div>
  );
}

export function FundScreen() {
  const ctx = useFin();
  const list = funds(ctx);
  const [sel, setSel] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<'out' | 'in'>('out');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(() => todayYmd(ctx.now()));
  const [amountErr, setAmountErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [undo, setUndo] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const fund = list.find((f) => f.id === sel) ?? list[0] ?? null;
  const [acct, setAcct] = useState<Acct | null>(null);
  const [jar, setJar] = useState<JarKey | null>(null);
  const fundId = fund?.id;
  useEffect(() => {
    if (!fundId) return;
    const d = fundLinks(ctx, fundId, kind);
    setAcct(d.acct);
    setJar(d.jar);
  }, [ctx, fundId, kind]);

  const save = async (): Promise<void> => {
    if (!fund) return;
    setMsg(null);
    const n = parseAmount(amount);
    setAmountErr(n == null ? t('errors.finance.bad_amount') : null);
    if (n == null) return;
    try {
      await addFundRow(ctx, fund.id, { kind, amount: n, date, note, acct, jar });
      setAmount((cur) => (cur === amount ? '' : cur));
      setNote((cur) => (cur === note ? '' : cur));
      setMsg({ text: t('finance.funds.saved'), ok: true });
    } catch (e) {
      setMsg({ text: finErrorText(e), ok: false });
    }
  };
  const remove = async (id: string): Promise<void> => {
    await removeFundRow(ctx, id);
    if (timer.current) clearTimeout(timer.current);
    setUndo(id);
    timer.current = setTimeout(() => setUndo(null), UNDO_MS);
  };
  const doUndo = async (): Promise<void> => {
    const id = undo;
    setUndo(null);
    if (id) await restoreFundRow(ctx, id);
  };

  return (
    <>
      <h1 class="sr-only">{t('finance.funds.title')}</h1>
      <section class="card">
        <p class="muted small">{t('finance.funds.hint')}</p>
        <div class="heading-row">
          {list.length ? (
            <label class="field grow">
              <span class="field-label">{t('finance.funds.pick')}</span>
              <select value={fund?.id} onChange={(e) => setSel(e.currentTarget.value)}>
                {list.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p class="muted grow">{t('finance.funds.none')}</p>
          )}
          <button
            type="button"
            class="ib add"
            aria-label={t('finance.funds.add')}
            aria-expanded={adding}
            onClick={() => setAdding(!adding)}
          >
            ＋
          </button>
        </div>
        {adding ? (
          <NewFund
            onDone={(id) => {
              setAdding(false);
              if (id) setSel(id);
            }}
          />
        ) : null}
        {fund ? (
          <>
            <p class="fund-balance">
              {t('finance.funds.balance')}: <b>{fmtK(fund.balance)}</b>
            </p>
            <Seg<'out' | 'in'>
              label={t('finance.funds.kind')}
              value={kind}
              options={[
                { value: 'out', label: t('finance.funds.out') },
                { value: 'in', label: t('finance.funds.in') },
              ]}
              onChange={setKind}
            />
            <AmountField value={amount} onInput={setAmount} error={amountErr} />
            <Seg<Acct | 'none'>
              label={t('finance.funds.acct')}
              value={acct ?? 'none'}
              options={[
                { value: 'none', label: t('finance.funds.acctNone') },
                ...ACCOUNTS.map((a) => ({ value: a, label: a })),
              ]}
              onChange={(v) => setAcct(v === 'none' ? null : v)}
            />
            <label class="field">
              <span class="field-label">{t('finance.funds.jar')}</span>
              <select
                value={jar ?? ''}
                onChange={(e) => {
                  const v = e.currentTarget.value;
                  setJar(v ? (Number(v) as JarKey) : null);
                }}
              >
                <option value="">{t('finance.funds.jarNone')}</option>
                {JARS.map((j) => (
                  <option key={j.k} value={j.k}>
                    {t('finance.funds.jarOpt', { k: j.k, name: j.name })}
                  </option>
                ))}
              </select>
            </label>
            {acct || jar ? (
              <p class="muted small">
                {t(kind === 'in' ? 'finance.funds.jarIn' : 'finance.funds.jarOut')}
              </p>
            ) : null}
            <label class="field">
              <span class="field-label">{t('finance.entry.note')}</span>
              <input
                value={note}
                maxLength={INPUT_NOTE_MAX}
                onInput={(e) => setNote(e.currentTarget.value)}
              />
            </label>
            <label class="field">
              <span class="field-label">{t('finance.entry.date')}</span>
              <input type="date" value={date} onInput={(e) => setDate(e.currentTarget.value)} />
            </label>
            <button type="button" class="big" onClick={() => void save()}>
              {t('finance.funds.save')}
            </button>
            {msg ? (
              <p role={msg.ok ? 'status' : 'alert'} class={msg.ok ? 'muted' : 'field-error'}>
                {msg.text}
              </p>
            ) : null}
          </>
        ) : null}
      </section>
      {undo ? (
        <p class="undo-bar" role="status">
          {t('finance.funds.deleted')}{' '}
          <button type="button" onClick={() => void doUndo()}>
            {t('finance.funds.undo')}
          </button>
        </p>
      ) : null}
      {fund ? (
        <section class="card">
          <h2>{t('finance.funds.rows')}</h2>
          {(() => {
            const rows = fundRows(ctx, fund.id);
            if (!rows.length) return <p class="muted">{t('finance.funds.empty')}</p>;
            return (
              <ul class="plain recent-list">
                {rows.map(({ row, balance }) => (
                  <li key={row.id} class="fund-row">
                    <span class="recent-name">
                      {fmtDM(row.date)}
                      {row.note ? ` · ${row.note}` : ''}
                    </span>
                    <span class={`recent-amount${row.amount > 0 ? ' in' : ''}`}>
                      {row.amount > 0 ? '+' : ''}
                      {fmtK(row.amount)}
                    </span>
                    <span class="recent-meta muted">
                      {[
                        row.acct ?? '',
                        row.jar ? t('finance.funds.jarShort', { k: row.jar }) : '',
                        t('finance.funds.after', { v: fmtK(balance) }),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    <button
                      type="button"
                      class="ib danger"
                      aria-label={`${t('finance.funds.delete')} ${fmtDM(row.date)}${row.note ? ` ${row.note}` : ''}`}
                      onClick={() => void remove(row.id)}
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            );
          })()}
        </section>
      ) : null}
    </>
  );
}
