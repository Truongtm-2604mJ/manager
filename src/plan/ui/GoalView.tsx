// Trang xem mục tiêu (trung hạn và 12 tuần): trình bày để đọc, không giống biểu mẫu. Phần chưa điền thì không hiện.
import type { ComponentChildren } from 'preact';
import { t } from '../../core/i18n/i18n';
import type { ReflectValue } from './Reflect';

/** Nút ✏️ mở biểu mẫu sửa. */
export function EditButton({
  label,
  expanded = false,
  onClick,
}: {
  label: string;
  expanded?: boolean;
  onClick(): void;
}) {
  return (
    <button
      type="button"
      class="ib"
      aria-label={label}
      title={label}
      aria-expanded={expanded}
      onClick={onClick}
    >
      <span aria-hidden="true">✏️</span>
    </button>
  );
}

export function Chips({ children }: { children: ComponentChildren }) {
  return <div class="chips">{children}</div>;
}

/** Lý do đứng đầu, như câu nhắc mình vì sao theo đuổi. */
export function Why({ text }: { text?: string }) {
  return text ? <blockquote class="goal-why">{text}</blockquote> : null;
}

/** Chỉ số: số hiện tại lớn trên đích; ô cập nhật gập lại cho tới khi cần. */
export function MetricHero({
  name,
  from,
  now,
  to,
  unit,
  children,
}: {
  name: string;
  from: number | null | undefined;
  now: number | null | undefined;
  to: number | null | undefined;
  unit?: string;
  /** Ô cập nhật giá trị; bỏ trống khi chỉ xem. */
  children?: ComponentChildren;
}) {
  return (
    <div class="metric-hero">
      <p class="metric-name">{name}</p>
      <p class="metric-now">
        <strong>{now ?? '—'}</strong>
        <span>
          / {to ?? '—'} {unit}
        </span>
      </p>
      {from == null ? null : <p class="metric-from">{t('plan.goalView.from', { from })}</p>}
      {children ? (
        <details class="more-fields">
          <summary>{t('plan.goalView.update')}</summary>
          {children}
        </details>
      ) : null}
    </div>
  );
}

const NOTES = [
  ['criteria', '🏁', 'plan.longgoal.criteria'],
  ['tradeoff', '⚖️', 'plan.reflect.tradeoff'],
  ['obstacle', '🚧', 'plan.reflect.obstacle'],
  ['solution', '💡', 'plan.reflect.solution'],
] as const;

/** Tiêu chí, đánh đổi, trở ngại, giải pháp: mỗi phần một ô có biểu tượng. */
export function GoalNotes({ goal }: { goal: Partial<ReflectValue> & { criteria?: string } }) {
  const shown = NOTES.filter(([k]) => goal[k]);
  if (shown.length === 0) return null;
  return (
    <dl class="goal-notes">
      {shown.map(([k, icon, label]) => (
        <div key={k} class={`note ${k}`}>
          <dt>
            <span aria-hidden="true">{icon}</span> {t(label)}
          </dt>
          <dd>{goal[k]}</dd>
        </div>
      ))}
    </dl>
  );
}
