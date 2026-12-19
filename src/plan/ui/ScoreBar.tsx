import { t } from '../../core/i18n/i18n';
import { InfoTip } from './InfoTip';
import type { Group } from '../model/types';
import type { Score, WeekScore } from '../service/score';

const GROUPS: Group[] = ['work', 'self'];

/** Điểm ngày theo nhóm: chỉ việc 100% tính là xong; nhóm không có việc hiện —. */
export function ScoreBar({
  score,
  names,
  week,
}: {
  score: Record<Group, Score | WeekScore>;
  names: Record<Group, string>;
  /** Điểm tuần: thêm ngưỡng và chữ Đạt / Chưa đạt. */
  week?: boolean;
}) {
  return (
    <div
      class="score-bar"
      role="group"
      aria-label={week ? t('plan.week.scoreLabel') : t('plan.today.scoreLabel')}
    >
      {GROUPS.map((g) => {
        const s = score[g];
        return (
          <span key={g} class={`score score-${g}`}>
            {s.value === null
              ? t('plan.today.scoreNone', { name: names[g] })
              : week && 'threshold' in s
                ? t('plan.week.score', {
                    name: names[g],
                    done: s.done,
                    planned: s.planned,
                    percent: Math.round(s.value),
                    threshold: Math.round(s.threshold),
                    status: s.passed ? t('plan.week.passed') : t('plan.week.notYet'),
                  })
                : t('plan.today.score', {
                    name: names[g],
                    done: s.done,
                    planned: s.planned,
                    percent: Math.round(s.value),
                  })}
            <InfoTip
              title={t('plan.info.score.title')}
              text={[
                t('plan.info.score.text', { group: names[g] }),
                'threshold' in s
                  ? t('plan.info.score.threshold', { threshold: Math.round(s.threshold) })
                  : '',
              ]
                .filter(Boolean)
                .join('\n\n')}
            />
          </span>
        );
      })}
    </div>
  );
}
