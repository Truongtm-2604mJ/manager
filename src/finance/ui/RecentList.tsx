import { t } from '../../core/i18n/i18n';
import { fmtDM } from '../model/dates';
import type { RecentRow } from '../service/entries';
import { fmtK } from './money';

export function rowKey(r: RecentRow): string {
  return r.kind === 'entry' ? r.entry.id : r.id;
}

function view(r: RecentRow): { name: string; amount: number; income: boolean; meta: string } {
  if (r.kind === 'entry') {
    const e = r.entry;
    const meta = [e.acct, fmtDM(e.date), e.note].filter(Boolean).join(' · ');
    return { name: e.cat, amount: e.amount, income: e.amount > 0, meta };
  }
  const name = `${r.from} → ${r.to}`;
  const meta = [fmtDM(r.date), r.note === name ? '' : r.note].filter(Boolean).join(' · ');
  return { name, amount: r.amount, income: false, meta };
}

/** Danh sách khoản gần đây; chạm một dòng để sửa hoặc xóa. */
export function RecentList({
  rows,
  onOpen,
}: {
  rows: RecentRow[];
  onOpen: (r: RecentRow) => void;
}) {
  return (
    <section class="card recent">
      <h2>{t('finance.entry.recent')}</h2>
      {rows.length === 0 ? (
        <p class="muted">{t('finance.entry.empty')}</p>
      ) : (
        <ul class="plain recent-list">
          {rows.map((r) => {
            const v = view(r);
            return (
              <li key={rowKey(r)}>
                <button type="button" class="recent-row" onClick={() => onOpen(r)}>
                  <span class="recent-name">{v.name}</span>
                  <span class={`recent-amount${v.income ? ' in' : ''}`}>{fmtK(v.amount)}</span>
                  <span class="recent-meta muted">{v.meta}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
