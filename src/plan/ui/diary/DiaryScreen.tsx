import { useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import type { DiaryEntry } from '../../model/types';
import { diaryByMonth, restoreDiary, searchDiary } from '../../service/diary';
import { today } from '../../service/context';
import { fmtDate } from '../cycle/cycle-util';
import { navigate } from '../../../core/ui/router';
import { IconButton, Link, NoticeView, useRun } from '../common';
import { usePlan } from '../plan-context';

function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

const DAY_FMT: Intl.DateTimeFormatOptions = {
  weekday: 'short',
  day: 'numeric',
  month: 'numeric',
  year: 'numeric',
};

function EntryRow({ e }: { e: DiaryEntry }) {
  return (
    <li class="flat-row">
      <Link to={`/plan/diary/${e.date}`}>
        <strong>{fmtDate(e.date, DAY_FMT)}</strong>
      </Link>
      <span class="meta">{e.title || t('plan.diary.untitled')}</span>
    </li>
  );
}

/** Danh sách nhật ký theo tháng, tìm kiếm, và các mục vừa xóa (FR-DIARY-02, FR-DIARY-03). */
export function DiaryScreen() {
  const { ctx } = usePlan();
  const [month, setMonth] = useState(() => today(ctx).slice(0, 7));
  const [query, setQuery] = useState('');
  const { notice, busy, run } = useRun();

  const searching = query.trim() !== '';
  const results = searching ? searchDiary(ctx, query) : [];
  const entries = diaryByMonth(ctx, month);
  const trashed = ctx.store
    .all<DiaryEntry>('diary', { includeTrashed: true })
    .filter((e) => e.deletedAt)
    .sort((a, b) => ((a.deletedAt ?? '') < (b.deletedAt ?? '') ? 1 : -1));
  const [year, mm] = month.split('-');

  return (
    <section class="diary">
      <div class="screen-head">
        <h1>{t('plan.diary.title')}</h1>
        <IconButton
          icon="＋"
          label={t('plan.diary.write')}
          tone="add"
          onClick={() => navigate(`/plan/diary/${today(ctx)}`)}
        />
      </div>
      <section class="card">
        <NoticeView notice={notice} />
        <label class="field">
          {t('plan.diary.search')}
          <input
            type="search"
            value={query}
            onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
          />
        </label>
        {searching ? (
          <section aria-label={t('plan.diary.searchResults')}>
            {results.length === 0 ? (
              <p>{t('plan.diary.noResults')}</p>
            ) : (
              <ul class="plain">
                {results.map((e) => (
                  <EntryRow key={e.id} e={e} />
                ))}
              </ul>
            )}
          </section>
        ) : (
          <>
            <div class="field-row month-picker">
              <button
                type="button"
                class="nav"
                aria-label={t('plan.diary.prevMonth')}
                title={t('plan.diary.prevMonth')}
                onClick={() => setMonth(shiftMonth(month, -1))}
              >
                ‹
              </button>
              <p class="month-title">
                <strong>{t('plan.diary.month', { month: Number(mm), year })}</strong>
              </p>
              <button
                type="button"
                class="nav"
                aria-label={t('plan.diary.nextMonth')}
                title={t('plan.diary.nextMonth')}
                onClick={() => setMonth(shiftMonth(month, 1))}
              >
                ›
              </button>
            </div>
            {entries.length === 0 ? (
              <p>{t('plan.diary.empty')}</p>
            ) : (
              <ul class="plain">
                {entries.map((e) => (
                  <EntryRow key={e.id} e={e} />
                ))}
              </ul>
            )}
          </>
        )}
      </section>
      {trashed.length > 0 ? (
        <section class="card" aria-label={t('plan.diary.trashTitle')}>
          <h2>{t('plan.diary.trashTitle')}</h2>
          <ul class="plain">
            {trashed.map((e) => (
              <li key={e.id}>
                <span>
                  {fmtDate(e.date, DAY_FMT)} {e.title || t('plan.diary.untitled')}
                </span>{' '}
                <button
                  type="button"
                  aria-label={`${t('plan.diary.restore')} ${fmtDate(e.date, DAY_FMT)}`}
                  disabled={busy}
                  onClick={() => void run(() => restoreDiary(ctx, e.date))}
                >
                  {t('plan.diary.restore')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </section>
  );
}
