import { t } from '../../core/i18n/i18n';
import type { Group } from '../model/types';
import type { Score } from '../service/score';

const GROUPS: Group[] = ['work', 'self'];

/** Điểm ngày theo nhóm: chỉ việc 100% tính là xong; nhóm không có việc hiện —. */
export function ScoreBar({
  score,
  names,
}: {
  score: Record<Group, Score>;
  names: Record<Group, string>;
}) {
  return (
    <div class="score-bar" role="group" aria-label={t('plan.today.scoreLabel')}>
      {GROUPS.map((g) => {
        const s = score[g];
        return (
          <span key={g} class={`score score-${g}`}>
            {s.value === null
              ? t('plan.today.scoreNone', { name: names[g] })
              : t('plan.today.score', {
                  name: names[g],
                  done: s.done,
                  planned: s.planned,
                  percent: Math.round(s.value),
                })}
          </span>
        );
      })}
    </div>
  );
}
