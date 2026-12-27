import { useEffect, useState } from 'preact/hooks';
import { t } from '../../core/i18n/i18n';
import { todayYmd } from '../../core/util/date';
import { fmtDM } from '../model/dates';
import type { Acct } from '../model/schema';
import { accountValues, setAccount, type AccountValue } from '../service/accounts';
import { reconcile } from '../service/entries';
import { balances, type JarBalance } from '../service/ledger';
import { ensurePeriods } from '../service/periods';
import { periodStats } from '../service/stats';
import { finErrorText } from './errors';
import { useFin } from './finance-context';
import { fmtK, parseSigned } from './money';

const LOW = 0.2;

/** Tỉ lệ còn lại so với (đầu kỳ + phân bổ); null khi tổng ≤ 0 (không vẽ thanh). */
function jarState(jar: JarBalance): {
  name: string;
  total: number;
  ratio: number | null;
  tag: 'negative' | 'low' | null;
} {
  const total = jar.start + jar.alloc;
  const ratio = total > 0 ? jar.value / total : null;
  const tag = jar.value < 0 ? 'negative' : ratio != null && ratio < LOW ? 'low' : null;
  return { name: t('finance.balance.jar', { k: jar.k, name: jar.name }), total, ratio, tag };
}
const pctOf = (r: number): number => Math.max(0, Math.round(r * 100));

function JarRow({ jar }: { jar: JarBalance }) {
  const { name, total, ratio, tag } = jarState(jar);
  return (
    <li class={`jar${tag ? ` jar-${tag}` : ''}`}>
      <div class="jar-head">
        <span class="jar-name">{name}</span>
        <span class="jar-value">
          {fmtK(jar.value)}
          {ratio != null ? (
            <span class="jar-pct"> · {t('finance.balance.left', { pct: pctOf(ratio) })}</span>
          ) : null}
        </span>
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

/** "⚠ Lọ 2 Tự do chỉ còn 15%", như app cũ. */
function JarWarnings({ jars }: { jars: JarBalance[] }) {
  const lines = jars.flatMap((j) => {
    const { name, ratio, tag } = jarState(j);
    if (tag === 'negative' || (ratio != null && ratio <= 0)) {
      return [t('finance.balance.warnOut', { name })];
    }
    if (tag === 'low' && ratio != null) {
      return [t('finance.balance.warnLow', { name, pct: pctOf(ratio) })];
    }
    return [];
  });
  if (!lines.length) return null;
  return (
    <div class="jar-warn" role="status">
      {lines.map((l) => (
        <p key={l}>⚠ {l}</p>
      ))}
    </div>
  );
}

const fmtAt = (iso: string): string =>
  new Date(iso).toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

function AccountRow({ a }: { a: AccountValue }) {
  const ctx = useFin();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const label = t('finance.balance.set', { acct: a.id });
  const real = parseSigned(text);
  const diff = a.value != null && real != null ? Math.round((real - a.value) * 1000) / 1000 : null;
  const doReconcile = async (): Promise<void> => {
    if (real == null) {
      setErr(t('errors.finance.bad_balance'));
      return;
    }
    try {
      const e = await reconcile(ctx, a.id, real);
      setEditing(false);
      setErr(null);
      setDone(e ? t('finance.balance.reconciled', { v: fmtK(e.amount) }) : null);
    } catch (e) {
      setErr(finErrorText(e));
    }
  };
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
          setDone(null);
          setEditing(!editing);
        }}
      >
        <span class="jar-name">{a.id}</span>
        <span class="jar-value">
          {a.value != null ? fmtK(a.value) : t('finance.balance.notSet')}
        </span>
      </button>
      {a.since ? (
        <p class="muted acct-since">{t('finance.balance.since', { at: fmtAt(a.since) })}</p>
      ) : null}
      {done ? (
        <p class="muted" role="status">
          {done}
        </p>
      ) : null}
      {editing ? (
        <div class="acct-edit">
          <p class="muted">
            {t(a.set ? 'finance.balance.reconcileHelp' : 'finance.balance.setHelp')}
          </p>
          <label class="field">
            <span class="field-label">
              {t(a.set ? 'finance.balance.real' : 'finance.balance.newValue')}
            </span>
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
          {a.set && diff != null ? (
            <p class="acct-diff" role="status">
              {diff === 0
                ? t('finance.balance.noDiff')
                : t('finance.balance.diff', { v: `${diff > 0 ? '+' : ''}${fmtK(diff)}` })}
            </p>
          ) : null}
          {a.set ? (
            <div class="field-row">
              <button type="button" onClick={() => setEditing(false)}>
                {t('finance.balance.cancel')}
              </button>
              <button
                type="button"
                class="primary"
                disabled={!diff}
                onClick={() => void doReconcile()}
              >
                {t('finance.balance.reconcile')}
              </button>
            </div>
          ) : null}
          <div class="field-row">
            {a.set ? (
              <button type="button" class="link" onClick={() => void save()}>
                {t('finance.balance.resetBase')}
              </button>
            ) : (
              <>
                <button type="button" onClick={() => setEditing(false)}>
                  {t('finance.balance.cancel')}
                </button>
                <button type="button" class="primary" onClick={() => void save()}>
                  {t('finance.balance.save')}
                </button>
              </>
            )}
          </div>
        </div>
      ) : null}
    </li>
  );
}

