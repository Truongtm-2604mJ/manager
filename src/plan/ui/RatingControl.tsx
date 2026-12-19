import { useState } from 'preact/hooks';
import { t } from '../../core/i18n/i18n';
import type { Percent } from '../model/types';
import { PERCENT_LEVELS } from '../service/day';

/** Một chạm mở năm mức, chạm thứ hai chọn và lưu (NFR-USE-02). */
export function RatingControl({
  value,
  onRate,
  label,
}: {
  value: Percent | null;
  onRate(p: Percent): void;
  /** Tên việc, để đọc được nút (trình đọc màn hình). */
  label: string;
}) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button
        type="button"
        class="rating-trigger"
        aria-expanded="false"
        aria-label={t('plan.rating.label', { name: label })}
        title={t('plan.rating.label', { name: label })}
        onClick={() => setOpen(true)}
      >
        {value === null ? '○' : `${value}%`}
      </button>
    );
  }
  return (
    <span class="rating-levels" role="group" aria-label={t('plan.rating.levels')}>
      {PERCENT_LEVELS.map((p) => (
        <button
          key={p}
          type="button"
          class="rating-level"
          aria-pressed={value === p}
          onClick={() => {
            setOpen(false);
            onRate(p);
          }}
        >
          {p}%
        </button>
      ))}
    </span>
  );
}
