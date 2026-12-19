import type { ComponentChildren, JSX } from 'preact';
import type { Ymd } from '../../core/util/date';

export interface DateHeaderProps {
  title: ComponentChildren;
  sub?: ComponentChildren;
  onPrev: () => void;
  onNext: () => void;
  prevLabel: string;
  nextLabel: string;
  prevDisabled?: boolean;
  nextDisabled?: boolean;
  level?: 1 | 2 | 3;
}

const pad = (n: number): string => String(n).padStart(2, '0');

/** «Thứ Sáu, 18/12/2026»: thứ theo ngôn ngữ, số luôn dd/mm/yyyy. */
export function dateLabel(ymd: Ymd, lang: string): string {
  const d = new Date(ymd + 'T12:00:00');
  let wd = d.toLocaleDateString(lang, { weekday: 'long' });
  wd = wd.charAt(0).toLocaleUpperCase(lang) + wd.slice(1);
  if (lang.startsWith('vi'))
    wd = wd.replace(/(\s)(\p{Ll})/gu, (_, s: string, c: string) => s + c.toLocaleUpperCase(lang));
  return `${wd}, ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** Đầu màn kiểu v1: ‹ tiêu đề ở giữa › (ngày hoặc tuần). */
export function DateHeader(p: DateHeaderProps): JSX.Element {
  const H: 'h1' | 'h2' | 'h3' = p.level === 2 ? 'h2' : p.level === 3 ? 'h3' : 'h1';
  return (
    <div class="dayhead">
      <button
        type="button"
        class="nav"
        aria-label={p.prevLabel}
        disabled={p.prevDisabled}
        onClick={p.onPrev}
      >
        ‹
      </button>
      <div class="ttl">
        <H>{p.title}</H>
        {p.sub != null ? <p class="muted">{p.sub}</p> : null}
      </div>
      <button
        type="button"
        class="nav"
        aria-label={p.nextLabel}
        disabled={p.nextDisabled}
        onClick={p.onNext}
      >
        ›
      </button>
    </div>
  );
}
