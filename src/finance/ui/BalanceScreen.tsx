import { useEffect, useState } from 'preact/hooks';
import { t } from '../../core/i18n/i18n';
import { todayYmd } from '../../core/util/date';
import { fmtDM } from '../model/dates';
import type { Acct } from '../model/schema';
import { accountValues, setAccount, type AccountValue } from '../service/accounts';
import { balances, type JarBalance } from '../service/ledger';
import { ensurePeriods } from '../service/periods';
import { finErrorText } from './errors';
import { useFin } from './finance-context';
import { fmtK, parseSigned } from './money';

const LOW = 0.2;

function JarRow({ jar }: { jar: JarBalance }) {
  const total = jar.start + jar.alloc;
  const ratio = total > 0 ? jar.value / total : null;
  const tag = jar.value < 0 ? 'negative' : ratio != null && ratio < LOW ? 'low' : null;
  const name = t('finance.balance.jar', { k: jar.k, name: jar.name });
  return (
    <li class={`jar${tag ? ` jar-${tag}` : ''}`}>
      <div class="jar-head">
        <span class="jar-name">{name}</span>
        <span class="jar-value">{fmtK(jar.value)}</span>
      </div>
      {ratio != null ? (
        <div
          class="jar-bar"
          role="meter"
          aria-label={name}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={Math.max(0, jar.value)}
          aria-valuetext={t('finance.balance.of', { left: fmtK(jar.value), total: fmtK(total) })}
        >
          <span style={{ width: `${Math.max(0, Math.min(1, ratio)) * 100}%` }} />
        </div>
      ) : null}
      {tag ? <span class="jar-tag">{t(`finance.balance.${tag}`)}</span> : null}
    </li>
  );
}

function AccountRow({ a }: { a: AccountValue }) {
  const ctx = useFin();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const label = t('finance.balance.set', { acct: a.id });
  const save = async (): Promise<void> => {
    const v = parseSigned(text);
    if (v == null) {
      setErr(t('errors.finance.bad_balance'));
      return;
    }
    try {
      await setAccount(ctx, a.id as Acct, v);
      setEditing(false);
      setErr(null);
    } catch (e) {
      setErr(finErrorText(e));
    }
  };
  return (
    <li class="acct">
      <button
        type="button"
        class="acct-row"
        aria-label={label}
        aria-expanded={editing}
        onClick={() => {
          setText(a.value != null ? String(a.value).replace('.', ',') : '');
          setEditing(!editing);
        }}
      >
        <span class="jar-name">{a.id}</span>
        <span class="jar-value">
          {a.value != null ? fmtK(a.value) : t('finance.balance.notSet')}
        </span>
      </button>
      {editing ? (
        <div class="acct-edit">
          <label class="field">
            <span class="field-label">{t('finance.balance.newValue')}</span>
            <input
              inputMode="decimal"
              value={text}
              onInput={(e) => setText(e.currentTarget.value)}
            />
          </label>
          {err ? (
            <p class="field-error" role="alert">
              {err}
            </p>
          ) : null}
          <div class="field-row">
            <button type="button" onClick={() => setEditing(false)}>
              {t('finance.balance.cancel')}
            </button>
            <button type="button" class="primary" onClick={() => void save()}>
              {t('finance.balance.save')}
            </button>
          </div>
        </div>
      ) : null}
    </li>
  );
}

export function BalanceScreen() {
  const ctx = useFin();
  const today = todayYmd(ctx.now());
  useEffect(() => {
    void ensurePeriods(ctx, today);
  }, [ctx, today]);
  const b = balances(ctx, today);
  return (
    <>
      <h1>{t('finance.balance.title')}</h1>
      {b ? (
        <>
          <p class="muted period-line">
            {t('finance.balance.period', {
              id: b.period.id,
              start: fmtDM(b.period.start),
              end: fmtDM(b.period.end),
              week: b.week,
              weeks: b.period.weeks,
            })}
          </p>
          <section class="card">
            <h2>{t('finance.balance.jars')}</h2>
            <ul class="plain jars">
              {b.jars.map((j) => (
                <JarRow key={j.k} jar={j} />
              ))}
            </ul>
            <div class="jar-head saving">
              <span class="jar-name">{t('finance.balance.saving')}</span>
              <span class="jar-value">{fmtK(b.lo4)}</span>
            </div>
          </section>
        </>
      ) : (
        <p class="muted">{t('finance.balance.noPeriod')}</p>
      )}
      <section class="card">
        <h2>{t('finance.balance.accounts')}</h2>
        <ul class="plain jars">
          {accountValues(ctx).map((a) => (
            <AccountRow key={a.id} a={a} />
          ))}
        </ul>
      </section>
    </>
  );
}
