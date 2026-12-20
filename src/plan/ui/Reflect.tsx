import { t } from '../../core/i18n/i18n';

export interface ReflectValue {
  tradeoff: string;
  obstacle: string;
  solution: string;
}
const KEYS = ['tradeoff', 'obstacle', 'solution'] as const;

export const reflectOf = (r?: Partial<ReflectValue>): ReflectValue => ({
  tradeoff: r?.tradeoff ?? '',
  obstacle: r?.obstacle ?? '',
  solution: r?.solution ?? '',
});

/** Ba ô Đánh đổi, Trở ngại, Giải pháp, chung cho mục tiêu trung hạn và mục tiêu 12 tuần. */
export function ReflectFields({
  value,
  onChange,
}: {
  value: ReflectValue;
  onChange(v: ReflectValue): void;
}) {
  return (
    <>
      {KEYS.map((k) => (
        <label key={k} class="field">
          {t(`plan.reflect.${k}`)}
          <textarea
            rows={2}
            value={value[k]}
            onInput={(e) => onChange({ ...value, [k]: (e.target as HTMLTextAreaElement).value })}
          />
        </label>
      ))}
    </>
  );
}
