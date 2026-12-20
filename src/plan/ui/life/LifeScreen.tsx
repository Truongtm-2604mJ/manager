import { useEffect, useState } from 'preact/hooks';
import { t } from '../../../core/i18n/i18n';
import { goalTree, orphanTree, sortedAreas } from '../../service/life';
import { progressIndex } from '../../service/progress';
import { IconButton } from '../common';
import { usePlan } from '../plan-context';
import { Areas } from './Areas';
import { Aspirations } from './Aspirations';
import { PlanTree } from './GoalTree';
import { LongGoalForm } from './LongGoalForm';
import { Milestones } from './Milestones';

/** Cuộc sống: khát vọng dài hạn, rồi mục tiêu trung hạn theo lĩnh vực; quản lý lĩnh vực và mốc ở cuối (FR-LIFE-01..05). */
export function LifeScreen({ focusId }: { focusId?: string }) {
  const { ctx } = usePlan();
  const [adding, setAdding] = useState(false);
  // Tới từ dòng lý do của mục tiêu 12 tuần: cuộn tới đúng mục tiêu trung hạn và làm nổi nó.
  useEffect(() => {
    if (focusId) document.getElementById(`lg-${focusId}`)?.scrollIntoView?.({ block: 'center' });
  }, [focusId]);
  const prog = progressIndex(ctx);
  const groups = [
    ...sortedAreas(ctx).map((a) => ({ key: a.id, name: a.name, nodes: goalTree(ctx, a.id) })),
    { key: '', name: t('plan.life.areaMissing'), nodes: orphanTree(ctx) },
  ].filter((g) => g.nodes.length > 0);
  return (
    <section class="life">
      <h1>{t('plan.life.title')}</h1>
      <Aspirations />

      <section class="card" aria-labelledby="life-goals">
        <div class="screen-head">
          <h2 id="life-goals">{t('plan.life.midGoals')}</h2>
          {adding ? null : (
            <IconButton
              icon="＋"
              label={t('plan.life.addGoal')}
              tone="add"
              onClick={() => setAdding(true)}
            />
          )}
        </div>
        {adding ? (
          <LongGoalForm onSaved={() => setAdding(false)} onCancel={() => setAdding(false)} />
        ) : null}
        {groups.length === 0 && !adding ? <p class="task-time">{t('plan.life.noGoals')}</p> : null}
        {groups.map((g) => (
          <section key={g.key} class="area-goals" aria-label={g.name}>
            <h3>{g.name}</h3>
            <PlanTree nodes={g.nodes} prog={prog} focusId={focusId} />
          </section>
        ))}
      </section>

      <details class="manage-fold">
        <summary>{t('plan.life.manage')}</summary>
        <Milestones />
        <Areas />
      </details>
    </section>
  );
}
