import { t } from '../../core/i18n/i18n';
import { InfoTip } from './InfoTip';
import { settings } from '../service/context';
import { usePlan } from './plan-context';
import { ScoreChips } from './ScoreChips';
import type { Group } from '../model/types';
import type { Score, WeekScore } from '../service/score';

const GROUPS: Group[] = ['work', 'self'];

/** Điểm theo nhóm dạng nhãn («Công ty 50% ✗»); câu đầy đủ nằm trong tên truy cập của nhãn và sau ⓘ. Nhóm không có việc hiện —. */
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
  const { ctx } = usePlan();
  const defaults = settings(ctx).thresholds;
  const items = GROUPS.map((g) => {
    const s = score[g];
    const threshold = 'threshold' in s ? s.threshold : defaults[g];
    const detail =
      s.value === null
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
            });
    return { group: g, name: names[g], value: s.value, threshold, detail };
  });
  // Một ⓘ cho cả hai nhóm: cách tính, rồi (điểm tuần) ngưỡng từng nhóm.
  const text = [
    t('plan.info.score.text', { group: `${names.work} / ${names.self}` }),
    ...GROUPS.flatMap((g) => {
      const s = score[g];
      return 'threshold' in s
        ? [t('plan.info.score.threshold', { name: names[g], threshold: Math.round(s.threshold) })]
        : [];
    }),
  ].join('\n\n');
  return (
    <div
      class="score-bar"
      role="group"
      aria-label={week ? t('plan.week.scoreLabel') : t('plan.today.scoreLabel')}
    >
      <ScoreChips items={items} />
      <InfoTip title={t('plan.info.score.title')} text={text} />
    </div>
  );
}
