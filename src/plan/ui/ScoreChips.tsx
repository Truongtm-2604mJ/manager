import type { Group } from '../model/types';
import { t } from '../../core/i18n/i18n';
import { shown } from './PeriodGrid';

export interface ScoreChip {
  group: Group;
  name: string;
  value: number | null;
  threshold: number;
  /** Câu đầy đủ (vd. "1/2 · 50% (ngưỡng 85%) · Chưa đạt"), dùng làm tên truy cập. */
  detail: string;
}

/** Điểm từng nhóm dạng nhãn nhỏ: «Công ty 50% ✗»; nhóm không có việc hiện «Công ty —». Đạt / chưa đạt luôn kèm ✓ / ✗, không chỉ bằng màu. */
export function ScoreChips({ items }: { items: ScoreChip[] }) {
  return (
    <ul class="score-chips plain">
      {items.map((c) => (
        <li key={c.group} class={`chip g-${c.group}`}>
          <span class="chip-short" aria-hidden="true">
            {c.value === null ? (
              <span class="chip-name">{t('plan.today.chipNone', { name: c.name })}</span>
            ) : (
              <>
                <span class="chip-name">{c.name}</span>
                <span class="chip-val">
                  {' '}
                  {shown({ group: c.group, value: c.value, threshold: c.threshold })}%{' '}
                  {c.value < c.threshold ? '✗' : '✓'}
                </span>
              </>
            )}
          </span>
          <span class="sr-only">{c.detail}</span>
        </li>
      ))}
    </ul>
  );
}
