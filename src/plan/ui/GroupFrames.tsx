import type { ComponentChildren } from 'preact';
import type { Group } from '../model/types';

/**
 * Chia danh sách (đã sắp theo giờ) thành mỗi nhóm một khung như v1: Công ty, Cá nhân,
 * rồi khung trung tính cho việc chưa rõ nhóm. Nhóm không có việc thì bỏ khung.
 */
export function GroupFrames<T extends { group: Group | null }>({
  items,
  names,
  label,
  level = 3,
  render,
}: {
  items: T[];
  names: Record<Group, string>;
  /** Nhãn danh sách cho trình đọc màn hình, nếu có. */
  label?: string;
  /** Cấp tiêu đề của khung (h3 mặc định; h4 khi nằm dưới tiêu đề ngày). */
  level?: 3 | 4;
  render(item: T): ComponentChildren;
}) {
  const H = `h${level}` as 'h3' | 'h4';
  const sections: { key: string; group: Group | null; list: T[] }[] = [
    { key: 'work', group: 'work' as Group, list: items.filter((i) => i.group === 'work') },
    { key: 'self', group: 'self' as Group, list: items.filter((i) => i.group === 'self') },
    { key: 'none', group: null, list: items.filter((i) => i.group == null) },
  ].filter((s) => s.list.length > 0);
  return (
    <>
      {sections.map(({ key, group, list }) => (
        <section
          key={key}
          class={`frame${group ? ` g-${group}` : ''}`}
          aria-label={group ? names[group] : undefined}
        >
          {group ? <H class="group-name">{names[group]}</H> : null}
          <ul class="timeline" aria-label={label}>
            {list.map(render)}
          </ul>
        </section>
      ))}
    </>
  );
}