/** Chi theo mục của kỳ hiện tại so với kỳ trước (như thẻ tổng quan cũ). Thanh cam: chi nhiều hơn cả kỳ trước. */
function SpendCard({ today }: { today: string }) {
  const ctx = useFin();
  const s = periodStats(ctx, today);
  if (!s) return null;
  const rows = [...s.cats].filter((c) => c.now || c.prev).sort((a, b) => b.now - a.now);
  const max = Math.max(
    1,
    ...rows.map((c) => Math.abs(c.now)),
    ...rows.map((c) => Math.abs(c.prev ?? 0)),
  );
  const prevTotal = s.prev ? s.prev.chi : null;
  return (
    <section class="card">
      <h2>{t('finance.spend.title')}</h2>
      <p class="muted">
        {s.prev
          ? t('finance.spend.vs', { id: s.row.p.id, prev: s.prev.p.id })
          : t('finance.spend.head', { id: s.row.p.id })}
      </p>
      <ul class="plain hbars">
        {rows.map((c) => {
          const over = c.prev != null && c.prev > 0 && c.now > c.prev;
          return (
            <li key={c.name} class={over ? 'over' : undefined}>
              <div class="hbar-head">
                <span>
                  {c.name}
                  {c.prev != null ? (
                    <span class="muted"> · {t('finance.spend.prev', { v: fmtK(c.prev) })}</span>
                  ) : null}
                </span>
                <span class="num">{fmtK(c.now)}</span>
              </div>
              <div class="hbar">
                <span
                  class={over ? 's-orange' : 's-blue'}
                  style={{ width: `${(Math.max(0, c.now) / max) * 100}%` }}
                />
              </div>
            </li>
          );
        })}
      </ul>
      <div class="stat-row total">
        <span>{t('finance.spend.total')}</span>
        <span class="num">
          {fmtK(s.row.chi)}
          {prevTotal != null ? (
            <span class="muted"> ({t('finance.spend.prev', { v: fmtK(prevTotal) })})</span>
          ) : null}
        </span>
      </div>
      <p class="muted small">{t('finance.spend.over')}</p>
    </section>
  );
}

export function BalanceScreen() {
  const ctx = useFin();
  const today = todayYmd(ctx.now());
  useEffect(() => {
    void ensurePeriods(ctx, today);
  }, [ctx, today]);
  const b = balances(ctx, today);
  const accounts = accountValues(ctx);
  return (
    <>
      <h1 class="sr-only">{t('finance.balance.title')}</h1>
      <section class="card">
        <h2>{t('finance.balance.accounts')}</h2>
        <ul class="plain jars">
          {accounts.map((a) => (
            <AccountRow key={a.id} a={a} />
          ))}
        </ul>
      </section>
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
            <JarWarnings jars={b.jars} />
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
      <SpendCard today={today} />
    </>
  );
}
