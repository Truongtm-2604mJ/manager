import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../../core/i18n/i18n';
import { navigate } from '../../core/ui/router';
import { weekday, type Ymd } from '../../core/util/date';
import { fmtDM } from '../model/dates';
import {
  CAL_GROUPS,
  calendar,
  dayEntries,
  entryStatus,
  type CalDay,
  type EntryStatus,
} from '../service/calendar';
import { restoreEntries, type RecentRow } from '../service/entries';
import { EntryEditor } from './EntryEditor';
import { useFin } from './finance-context';
import { fmtK } from './money';

/** Ngày chọn sẵn cho form Nhập khi bấm "＋ Thêm khoản cho ngày này". */
export const entryDate = signal<Ymd | null>(null);

const UNDO_MS = 6000;
const MISS_SHOWN = 3;

/** "Đã nhập đến 26/12 · trống 2 ngày" (dài: liệt kê các ngày trống). */
export function StatusText({ s, list }: { s: EntryStatus; list?: boolean }) {
  const n = s.missing.length;
  let miss = '';
  if (n && list) {
    miss = s.missing.slice(0, MISS_SHOWN).map(fmtDM).join(', ');
    if (n > MISS_SHOWN) miss += ` +${n - MISS_SHOWN}`;
    miss = t('finance.cal.missList', { list: miss });
  } else if (n) miss = t('finance.cal.missCount', { n });
  return (
    <span class="cal-status">
      {s.last ? (
        <>
          {t('finance.cal.last')} <b>{fmtDM(s.last)}</b>
        </>
      ) : (
        t('finance.cal.never')
      )}
      {miss ? (
        <>
          {' · '}
          <span class="cal-miss">{miss}</span>
        </>
      ) : null}
    </span>
  );
}

function tone(d: CalDay, max: number): string | undefined {
  if (d.state !== 'done' || d.spent <= 0 || max <= 0) return undefined;
  const a = 0.12 + (0.6 * Math.min(d.spent, max)) / max;
  return `background: rgb(31 111 92 / ${a.toFixed(2)})`;
}

function DayDetail({ date, onOpen }: { date: Ymd; onOpen: (r: RecentRow) => void }) {
  const ctx = useFin();
  const groups = dayEntries(ctx, date);
  const total = groups.reduce((s, g) => s + g.total, 0);
  return (
    <div class="day-open" aria-live="polite">
      <div class="day-h">
        <b>
          {t('finance.cal.day', { dow: t(`finance.cal.dow.d${weekday(date)}`), d: fmtDM(date) })}
        </b>
        <b class="num">{fmtK(total)}</b>
      </div>
      {groups.length === 0 ? <p class="muted">{t('finance.cal.dayEmpty')}</p> : null}
      {groups.map((g) => (
        <div key={g.group}>
          <div class="day-grp">
            <span>{g.group}</span>
            <span class="num">{fmtK(g.total)}</span>
          </div>
          <ul class="plain">
            {g.items.map((e) => {
              const name = [g.group !== e.cat ? e.cat : '', e.note].filter(Boolean).join(' · ');
              return (
                <li key={e.id}>
                  <button
                    type="button"
                    class="day-row"
                    onClick={() => onOpen({ kind: 'entry', entry: e })}
                  >
                    <span>{name || e.cat}</span>
                    <span class="num">
                      {e.amount > 0
                        ? t('finance.stats.refund', { v: fmtK(e.amount) })
                        : fmtK(-e.amount)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <button
        type="button"
        class="link day-add"
        onClick={() => {
          entryDate.value = date;
          navigate('/finance');
        }}
      >
        {t('finance.cal.add')}
      </button>
    </div>
  );
}

/** Thẻ Lịch chi trên tab Thống kê, cho kỳ `start`..`end`. */
export function CalendarCard({ start, end, today }: { start: Ymd; end: Ymd; today: Ymd }) {
  const ctx = useFin();
  const [group, setGroup] = useState<string | null>(null);
  const [sel, setSel] = useState<Ymd | null>(null);
  const [open, setOpen] = useState<RecentRow | null>(null);
  const [undo, setUndo] = useState<string[] | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  useEffect(() => setSel(null), [start]);

  const days = calendar(ctx, start, end, today, group ?? undefined);
  const max = Math.max(0, ...days.map((d) => d.spent));
  const status = entryStatus(ctx, today);
  const lead = weekday(start) - 1;
  const deleted = (ids: string[]): void => {
    if (timer.current) clearTimeout(timer.current);
    setUndo(ids);
    timer.current = setTimeout(() => setUndo(null), UNDO_MS);
  };
  const chips: [string | null, string][] = [
    [null, t('finance.cal.all')],
    ...CAL_GROUPS.map((g): [string, string] => [g, g]),
  ];
  return (
    <section class="card cal-card">
      <h2>{t('finance.cal.title')}</h2>
      <StatusText s={status} />
      <div class="cal" role="grid" aria-label={t('finance.cal.title')}>
        {([1, 2, 3, 4, 5, 6, 7] as const).map((w) => (
          <span key={w} class="cal-w" aria-hidden="true">
            {t(`finance.cal.dowShort.d${w}`)}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`pad${i}`} />
        ))}
        {days.map((d) => (
          <button
            key={d.date}
            type="button"
            class={`cal-d ${d.state}`}
            style={tone(d, max)}
            aria-pressed={sel === d.date}
            aria-label={t('finance.cal.cellLabel', {
              d: fmtDM(d.date),
              v: d.state === 'done' ? fmtK(d.spent) : t(`finance.cal.state.${d.state}`),
            })}
            disabled={d.state === 'future'}
            onClick={() => setSel(sel === d.date ? null : d.date)}
          >
            <i>{+d.date.slice(8, 10)}</i>
            <b>{d.state === 'done' ? fmtK(d.spent) : d.state === 'future' ? '' : '·'}</b>
          </button>
        ))}
      </div>
      <p class="cal-legend muted">{t('finance.cal.legend')}</p>
      <div class="cal-chips" role="group" aria-label={t('finance.cal.filter')}>
        {chips.map(([g, label]) => (
          <button
            key={label}
            type="button"
            class="cal-chip"
            aria-pressed={group === g}
            onClick={() => setGroup(g)}
          >
            {label}
          </button>
        ))}
      </div>
      {sel ? <DayDetail date={sel} onOpen={setOpen} /> : null}
      {undo ? (
        <p class="undo-bar" role="status">
          {t('finance.entry.deleted')}{' '}
          <button
            type="button"
            onClick={() => {
              setUndo(null);
              void restoreEntries(ctx, undo);
            }}
          >
            {t('finance.entry.undo')}
          </button>
        </p>
      ) : null}
      {open ? <EntryEditor row={open} onClose={() => setOpen(null)} onDeleted={deleted} /> : null}
    </section>
  );
}
