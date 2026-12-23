// Biểu đồ nhỏ tự vẽ (SVG), kèm bảng số ẩn cho trình đọc màn hình. Màu chỉ để phân biệt, số luôn có chữ.
import { fmtK } from './money';

export type Tone = 'green' | 'red' | 'blue';
export interface Series {
  name: string;
  tone: Tone;
  vals: (number | null)[];
}

const W = 320;
const H = 160;
const PAD = { l: 36, r: 6, t: 8, b: 22 };

/** Số gọn cho trục: 12500 → "12,5tr" (nghìn đồng → triệu). */
export function shortK(n: number): string {
  const a = Math.abs(n);
  if (a >= 1000) return `${n < 0 ? '−' : ''}${fmtK(Math.round(a / 100) / 10)}tr`;
  return fmtK(Math.round(n));
}

/** Cột nhóm và đường trên cùng một trục. */
export function XYChart({
  label,
  labels,
  bars = [],
  lines = [],
}: {
  label: string;
  labels: string[];
  bars?: Series[];
  lines?: Series[];
}) {
  const all = [...bars, ...lines].flatMap((s) => s.vals).filter((v): v is number => v != null);
  if (!labels.length || !all.length) return null;
  const max = Math.max(0, ...all);
  const min = Math.min(0, ...all);
  const span = max - min || 1;
  const iw = W - PAD.l - PAD.r;
  const ih = H - PAD.t - PAD.b;
  const y = (v: number): number => PAD.t + ((max - v) / span) * ih;
  const slot = iw / labels.length;
  const bw = bars.length ? Math.max(2, Math.min(28, (slot * 0.75) / bars.length)) : 0;
  const cx = (i: number): number => PAD.l + slot * (i + 0.5);
  const step = Math.max(1, Math.ceil(labels.length / 8));
  return (
    <figure class="chart-fig">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        <line class="axis" x1={PAD.l} x2={W - PAD.r} y1={y(0)} y2={y(0)} />
        <text class="tick" x={PAD.l - 4} y={y(max) + 4} text-anchor="end">
          {shortK(max)}
        </text>
        {min < 0 ? (
          <text class="tick" x={PAD.l - 4} y={y(min)} text-anchor="end">
            {shortK(min)}
          </text>
        ) : null}
        {bars.map((s, si) =>
          s.vals.map((v, i) =>
            v == null ? null : (
              <rect
                key={`${si}-${i}`}
                class={`s-${s.tone}`}
                x={cx(i) - (bw * bars.length) / 2 + bw * si}
                y={Math.min(y(v), y(0))}
                width={bw - 1}
                height={Math.max(1, Math.abs(y(v) - y(0)))}
              />
            ),
          ),
        )}
        {lines.map((s) => {
          const pts = s.vals
            .map((v, i) => (v == null ? null : `${cx(i)},${y(v)}`))
            .filter(Boolean)
            .join(' ');
          return (
            <g key={s.name} class={`s-${s.tone}`}>
              <polyline class={`line s-${s.tone}`} points={pts} />
              {s.vals.map((v, i) =>
                v == null ? null : (
                  <circle key={i} class={`dot s-${s.tone}`} cx={cx(i)} cy={y(v)} r={3} />
                ),
              )}
            </g>
          );
        })}
        {labels.map((l, i) =>
          i % step === 0 || i === labels.length - 1 ? (
            <text key={l + i} class="tick" x={cx(i)} y={H - 6} text-anchor="middle">
              {l}
            </text>
          ) : null,
        )}
      </svg>
      <figcaption class="legend">
        {[...bars, ...lines].map((s) => (
          <span key={s.name} class="legend-item">
            <i class={`sw s-${s.tone}`} aria-hidden="true" /> {s.name}
          </span>
        ))}
      </figcaption>
      <table class="sr-only">
        <caption>{label}</caption>
        <thead>
          <tr>
            <th />
            {[...bars, ...lines].map((s) => (
              <th key={s.name}>{s.name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {labels.map((l, i) => (
            <tr key={l + i}>
              <th>{l}</th>
              {[...bars, ...lines].map((s) => (
                <td key={s.name}>{s.vals[i] == null ? '—' : fmtK(s.vals[i]!)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

export interface HRow {
  label: string;
  a: number;
  b: number | null;
}

/** Thanh ngang hai dãy (kỳ này / kỳ trước), có số ở cuối mỗi dòng. */
export function HBars({
  rows,
  aName,
  bName,
}: {
  rows: HRow[];
  aName: string;
  bName: string | null;
}) {
  const max = Math.max(1, ...rows.flatMap((r) => [Math.abs(r.a), Math.abs(r.b ?? 0)]));
  const w = (v: number): string => `${(Math.max(0, v) / max) * 100}%`;
  return (
    <figure class="chart-fig">
      <ul class="plain hbars">
        {rows.map((r) => (
          <li key={r.label}>
            <div class="hbar-head">
              <span>{r.label}</span>
              <span class="num">
                {fmtK(r.a)}
                {bName && r.b != null ? <span class="muted"> / {fmtK(r.b)}</span> : null}
              </span>
            </div>
            <div class="hbar">
              <span class="s-blue" style={{ width: w(r.a) }} />
            </div>
            {bName && r.b != null ? (
              <div class="hbar thin">
                <span class="s-gray" style={{ width: w(r.b) }} />
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      <figcaption class="legend">
        <span class="legend-item">
          <i class="sw s-blue" aria-hidden="true" /> {aName}
        </span>
        {bName ? (
          <span class="legend-item">
            <i class="sw s-gray" aria-hidden="true" /> {bName}
          </span>
        ) : null}
      </figcaption>
    </figure>
  );
}
