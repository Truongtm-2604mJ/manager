/** Thanh phần trăm có nhãn; con số luôn viết bằng chữ, không dựa vào màu. */
export function Meter({
  label,
  percent,
  tone = 'work',
}: {
  label: string;
  percent: number;
  tone?: 'time' | 'work';
}) {
  const p = Math.round(percent);
  return (
    <div class={`meter ${tone}`}>
      <span class="meter-label">{label}</span>
      <span
        class="meter-bar"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={p}
        aria-valuetext={`${p}%`}
      >
        <span style={{ width: `${p}%` }} />
      </span>
      <span class="meter-value">{p}%</span>
    </div>
  );
}
