import type { JSX } from 'preact';
import { lang, t } from '../../core/i18n/i18n';
import { navigate } from '../../core/ui/router';
import { InfoTip } from './InfoTip';
import type { Group } from '../model/types';

export interface PeriodGroup {
  group: Group;
  value: number | null;
  threshold: number;
  /** Tên nhóm hiển thị, dùng cho tên truy cập của thanh. */
  name?: string;
}
export interface PeriodCell {
  key: string;
  title: string;
  sub: string;
  groups: PeriodGroup[];
  state: 'ok' | 'no' | 'none';
  current: boolean;
  future: boolean;
  review?: boolean;
  muted?: Group[];
  href?: string;
  selected?: boolean;
  onSelect?: () => void;
  label: string;
}

const pct = (n: number): number => Math.round(n);
/** Số hiển thị: làm tròn, trừ khi làm tròn khiến số chạm ngưỡng mà nhóm vẫn chưa đạt thì cắt xuống một chữ số thập phân (vd. 84,6 so với 85 hiện 84,6, không phải 85). */
export function shown(g: PeriodGroup & { value: number }): string {
  const r = pct(g.value);
  if (g.value < g.threshold && r >= g.threshold)
    return (Math.floor(g.value * 10) / 10).toLocaleString(lang.value);
  return String(r);
}
const clamp = (n: number): number => Math.min(100, Math.max(0, n));

/** Màu ô: chỉ kỳ đã xong mới tô màu; có nhóm dưới ngưỡng → no; còn lại có điểm → ok. */
export function periodState(groups: PeriodGroup[], finished: boolean): 'ok' | 'no' | 'none' {
  if (!finished) return 'none';
  if (groups.some((g) => g.value !== null && g.value < g.threshold)) return 'no';
  return groups.some((g) => g.value !== null) ? 'ok' : 'none';
}

/** Tên truy cập đầy đủ của một ô: "Tuần 3, 14/12: Công ty 50%, Chưa đạt; ...". */
export function periodLabel(
  title: string,
  sub: string,
  groups: PeriodGroup[],
  finished: boolean,
): string {
  const parts = groups
    .filter((g) => g.value !== null)
    .map((g) => {
      const status = finished
        ? `, ${g.value! < g.threshold ? t('plan.week.notYet') : t('plan.week.passed')}`
        : '';
      return `${g.name ?? ''} ${shown({ ...g, value: g.value! })}%${status}`.trim();
    });
  return parts.length ? `${title}, ${sub}: ${parts.join('; ')}` : `${title}, ${sub}`;
}

export type BandTone = 'good' | 'warn' | 'bad' | 'neutral';

/** Màu một nửa ô: chưa xong → trung tính; đạt ngưỡng → xanh; từ 50 → cam; còn lại → đỏ. */
export function bandTone(value: number, threshold: number, finished: boolean): BandTone {
  if (!finished) return 'neutral';
  if (value >= threshold) return 'good';
  return value >= 50 ? 'warn' : 'bad';
}

function Line({
  g,
  finished,
  muted,
  compact,
}: {
  g: PeriodGroup;
  finished: boolean;
  muted: boolean;
  compact: boolean;
}) {
  if (g.value === null) return null;
  const value = clamp(g.value);
  const failed = g.value < g.threshold;
  // Ô hẹp (7 cột): ✓ / ✗ thay chữ để không gãy dòng; chữ đầy đủ vẫn nằm trong nhãn của ô.
  const status = compact
    ? failed
      ? '✗'
      : '✓'
    : failed
      ? t('plan.week.notYet')
      : t('plan.week.passed');
  const tone = bandTone(g.value, g.threshold, finished);
  return (
    <span
      class={`pg-band g-${g.group} tone-${tone}${muted ? ' pg-muted' : ''}`}
      style={{ '--p': String(value) }}
      role="meter"
      aria-label={t('plan.cycle.gridMeter', {
        name: g.name ?? '',
        percent: pct(g.value),
        threshold: pct(g.threshold),
      })}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct(value)}
    >
      <span class="pg-fill" />
      <span class="cap-tick" style={{ left: `${clamp(g.threshold)}%` }} />
      <span class="pg-text">
        {shown({ ...g, value: g.value })}%{finished ? ` ${status}` : ''}
      </span>
    </span>
  );
}

function Cell({ c, compact }: { c: PeriodCell; compact: boolean }) {
  const cls = [
    c.state === 'none' ? '' : c.state,
    c.future ? 'future' : '',
    c.review ? 'review' : '',
  ]
    .join(' ')
    .trim();
  const inner = (
    <>
      <strong>{c.title}</strong>
      <span>{c.sub}</span>
      {c.groups.map((g) => (
        <Line
          key={g.group}
          g={g}
          finished={c.state !== 'none'}
          muted={c.muted?.includes(g.group) ?? false}
          compact={compact}
        />
      ))}
    </>
  );
  const cur = c.current ? 'true' : undefined;
  if (c.href !== undefined) {
    const href = c.href;
    return (
      <a
        href={`#${href}`}
        class={cls}
        aria-current={cur}
        aria-label={c.label}
        onClick={(e) => {
          e.preventDefault();
          navigate(href);
        }}
      >
        {inner}
      </a>
    );
  }
  return (
    <button
      type="button"
      class={cls}
      aria-current={cur}
      aria-label={c.label}
      aria-pressed={c.onSelect ? (c.selected ?? false) : undefined}
      onClick={c.onSelect}
    >
      {inner}
    </button>
  );
}

/** Chú thích một dòng: bốn ô màu nhỏ, nửa trên / nửa dưới là nhóm nào; chữ đầy đủ nằm sau ⓘ. */
export function GridLegend({ work, self }: { work: string; self: string }) {
  return (
    <div class="grid-legend">
      <span class="lg-swatches" aria-hidden="true">
        <i class="lg-sw tone-good" />
        <i class="lg-sw tone-warn" />
        <i class="lg-sw tone-bad" />
        <i class="lg-sw tone-neutral" />
      </span>
      <span class="lg-text">{t('plan.cycle.legendShort', { work, self })}</span>
      <InfoTip
        title={t('plan.cycle.legendTitle')}
        text={`${t('plan.cycle.gridLegend', { work, self })}\n\n${t('plan.cycle.legend')}`}
      />
    </div>
  );
}

/** Lưới ô dùng chung cho tuần (4 cột) và ngày (7 cột): mỗi ô chia hai nửa (Công ty trên, Cá nhân dưới), tô màu theo phần trăm và có vạch ngưỡng. */
export function PeriodGrid(p: {
  cells: PeriodCell[];
  columns: 4 | 7;
  /** Tên hai nhóm cho chú thích một dòng. */
  legend: { work: string; self: string };
  caption: string;
}): JSX.Element {
  return (
    <>
      <div
        class="period-grid"
        role="group"
        aria-label={p.caption}
        style={{ '--cols': String(p.columns) }}
      >
        {p.cells.map((c) => (
          <Cell key={c.key} c={c} compact={p.columns === 7} />
        ))}
      </div>
      <GridLegend work={p.legend.work} self={p.legend.self} />
    </>
  );
}
