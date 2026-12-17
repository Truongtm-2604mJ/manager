import { useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import type { DiaryEntry } from '../../model/types';
import { diaryByMonth, restoreDiary, searchDiary } from '../../service/diary';
import { today } from '../../service/context';
import { Link, NoticeView, useRun } from '../common';
import { usePlan } from '../plan-context';

const TRASH_DAYS = 30;

function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function EntryRow({ e }: { e: DiaryEntry }) {
  return (
    <li>
      <Link to={`/plan/diary/${e.date}`}>{e.date}</Link>{' '}
      <span>{e.title || t('plan.diary.untitled')}</span>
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
  const cutoff = ctx.now().getTime() - TRASH_DAYS * 86_400_000;
  const trashed = ctx.store
    .all<DiaryEntry>('diary', { includeTrashed: true })
    .filter((e) => e.deletedAt && Date.parse(e.deletedAt) >= cutoff)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  const [year, mm] = month.split('-');

  return (
    <section class="diary">
      <h1>{t('plan.diary.title')}</h1>
      <NoticeView notice={notice} />
      <Link to={`/plan/diary/${today(ctx)}`}>{t('plan.diary.write')}</Link>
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
            <ul>
              {results.map((e) => (
                <EntryRow key={e.id} e={e} />
              ))}
            </ul>
          )}
        </section>
      ) : (
        <>
          <div class="field-row">
            <button type="button" onClick={() => setMonth(shiftMonth(month, -1))}>
              {t('plan.diary.prevMonth')}
            </button>
            <strong>{t('plan.diary.month', { month: Number(mm), year })}</strong>
            <button type="button" onClick={() => setMonth(shiftMonth(month, 1))}>
              {t('plan.diary.nextMonth')}
            </button>
          </div>
          {entries.length === 0 ? (
            <p>{t('plan.diary.empty')}</p>
          ) : (
            <ul>
              {entries.map((e) => (
                <EntryRow key={e.id} e={e} />
              ))}
            </ul>
          )}
        </>
      )}
      {trashed.length > 0 ? (
        <section aria-label={t('plan.diary.trashTitle')}>
          <h2>{t('plan.diary.trashTitle')}</h2>
          <ul>
            {trashed.map((e) => (
              <li key={e.id}>
                <span>
                  {e.date} {e.title || t('plan.diary.untitled')}
                </span>{' '}
                <button
                  type="button"
                  aria-label={`${t('plan.diary.restore')} ${e.date}`}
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
