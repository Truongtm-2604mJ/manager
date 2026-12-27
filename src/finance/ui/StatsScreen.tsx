import { useState } from 'preact/hooks';
import { t } from '../../core/i18n/i18n';
import { todayYmd } from '../../core/util/date';
import { fmtDM } from '../model/dates';
import { JARS } from '../model/schema';
import { fundFlow } from '../service/funds';
import { periodStats, trend, type CatStat } from '../service/stats';
import { CalendarCard } from './CalendarCard';
import { HBars, XYChart } from './Charts';
import { useFin } from './finance-context';
import { fmtK } from './money';

/** `2026-12` → `12/26`. */
export const shortPeriod = (id: string): string => `${+id.slice(5, 7)}/${id.slice(2, 4)}`;

function CatDetail({ c }: { c: CatStat }) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <button type="button" class="stat-row" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>{t('finance.stats.count', { name: c.name, n: c.items.length })}</span>
        <span class="num">
          {fmtK(c.now)} <span aria-hidden="true">{open ? '▴' : '▾'}</span>
        </span>
      </button>
      {open ? (
        <ul class="plain stat-items">
          {c.items.map((e) => (
            <li key={e.id}>
              <span>
                {fmtDM(e.date)}
                {e.note ? ` · ${e.note}` : ''}
              </span>
              <span class="num">
                {e.amount > 0 ? t('finance.stats.refund', { v: fmtK(e.amount) }) : fmtK(-e.amount)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export function StatsScreen() {
  const ctx = useFin();
  const today = todayYmd(ctx.now());
  const [sel, setSel] = useState<string | undefined>(undefined);
  const s = periodStats(ctx, today, sel);
  if (!s) {
    return (
      <>
        <h1 class="sr-only">{t('finance.stats.title')}</h1>
        <p class="muted">{t('finance.stats.none')}</p>
      </>
    );
  }
  const { row, prev } = s;
  const kpis: [string, number][] = [
    [t('finance.stats.kpi.total'), row.chi],
    [t('finance.stats.kpi.avg'), s.avgPerDay],
    [t('finance.stats.kpi.income'), row.thu],
    [t('finance.stats.kpi.saving'), row.alloc[4]],
  ];
  const spentCats = s.cats.filter((c) => c.items.length).sort((a, b) => b.now - a.now);
  const anyAlloc = s.jars.some((j) => j.alloc !== 0);
  const flow = fundFlow(ctx, row.p.start, row.p.end);
  const tr = trend(ctx, today, 12);
  const all = trend(ctx, today, 0);
  let ct = 0;
  let cc = 0;
  return (
    <>
      <h1 class="sr-only">{t('finance.stats.title')}</h1>
      <section class="card">
        <label class="field">
          <span class="field-label">{t('finance.stats.period')}</span>
          <select value={row.p.id} onChange={(e) => setSel(e.currentTarget.value)}>
            {s.choices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.id} ({fmtDM(c.start)} – {fmtDM(c.end)})
              </option>
            ))}
          </select>
        </label>
        <div class="kpis">
          {kpis.map(([k, v]) => (
            <div key={k} class="kpi">
              <span>{k}</span>
              <b>{fmtK(v)}</b>
            </div>
          ))}
        </div>
        {flow.in || flow.out ? (
          <p class="muted small fund-flow">
            {t('finance.stats.fundFlow', { in: fmtK(flow.in), out: fmtK(flow.out) })}
          </p>
        ) : null}
      </section>
      <CalendarCard start={row.p.start} end={row.p.end} today={today} />
      <section class="card">
        <h2>
          {t('finance.stats.detail')}{' '}
          <span class="muted small">{t('finance.stats.detailHint')}</span>
        </h2>
        {spentCats.length ? (
          <ul class="plain stat-list">
            {spentCats.map((c) => (
              <CatDetail key={`${row.p.id}-${c.name}`} c={c} />
            ))}
          </ul>
        ) : (
          <p class="muted">{t('finance.stats.noSpend')}</p>
        )}
        <div class="stat-row total">
          <span>{t('finance.stats.total')}</span>
          <span class="num">{fmtK(row.chi)}</span>
        </div>
      </section>
      <section class="card">
        <h2>{t('finance.stats.chartCat')}</h2>
        <HBars
          rows={[...s.cats]
            .sort((a, b) => b.now - a.now)
            .map((c) => ({ label: c.name, a: c.now, b: c.prev }))}
          aName={t('finance.stats.now')}
          bName={prev ? t('finance.stats.prev') : null}
        />
      </section>
      <section class="card">
        <h2>{t('finance.stats.chartJar')}</h2>
        <XYChart
          label={t('finance.stats.chartJar')}
          labels={JARS.map((j) => t('finance.stats.jarShort', { k: j.k }))}
          bars={[
            ...(anyAlloc
              ? [
                  {
                    name: t('finance.stats.alloc'),
                    tone: 'blue' as const,
                    vals: s.jars.map((j) => j.alloc),
                  },
                ]
              : []),
            { name: t('finance.stats.spent'), tone: 'red', vals: s.jars.map((j) => j.spent) },
          ]}
        />
        {anyAlloc ? null : <p class="muted">{t('finance.stats.noAlloc')}</p>}
      </section>
      <section class="card">
        <h2>{t('finance.stats.chartTrend')}</h2>
        <XYChart
          label={t('finance.stats.chartTrend')}
          labels={tr.map((p) => shortPeriod(p.id))}
          bars={[
            { name: t('finance.stats.thu'), tone: 'green', vals: tr.map((p) => p.thu) },
            { name: t('finance.stats.chi'), tone: 'red', vals: tr.map((p) => p.chi) },
          ]}
          lines={[{ name: t('finance.stats.dh'), tone: 'blue', vals: tr.map((p) => p.dh) }]}
        />
      </section>
      <section class="card">
        <h2>{t('finance.stats.chartCum')}</h2>
        <XYChart
          label={t('finance.stats.chartCum')}
          labels={all.map((p) => shortPeriod(p.id))}
          lines={[
            {
              name: t('finance.stats.cumThu'),
              tone: 'green',
              vals: all.map((p) => (ct += p.thu)),
            },
            {
              name: t('finance.stats.cumChi'),
              tone: 'red',
              vals: all.map((p) => (cc += p.chi)),
            },
            { name: t('finance.stats.dhClose'), tone: 'blue', vals: all.map((p) => p.dhClose) },
          ]}
        />
      </section>
      <p class="muted">{t('finance.stats.unit')}</p>
    </>
  );
}
